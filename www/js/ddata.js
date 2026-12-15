// Données des douas : thèmes, adhkar du matin et du soir, doua de la semaine et révision espacée.
// Aucune dépendance vers l'interface.
import { state, save, uid, todayIso, parseDay } from './store.js';
import { rate, dueDate } from './srs.js';

// ---------- État (dans la sauvegarde principale) ----------
export const dstate = () => {
  const d = (state.duas ||= {});
  d.week ??= null;          // { id, since } : la doua en cours d'apprentissage
  d.mem ||= {};             // { [id]: { status: 'learning'|'known', since, last, interval, ease, history } }
  d.adhkarLog ||= {};       // { 'AAAA-MM-JJ': { matin: { [id]: n }, soir: { [id]: n } } }
  d.routines ||= {};        // { matin: id, soir: id }
  d.prefs ||= { showTr: true, showFr: true };
  return d;
};

// ---------- Fichier embarqué ----------
let DATA = null;
export async function loadDuas() { if (!DATA) DATA = await (await fetch('duas/duas.json')).json(); return DATA; }
export const data = () => DATA;
export const themes = () => DATA?.themes || [];
export const duaById = (id) => DATA?.duas.find(d => d.id === id) || null;
export const byTheme = (id) => (DATA?.duas || []).filter(d => d.themes.includes(id));
export const adhkar = (when) => (DATA?.duas || []).filter(d => d.adhkar && (d.adhkar.when === when || d.adhkar.when === 'both'));

// ---------- Routines des adhkar (créées une seule fois) ----------
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export function initDuas(onLoaded) {
  // Le fichier est chargé dès le démarrage : le rituel et le widget en ont besoin
  loadDuas().then(() => onLoaded?.()).catch(() => {});
  const d = dstate();
  if (d.seeded) return;
  const base = { freq: 'daily', days: ALL_DAYS, weekday: 1, monthDay: 1, goalId: null, log: {}, createdAt: Date.now() };
  const matin = { ...base, id: uid(), title: '🌅 Adhkar du matin', time: '07:30', reminder: true, log: {} };
  const soir = { ...base, id: uid(), title: '🌙 Adhkar du soir', time: '22:20', reminder: false, log: {},
    ritual: { on: true, types: ['work', 'eni', 'weekend', 'free'], minutes: 10, time: '22:20', step: 'Ouvrir Douas › Adhkar › Soir' } };
  state.routines.push(matin, soir);
  d.routines = { matin: matin.id, soir: soir.id };
  d.seeded = true;
  save();
}

// Heure des adhkar du matin selon le type de journée choisi la veille dans le rituel
const MORNING = { work: '06:40', eni: '07:30', weekend: '09:00', free: '09:00' };
export const morningTime = (iso, type = state.ritualLog?.[iso]?.type) => MORNING[type] || '07:30';

// ---------- Compteur des adhkar ----------
const logOf = (iso, when) => ((dstate().adhkarLog[iso] ||= {})[when] ||= {});
export function dhikrCount(id, when, iso = todayIso()) {
  const d = duaById(id), n = dstate().adhkarLog[iso]?.[when]?.[id] || 0;
  return { n, count: d?.adhkar?.count || 1, done: n >= (d?.adhkar?.count || 1) };
}
export function countDhikr(id, when, iso = todayIso()) {
  const d = duaById(id); if (!d?.adhkar) return null;
  const log = logOf(iso, when);
  log[id] = Math.min(d.adhkar.count, (log[id] || 0) + 1);
  // Liste terminée : la routine du moment est cochée pour ce jour
  if (listDone(when, iso)) {
    const r = state.routines.find(x => x.id === dstate().routines[when]);
    if (r) r.log[iso] = true;
  }
  save();
  return dhikrCount(id, when, iso);
}
export function resetDhikr(id, when, iso = todayIso()) {
  const log = logOf(iso, when); delete log[id]; save();
}
export const listDone = (when, iso = todayIso()) => {
  const list = adhkar(when);
  return list.length > 0 && list.every(d => dhikrCount(d.id, when, iso).done);
};

// ---------- Apprendre (la doua de la semaine) et réviser ----------
export function setWeek(id) {
  const d = dstate();
  d.week = { id, since: todayIso() };
  const m = (d.mem[id] ||= {});
  if (m.status !== 'known') { m.status = 'learning'; m.since ||= todayIso(); }
  save();
}
export function clearWeek() { const d = dstate(); if (d.week && d.mem[d.week.id]?.status === 'learning') delete d.mem[d.week.id]; d.week = null; save(); }
export function markLearned(id) {
  const d = dstate(), m = (d.mem[id] ||= {});
  m.status = 'known'; m.last = todayIso(); m.interval = 3; m.ease = 2.2; m.learned = todayIso();
  if (d.week?.id === id) d.week = null;
  save();
}
export function forget(id) { const d = dstate(); delete d.mem[id]; if (d.week?.id === id) d.week = null; save(); }
export const known = () => Object.entries(dstate().mem).filter(([, m]) => m.status === 'known').map(([id]) => id);
export function dueDuas() {
  const t = todayIso();
  return Object.entries(dstate().mem).filter(([, m]) => m.status === 'known').map(([id, m]) => ({ id, ...m, due: dueDate(m) }))
    .sort((a, b) => a.due.localeCompare(b.due) || (a.ease || 2.2) - (b.ease || 2.2))
    .map(x => ({ ...x, isDue: x.due <= t }));
}
export function rateDua(id, q) {
  const m = dstate().mem[id]; if (!m) return;
  rate(m, q); save();
}

// ---------- Doua du jour (widget) ----------
const DAILY = ['repas', 'maison', 'sommeil'];
export function duaOfDay(iso = todayIso()) {
  const w = dstate().week; if (w && duaById(w.id)) return duaById(w.id);
  const pool = (DATA?.duas || []).filter(d => !d.quran && d.themes.some(t => DAILY.includes(t)));
  if (!pool.length) return null;
  const n = Math.floor(parseDay(iso).getTime() / 864e5);
  return pool[((n % pool.length) + pool.length) % pool.length];
}
