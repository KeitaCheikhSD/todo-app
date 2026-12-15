// Lecteur du Coran : plage, répétitions, pauses, chaînage, vitesse, minuteur, playlists.
// Les pauses sont jouées comme du silence dans le même lecteur : elles restent justes écran éteint,
// là où les minuteries JavaScript sont ralenties par Android.
import * as Q from './qdata.js';
import { save } from './store.js';

const P = window.Capacitor?.Plugins || {};
const native = () => P.QuranAudio;

export const DEFAULTS = { verseReps: 1, rangeReps: 1, pause: 'none', chain: false, speed: 1, sleep: 0 };
export const cfg = () => { const q = Q.qs(); q.prefs.audio = { ...DEFAULTS, ...(q.prefs.audio || {}) }; return q.prefs.audio; };

const audio = new Audio(); audio.preload = 'auto';
const pre = new Audio(); pre.preload = 'auto';
let listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => { listeners.forEach(f => { try { f(); } catch {} }); pushNative(); };

// ---------- État de lecture ----------
let S = null; // { groups, gi, rep, vi, rangeRep, phase: 'verse'|'pause', label, groupDur, sleepAt, sleepSurah, override }
let srcs = [], si = 0;
export const active = () => !!S;
export const isPlaying = () => !!S && !audio.paused;
export function current() {
  if (!S) return null;
  const g = S.groups[S.gi], v = g[S.vi];
  const c = { ...cfg(), ...(S.override || {}) };
  return { s: v[0], a: v[1], phase: S.phase, rep: S.rep + 1, reps: c.verseReps, rangeRep: S.rangeRep + 1, rangeReps: c.rangeReps, group: g, label: S.label, gi: S.gi, groups: S.groups.length, sleepAt: S.sleepAt, sleepSurah: S.sleepSurah };
}
const conf = () => ({ ...cfg(), ...(S?.override || {}) });

// Groupes de versets : simples ou en chaînage (v1, v2, v1+v2, v3, v2+v3…)
function buildGroups(verses, chain) {
  if (!chain) return verses.map(v => [v]);
  const out = []; let prev = null;
  for (const v of verses) {
    out.push([v]);
    if (prev && prev[0] === v[0]) out.push([prev, v]);
    prev = v;
  }
  return out;
}
export function rangeVerses(s, a1, a2) { const out = []; for (let a = a1; a <= a2; a++) out.push([s, a]); return out; }
export function playlistVerses(kind) {
  const list = kind === 'due' ? Q.dueRevisions().filter(x => x.isDue).map(x => x.n) : Object.entries(Q.qs().mem).filter(([, m]) => m.status === 'known').map(([n]) => +n).sort((a, b) => a - b);
  return list.flatMap(n => rangeVerses(n, 1, Q.surah(n).v));
}

// Lance une lecture. source : { verses, label } ; override : réglages imposés (ex. session de mémorisation)
export function start({ verses, label = '' }, override = null) {
  if (!verses?.length) return;
  stop(true);
  S = { verses, label, override, gi: 0, rep: 0, vi: 0, rangeRep: 0, phase: 'verse', groupDur: 0 };
  S.groups = buildGroups(verses, conf().chain);
  armSleep();
  playVerse();
}
// Les réglages changent pendant la lecture : on reconstruit les groupes en gardant le verset en cours
export function settingsChanged() {
  save();
  if (!S) return emit();
  const c = conf(), cur = S.groups[S.gi][S.vi];
  S.groups = buildGroups(S.verses, c.chain);
  const i = S.groups.findIndex(g => g[0][0] === cur[0] && g[0][1] === cur[1]);
  S.gi = i >= 0 ? i : 0; S.vi = 0;
  audio.playbackRate = S.phase === 'verse' ? c.speed : 1;
  armSleep();
  emit();
}
function armSleep() {
  const c = conf();
  S.sleepAt = typeof c.sleep === 'number' && c.sleep > 0 ? Date.now() + c.sleep * 60000 : null;
  S.sleepSurah = c.sleep === 'surah' ? S.groups[S.gi][S.vi][0] : null;
}

async function playVerse() {
  if (!S) return;
  S.phase = 'verse';
  const [s, a] = S.groups[S.gi][S.vi];
  srcs = await Q.audioSrc(s, a); si = 0;
  if (!S) return;
  audio.src = srcs[0];
  audio.playbackRate = conf().speed;
  audio.play().catch(() => {});
  prefetch();
  emit();
}
async function prefetch() {
  const n = peekNext(); if (!n) return;
  try { const u = (await Q.audioSrc(n[0], n[1]))[0]; if (!u.startsWith('blob:')) pre.src = u; } catch {}
}
function peekNext() {
  const g = S.groups[S.gi];
  if (S.vi + 1 < g.length) return g[S.vi + 1];
  return S.groups[S.gi + 1]?.[0] || S.groups[0][0];
}

audio.onerror = () => {
  if (!S || S.phase !== 'verse') return;
  if (++si < srcs.length) { audio.src = srcs[si]; audio.play().catch(() => {}); return; }
  stop(); failCb?.();
};
let failCb = null;
export const onFail = (fn) => { failCb = fn; };
audio.onplay = audio.onpause = () => emit();
audio.onratechange = null;

audio.onended = () => {
  if (!S) return;
  if (S.phase === 'pause') { S.phase = 'verse'; return playVerse(); }
  S.groupDur += (audio.duration || 0) / (audio.playbackRate || 1);
  // Minuteur : on s'arrête à la fin du verset en cours
  if (S.sleepAt && Date.now() >= S.sleepAt) return stop();
  const c = conf(), g = S.groups[S.gi];
  if (S.vi + 1 < g.length) { S.vi++; return playVerse(); }
  S.vi = 0;
  const dur = S.groupDur; S.groupDur = 0;
  if (c.verseReps === 0 || S.rep + 1 < c.verseReps) { S.rep++; return pauseThen(dur); }
  S.rep = 0;
  if (S.gi + 1 < S.groups.length) {
    const nextS = S.groups[S.gi + 1][0][0];
    if (S.sleepSurah && nextS !== S.sleepSurah) return stop();
    S.gi++; return pauseThen(dur);
  }
  if (S.sleepSurah) return stop();
  if (c.rangeReps === 0 || S.rangeRep + 1 < c.rangeReps) { S.rangeRep++; S.gi = 0; return pauseThen(dur); }
  const end = endCb; stop(); end?.();
};
let endCb = null;
export const onEnd = (fn) => { endCb = fn; };

// ---------- Pauses : silence de la bonne durée ----------
const silences = new Map();
function silenceUrl(sec) {
  const key = Math.max(0.5, Math.round(sec * 2) / 2);
  if (silences.has(key)) return silences.get(key);
  const rate = 8000, n = Math.round(rate * key), buf = new ArrayBuffer(44 + n), d = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, rate, true); d.setUint32(28, rate, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128);
  const u = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  silences.set(key, u); return u;
}
export function pauseSeconds(lastDur) {
  const p = conf().pause;
  if (p === 'none') return 0;
  if (p === 'same') return Math.min(90, lastDur || 3);
  return Number(p) || 0;
}
function pauseThen(lastDur) {
  const sec = pauseSeconds(lastDur);
  if (!sec) return playVerse();
  S.phase = 'pause';
  audio.src = silenceUrl(sec); audio.playbackRate = 1;
  audio.play().catch(() => {});
  emit();
}

// ---------- Commandes ----------
export function toggle() { if (!S) return; if (audio.paused) audio.play().catch(() => {}); else audio.pause(); }
export function next() {
  if (!S) return;
  S.vi = 0; S.rep = 0; S.groupDur = 0;
  if (S.gi + 1 < S.groups.length) S.gi++; else { S.gi = 0; S.rangeRep = 0; }
  playVerse();
}
export function prev() {
  if (!S) return;
  // Au début du verset : groupe précédent ; sinon on recommence le groupe en cours
  if (S.phase === 'verse' && audio.currentTime < 2 && S.vi === 0 && S.gi > 0) S.gi--;
  S.vi = 0; S.rep = 0; S.groupDur = 0;
  playVerse();
}
export function stop(silent) {
  audio.pause(); audio.removeAttribute('src'); try { audio.load(); } catch {}
  S = null;
  if (!silent) { emit(); native()?.stop?.().catch?.(() => {}); }
}

// ---------- Écran verrouillé / notification (module Android) ----------
let lastPush = '';
function pushNative() {
  const n = native(); if (!n) return;
  const c = current();
  if (!c) { lastPush = ''; return; }
  const title = `${Q.surah(c.s).tr} · verset ${c.a}`;
  const sub = c.phase === 'pause' ? 'Pause : à toi de répéter' : `Al-Husary${c.reps !== 1 ? ` · ${c.rep}/${c.reps || '∞'}` : ''}`;
  const key = title + sub + isPlaying();
  if (key === lastPush) return; lastPush = key;
  n.update({ title, subtitle: sub, playing: isPlaying() }).catch(() => {});
}
try {
  native()?.addListener?.('action', ({ action }) => {
    if (action === 'play' && S && audio.paused) audio.play().catch(() => {});
    if (action === 'pause' && S && !audio.paused) audio.pause();
    if (action === 'toggle') toggle();
    if (action === 'next') next();
    if (action === 'prev') prev();
    if (action === 'stop') stop();
  });
} catch {}
