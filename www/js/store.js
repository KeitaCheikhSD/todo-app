// État de l'appli, persistance et utilitaires de dates
const KEY = 'todo-app-v1';
export const COLORS = ['#2f6f5e', '#4a7fb5', '#8e5bd6', '#d1495b', '#e09f3e', '#3aa3a3', '#7a7f8a'];
export const HORIZONS = [
  { id: 'short', name: 'Court terme', hint: 'Moins de 3 mois', color: '#3aa3a3' },
  { id: 'mid', name: 'Moyen terme', hint: '3 à 12 mois', color: '#8e5bd6' },
  { id: 'long', name: 'Long terme', hint: '1 an et plus', color: '#e09f3e' },
];

const defaultState = () => ({
  version: 2,
  lists: [
    { id: 'perso', name: 'Perso', color: '#4a7fb5' },
    { id: 'travail', name: 'Travail', color: '#e09f3e' },
    { id: 'courses', name: 'Courses', color: '#2f6f5e' },
  ],
  tasks: [], routines: [], goals: [], notes: [],
  settings: { daily: { on: false, time: '08:00' } },
  showDone: false,
  nextNotifId: 1,
});

export function migrate(s) {
  const d = defaultState();
  s = { ...d, ...s };
  s.settings = { ...d.settings, ...(s.settings || {}), daily: { ...d.settings.daily, ...(s.settings?.daily || {}) } };
  for (const k of ['lists', 'tasks', 'routines', 'goals', 'notes']) if (!Array.isArray(s[k])) s[k] = [];
  s.tasks.forEach(t => { t.subtasks ||= []; if (t.order === undefined) t.order = null; if (t.goalId === undefined) t.goalId = null; });
  s.routines.forEach(r => { r.log ||= {}; r.days ||= [0, 1, 2, 3, 4, 5, 6]; });
  s.goals.forEach(g => { g.steps ||= []; });
  s.version = 2;
  return s;
}

export let state;
try { state = migrate(JSON.parse(localStorage.getItem(KEY)) || {}); } catch { state = defaultState(); }

const listeners = new Set();
export const onSave = (fn) => listeners.add(fn);
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
}
export function replaceState(next) {
  state = migrate(next);
  save();
}
export const nextId = () => state.nextNotifId++;
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- Dates ----------
export const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => isoDay(new Date());
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const nowHM = () => new Date().toTimeString().slice(0, 5);

export function dayLabel(iso, time) {
  const today = todayIso();
  let label;
  if (iso === today) label = "Aujourd'hui";
  else if (iso === isoDay(addDays(new Date(), 1))) label = 'Demain';
  else if (iso === isoDay(addDays(new Date(), -1))) label = 'Hier';
  else {
    const d = parseDay(iso);
    label = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
  }
  return time ? `${label} · ${time}` : label;
}

export function relativeDays(iso) {
  const n = Math.round((parseDay(iso) - parseDay(todayIso())) / 864e5);
  if (n === 0) return "aujourd'hui";
  if (n > 0) return n < 60 ? `dans ${n} j` : n < 730 ? `dans ${Math.round(n / 30)} mois` : `dans ${Math.round(n / 365)} ans`;
  return -n < 60 ? `il y a ${-n} j` : `il y a ${Math.round(-n / 30)} mois`;
}

// Période d'une routine (clé unique par jour / semaine / mois)
export function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${pad(Math.ceil(((t - y0) / 864e5 + 1) / 7))}`;
}
export function periodKey(r, d = new Date()) {
  if (r.freq === 'weekly') return isoWeek(d);
  if (r.freq === 'monthly') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  return isoDay(d);
}
export function routineAppliesOn(r, d) {
  if (r.freq === 'daily') return r.days.includes(d.getDay());
  if (r.freq === 'weekly') return d.getDay() === (r.weekday ?? 1);
  if (r.freq === 'monthly') {
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return d.getDate() === Math.min(r.monthDay || 1, last);
  }
  return false;
}
// Une routine est « à faire maintenant » si sa période en cours est active aujourd'hui
export function routineIsCurrent(r, d = new Date()) {
  return r.freq === 'daily' ? r.days.includes(d.getDay()) : true;
}
export const routineDone = (r, d = new Date()) => !!r.log[periodKey(r, d)];

export function routineStreak(r) {
  let n = 0, d = new Date();
  if (!routineDone(r, d)) d = r.freq === 'weekly' ? addDays(d, -7) : r.freq === 'monthly' ? new Date(d.getFullYear(), d.getMonth() - 1, 1) : addDays(d, -1);
  for (let i = 0; i < 400; i++) {
    if (r.freq === 'daily' && !r.days.includes(d.getDay())) { d = addDays(d, -1); continue; }
    if (!routineDone(r, d)) break;
    n++;
    d = r.freq === 'weekly' ? addDays(d, -7) : r.freq === 'monthly' ? new Date(d.getFullYear(), d.getMonth() - 1, 1) : addDays(d, -1);
  }
  return n;
}

export const isLate = (t) => !t.done && t.due && (t.due < todayIso() || (t.due === todayIso() && t.dueTime && t.dueTime < nowHM()));

// Avancement d'un objectif : valeur chiffrée si définie, sinon étapes + tâches liées + sous-objectifs
export function metricPct(m) {
  if (!m || m.target == null || m.start == null || m.target === m.start) return null;
  const cur = m.current ?? m.start;
  return Math.max(0, Math.min(100, Math.round((cur - m.start) / (m.target - m.start) * 100)));
}
export function goalProgress(g, depth = 0) {
  const linked = state.tasks.filter(t => t.goalId === g.id);
  const children = depth < 4 ? state.goals.filter(c => c.parentId === g.id) : [];
  const total = g.steps.length + linked.length + children.length;
  const childDone = children.reduce((a, c) => a + goalProgress(c, depth + 1).pct / 100, 0);
  const done = g.steps.filter(s => s.done).length + linked.filter(t => t.done).length + childDone;
  const mp = metricPct(g.metric);
  const pct = g.done ? 100 : mp != null ? mp : total ? Math.round(done / total * 100) : 0;
  return { total, done: Math.round(done), pct, children: children.length };
}
// Régularité des routines liées à un objectif (4 dernières semaines)
export function routineRate(r, weeks = 4) {
  let ok = 0, n = 0; const today = parseDay(todayIso()); const seen = new Set();
  for (let i = 1; i <= weeks * 7; i++) {
    const d = addDays(today, -i);
    if (r.createdAt && d.getTime() < r.createdAt - 864e5) break;
    if (r.freq === 'daily' && !r.days.includes(d.getDay())) continue;
    if (r.freq !== 'daily' && !routineAppliesOn(r, d)) continue;
    const k = periodKey(r, d); if (seen.has(k)) continue;
    seen.add(k); n++; if (r.log[k]) ok++;
  }
  return { ok, n, pct: n ? Math.round(ok / n * 100) : null };
}
export function goalRegularity(g) {
  const rs = state.routines.filter(r => r.goalId === g.id);
  const rates = rs.map(r => routineRate(r)).filter(x => x.n);
  if (!rates.length) return rs.length ? { pct: null, count: rs.length } : null;
  return { pct: Math.round(rates.reduce((a, x) => a + x.ok, 0) / rates.reduce((a, x) => a + x.n, 0) * 100), count: rs.length };
}
