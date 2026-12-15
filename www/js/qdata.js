// Données du Coran : texte arabe embarqué, traduction (QuranEnc) et audio (Al-Husary) stockés hors connexion,
// mémorisation et révision espacée. Aucune dépendance vers l'interface.
import { state, save, todayIso, isoDay, addDays, parseDay } from './store.js';
import { rate, dueDate } from './srs.js';
export { dueDate };

export const FR_KEY = 'french_hameedullah';
const QENC = 'https://quranenc.com/api/v1';
const P = window.Capacitor?.Plugins || {};
const isNative = !!window.Capacitor?.isNativePlatform?.();

// ---------- État (petit, dans la sauvegarde principale) ----------
export const qs = () => {
  const q = (state.quran ||= {});
  q.read ||= { page: 1 };
  q.readLog ||= {};        // { 'AAAA-MM-JJ': nombre de pages lues }
  q.khatma ||= { start: todayIso(), done: [] };
  q.mem ||= {};            // { [sourate]: { status, learned, since, last, interval, ease, history:[{d,q}] } }
  q.hard ||= {};           // { 'S:A': true } versets difficiles
  q.prefs ||= { loop: 3, showFr: true, size: 26, mask: false };
  q.prefs.showTr ??= true;
  return q;
};

// ---------- Texte arabe et métadonnées (embarqués) ----------
let META = null, AR = null;
export async function loadMeta() { if (!META) META = await (await fetch('quran/meta.json')).json(); return META; }
export async function loadArabic() { if (!AR) AR = await (await fetch('quran/ar.json')).json(); return AR; }
export const meta = () => META;
export const arabicLoaded = () => !!AR;
// Phonétique (Tanzil.net, via quran-json) chargée à la demande
let TR = null;
export async function loadTranslit() { if (!TR) TR = await (await fetch('quran/translit.json')).json(); return TR; }
export const translit = (s, a) => TR?.[s - 1]?.[a - 1] || '';
export const surah = (n) => META.surahs[n - 1];
export const globalId = (s, a) => META.surahs[s - 1].start + a - 1;          // 1..6236
export const pageOf = (s, a) => META.pages[globalId(s, a) - 1];
export const juzOf = (s, a) => META.juz[globalId(s, a) - 1];
export function versesOfPage(p) {
  const out = [];
  for (const s of META.surahs) for (let a = 1; a <= s.v; a++) if (META.pages[s.start + a - 2] === p) out.push([s.n, a]);
  return out;
}
export function firstPageOfSurah(n) { return META.pages[META.surahs[n - 1].start - 1]; }
// Le texte suit l'encodage du Complexe du Roi Fahd (tanwin ouverts en U+0657, U+065E, U+0656) ;
// la police Amiri Quran attend les points de code Unicode standard (U+08F0 à U+08F2). Même texte, autre codage.
const KFGQPC = { '\u0657': '\u08F0', '\u065E': '\u08F1', '\u0656': '\u08F2', '\u2009': ' ' };
const toUnicode = (t) => t.replace(/[\u0657\u065E\u0656\u2009]/g, c => KFGQPC[c]);
export const arabic = (s, a) => toUnicode(AR?.[s - 1]?.[a - 1] || '');
export const BASMALA = () => arabic(1, 1);

// ---------- IndexedDB (traduction et audio hors connexion) ----------
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('coran', 2);
    // v2 : ajout du tafsir (les magasins existants sont gardés)
    r.onupgradeneeded = () => { const d = r.result; for (const st of ['fr', 'audio', 'info', 'tafsir']) if (!d.objectStoreNames.contains(st)) d.createObjectStore(st); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function idb(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => { const tx = d.transaction(store, mode); const st = tx.objectStore(store); const req = fn(st); tx.oncomplete = () => res(req?.result); tx.onerror = () => rej(tx.error); });
}
export const idbGet = (store, key) => idb(store, 'readonly', st => st.get(key));
export const idbPut = (store, key, val) => idb(store, 'readwrite', st => st.put(val, key));
export const idbKeys = (store) => idb(store, 'readonly', st => st.getAllKeys());
export const idbDel = (store, key) => idb(store, 'readwrite', st => st.delete(key));

// ---------- Réseau (natif si possible : pas de souci de CORS) ----------
async function getJson(url) {
  if (isNative && P.CapacitorHttp) {
    try {
      const r = await P.CapacitorHttp.get({ url, headers: { Accept: 'application/json' } });
      if (r.status < 400) return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    } catch {}
  }
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
}
async function getBlob(url) {
  if (isNative && P.CapacitorHttp) {
    try {
      const r = await P.CapacitorHttp.get({ url, responseType: 'blob' });
      if (r.status < 400 && typeof r.data === 'string') {
        const bin = atob(r.data), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: 'audio/mpeg' });
      }
    } catch {}
  }
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob();
}

// ---------- Traduction française (Hamidullah, QuranEnc) ----------
const frCache = new Map();
export async function frSurah(n) {
  if (frCache.has(n)) return frCache.get(n);
  const v = await idbGet('fr', n).catch(() => null);
  if (v) frCache.set(n, v);
  return v || null;
}
export async function frInfo() { return (await idbGet('info', 'fr').catch(() => null)) || null; }
export async function frCount() { return (await idbKeys('fr').catch(() => [])).length; }
// Télécharge les sourates manquantes (reprend là où ça s'est arrêté)
export async function downloadFr(onProgress, force) {
  let version = null;
  try {
    const list = await getJson(`${QENC}/translations/list/fr`);
    const t = (list.translations || list || []).find?.(x => x.key === FR_KEY);
    if (t) version = { version: t.version, last_update: t.last_update, title: t.title, description: t.description };
  } catch {}
  const have = new Set(force ? [] : await idbKeys('fr').catch(() => []));
  let done = have.size;
  for (let n = 1; n <= 114; n++) {
    if (have.has(n)) continue;
    const data = await getJson(`${QENC}/translation/sura/${FR_KEY}/${n}`);
    const rows = (data.result || []).map(r => ({ a: Number(r.aya), t: r.translation || '', f: r.footnotes || '' })).sort((x, y) => x.a - y.a);
    if (!rows.length) throw new Error('Réponse vide pour la sourate ' + n);
    await idbPut('fr', n, rows); frCache.set(n, rows);
    onProgress?.(++done, 114);
  }
  await idbPut('info', 'fr', { ...(version || {}), at: Date.now() });
  return version;
}
// Vérifie si QuranEnc a publié une version plus récente
export async function checkFrUpdate() {
  const cur = await frInfo();
  try {
    const list = await getJson(`${QENC}/translations/list/fr`);
    const t = (list.translations || []).find(x => x.key === FR_KEY);
    return t && cur?.version && t.version !== cur.version ? t.version : null;
  } catch { return null; }
}

// ---------- Tafsir : Résumé de l'Exégèse (Al-Mukhtasar), QuranEnc ----------
// Téléchargé sourate par sourate au premier usage, puis lisible hors connexion. Texte non modifié.
export const TF_KEY = 'french_mokhtasar';
const tfCache = new Map(), tfPending = new Map();
// Sourate déjà sur le téléphone, ou null
export async function tafsirStored(n) {
  if (tfCache.has(n)) return tfCache.get(n);
  const v = await idbGet('tafsir', n).catch(() => null);
  if (v) tfCache.set(n, v);
  return v || null;
}
// Sourate sur le téléphone, sinon téléchargée maintenant (erreur si pas de connexion)
export async function tafsirSurah(n) {
  const have = await tafsirStored(n); if (have) return have;
  if (!tfPending.has(n)) tfPending.set(n, (async () => {
    const data = await getJson(`${QENC}/translation/sura/${TF_KEY}/${n}`);
    const rows = (data.result || []).map(r => ({ a: Number(r.aya), t: r.translation || '', f: r.footnotes || '' })).sort((x, y) => x.a - y.a);
    if (!rows.length) throw new Error('Réponse vide pour la sourate ' + n);
    await idbPut('tafsir', n, rows); tfCache.set(n, rows);
    if (!(await idbGet('info', 'tafsir').catch(() => null))) await idbPut('info', 'tafsir', { at: Date.now() });
    return rows;
  })().finally(() => tfPending.delete(n)));
  return tfPending.get(n);
}
export const tafsirOf = async (s, a) => (await tafsirSurah(s)).find(x => x.a === a) || null;
export async function tafsirCount() { return (await idbKeys('tafsir').catch(() => [])).length; }
export async function tafsirInfo() { return (await idbGet('info', 'tafsir').catch(() => null)) || null; }
export async function downloadAllTafsir(onProgress) {
  const have = new Set(await idbKeys('tafsir').catch(() => []));
  let done = have.size;
  for (let n = 1; n <= 114; n++) { if (have.has(n)) continue; await tafsirSurah(n); onProgress?.(++done, 114); }
  await idbPut('info', 'tafsir', { at: Date.now() });
}

// ---------- Audio : Al-Husary, verset par verset ----------
const pad3 = (n) => String(n).padStart(3, '0');
export const audioUrls = (s, a) => [
  `https://cdn.islamic.network/quran/audio/128/ar.husary/${globalId(s, a)}.mp3`,
  `https://everyayah.com/data/Husary_128kbps/${pad3(s)}${pad3(a)}.mp3`,
];
const blobUrls = new Map();
export async function audioSrc(s, a) {
  const key = `${s}:${a}`;
  if (blobUrls.has(key)) return [blobUrls.get(key)];
  const b = await idbGet('audio', key).catch(() => null);
  if (b) { const u = URL.createObjectURL(b); blobUrls.set(key, u); return [u]; }
  return audioUrls(s, a);
}
export async function surahAudioDownloaded(n) {
  const keys = new Set(await idbKeys('audio').catch(() => []));
  const s = META.surahs[n - 1]; let c = 0;
  for (let a = 1; a <= s.v; a++) if (keys.has(`${n}:${a}`)) c++;
  return { have: c, total: s.v };
}
export async function downloadSurahAudio(n, onProgress) {
  const s = META.surahs[n - 1];
  const keys = new Set(await idbKeys('audio').catch(() => []));
  for (let a = 1; a <= s.v; a++) {
    if (!keys.has(`${n}:${a}`)) {
      let blob = null, err = null;
      for (const u of audioUrls(n, a)) { try { blob = await getBlob(u); break; } catch (e) { err = e; } }
      if (!blob) throw err || new Error('Téléchargement impossible');
      await idbPut('audio', `${n}:${a}`, blob);
    }
    onProgress?.(a, s.v);
  }
}
export async function deleteSurahAudio(n) {
  const s = META.surahs[n - 1];
  for (let a = 1; a <= s.v; a++) { await idbDel('audio', `${n}:${a}`).catch(() => {}); const u = blobUrls.get(`${n}:${a}`); if (u) { URL.revokeObjectURL(u); blobUrls.delete(`${n}:${a}`); } }
}

// ---------- Lecture et khatma ----------
export function markPageRead(p) {
  const q = qs(), t = todayIso();
  q.readLog[t] = (q.readLog[t] || 0) + 1;
  if (p >= 604) { q.khatma.done.push({ at: Date.now(), start: q.khatma.start }); q.khatma.start = todayIso(); q.read.page = 1; }
  else q.read.page = p + 1;
  markReadingRoutine();
  save();
  return p >= 604;
}
// Lire au moins une page coche la routine « Lire le Coran » du jour
function markReadingRoutine() {
  const r = state.routines.find(x => /coran/i.test(x.title));
  if (r && r.freq === 'daily') r.log[todayIso()] = true;
}
export function readingStats() {
  const q = qs(), today = parseDay(todayIso());
  let pages14 = 0, days14 = 0, streak = 0;
  for (let i = 0; i < 14; i++) { const n = q.readLog[isoDay(addDays(today, -i))] || 0; pages14 += n; if (n) days14++; }
  for (let i = q.readLog[todayIso()] ? 0 : 1; i < 400; i++) { if (q.readLog[isoDay(addDays(today, -i))]) streak++; else break; }
  const perDay = pages14 / 14;
  const left = 604 - q.read.page + 1;
  const eta = perDay > 0 ? addDays(today, Math.ceil(left / perDay)) : null;
  return { page: q.read.page, pct: Math.round((q.read.page - 1) / 604 * 100), perDay, days14, streak, eta, today: q.readLog[todayIso()] || 0, khatmas: q.khatma.done.length };
}

// ---------- Mémorisation ----------
export const memOf = (n) => qs().mem[n] || { status: 'todo', learned: 0 };
export function setStatus(n, status) {
  const q = qs(), m = (q.mem[n] ||= { status: 'todo', learned: 0 });
  m.status = status;
  if (status === 'known') {
    m.learned = surah(n).v; m.since ||= todayIso();
    if (!m.last) { m.last = todayIso(); m.interval = 3 + (n % 5); m.ease = 2.2; } // révisions étalées dans le temps
  }
  if (status === 'learning') m.since ||= todayIso();
  if (status === 'todo') { m.learned = 0; delete m.last; delete m.interval; }
  syncMemGoal(); save();
}
export const knownCount = () => Object.values(qs().mem).filter(m => m.status === 'known').length;
export const learning = () => Object.entries(qs().mem).filter(([, m]) => m.status === 'learning').map(([n, m]) => ({ n: +n, ...m }));
// Prochaine sourate à apprendre : on remonte depuis la fin du Coran (Juz' Amma d'abord)
export function nextToLearn() {
  const l = learning()[0]; if (l) return l.n;
  for (let n = 114; n >= 1; n--) if (memOf(n).status !== 'known') return n;
  return null;
}
// L'objectif chiffré « sourates » suit le nombre de sourates mémorisées
export function syncMemGoal() {
  const g = state.goals.find(x => !x.done && x.metric && (/sourate/i.test(x.metric.unit || '') || /sourate/i.test(x.title)));
  if (!g) return;
  const k = knownCount();
  if (g.metric.current !== k) {
    g.metric.current = k;
    const h = g.metric.history ||= [];
    if (h.length && h[h.length - 1].d === todayIso()) h[h.length - 1].v = k; else h.push({ d: todayIso(), v: k });
  }
}

// ---------- Révision espacée ----------
export function dueRevisions() {
  const t = todayIso();
  return Object.entries(qs().mem).filter(([, m]) => m.status === 'known').map(([n, m]) => ({ n: +n, ...m, due: dueDate(m) }))
    .sort((a, b) => a.due.localeCompare(b.due) || (a.ease || 2.2) - (b.ease || 2.2))
    .map(x => ({ ...x, isDue: x.due <= t }));
}
// Note après révision : 'easy' | 'hesit' | 'hard'
export function rateRevision(n, q) {
  const m = qs().mem[n]; if (!m) return;
  rate(m, q);
  save();
}
export const revisedThisWeek = () => Object.values(qs().mem).reduce((a, m) => a + (m.history || []).filter(h => h.d >= isoDay(addDays(new Date(), -6))).length, 0);

// ---------- Pour le rituel du soir ----------
export function ritualHints() {
  if (!META) return null;
  const q = qs(), p = q.read.page;
  const s = META.surahs.find((x, i) => META.pages[x.start - 1] <= p && (!META.surahs[i + 1] || META.pages[META.surahs[i + 1].start - 1] > p));
  const rev = dueRevisions()[0];
  const nl = nextToLearn(), l = nl && memOf(nl);
  return {
    readStep: `Reprendre page ${p}${s ? ` (${s.tr})` : ''}`,
    revision: rev ? { n: rev.n, title: `📖 Réviser ${surah(rev.n).tr}`, step: rev.isDue ? 'Révision prévue aujourd\'hui : la réciter de mémoire, puis noter' : 'La réciter de mémoire, puis vérifier' } : null,
    memo: nl ? { n: nl, title: `🧠 ${l.status === 'learning' ? 'Continuer' : 'Commencer'} ${surah(nl).tr}`, step: l.status === 'learning' && l.learned ? `Reprendre au verset ${l.learned + 1} / ${surah(nl).v}` : 'Écouter la sourate 3 fois, puis répéter verset par verset' } : null,
  };
}
