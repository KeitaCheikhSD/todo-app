// Moteur de planification : créneaux libres d'une journée, classement des tâches, placement, charge
import { state, save, todayIso, parseDay, addDays, isoDay, routineAppliesOn, isLate, pad } from './store.js';

export const plannerSettings = () => (state.settings.planner ||= {
  start: '08:30', end: '19:00', lunchStart: '12:30', lunchEnd: '13:30', buffer: 10, weekends: true, notifyBlocks: true,
});
export const DEFAULT_DURATION = 30;
// Un plan passé non réalisé ne compte plus : la tâche redevient « à planifier »
export const isPlanned = (t) => !!(t.plan && t.plan.day >= todayIso());
export const durationOf = (t) => t.duration || DEFAULT_DURATION;
const toMin = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + (m || 0); };
export const toHM = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
export const isWorkDay = (iso) => { const d = parseDay(iso).getDay(); return plannerSettings().weekends || (d !== 0 && d !== 6); };

// Intervalles occupés d'une journée (en minutes depuis minuit)
export function busyIntervals(iso, events, { excludeTaskIds = new Set(), includePlanned = true } = {}) {
  const dayStart = parseDay(iso).getTime(), out = [];
  for (const e of events) {
    if (e.allDay || e.startDay > iso || e.endDay < iso) continue;
    const s = Math.max(0, Math.round((e.start - dayStart) / 60000)), en = Math.min(1440, Math.round((e.end - dayStart) / 60000));
    if (en > s) out.push({ s, e: en, kind: 'event', ref: e });
  }
  const d = parseDay(iso);
  for (const r of state.routines) if (r.time && routineAppliesOn(r, d)) out.push({ s: toMin(r.time), e: toMin(r.time) + (r.duration || 20), kind: 'routine', ref: r });
  for (const t of state.tasks) {
    if (t.done || excludeTaskIds.has(t.id)) continue;
    if (includePlanned && t.plan?.day === iso) out.push({ s: toMin(t.plan.start), e: toMin(t.plan.start) + durationOf(t), kind: 'task', ref: t });
    else if (!isPlanned(t) && t.due === iso && t.dueTime) out.push({ s: toMin(t.dueTime), e: toMin(t.dueTime) + durationOf(t), kind: 'fixed', ref: t });
  }
  return out.sort((a, b) => a.s - b.s);
}

// Créneaux libres dans la journée type (pause déjeuner, marge entre blocs, heure actuelle)
export function freeSlots(iso, busy) {
  const p = plannerSettings();
  let from = toMin(p.start); const to = toMin(p.end);
  if (iso === todayIso()) { const n = new Date(); from = Math.max(from, Math.ceil((n.getHours() * 60 + n.getMinutes() + 5) / 15) * 15); }
  const blocks = [...busy.map(b => ({ s: b.s - (b.kind === 'event' ? p.buffer : 0), e: b.e + (b.kind === 'event' ? p.buffer : 5) })), { s: toMin(p.lunchStart), e: toMin(p.lunchEnd) }]
    .sort((a, b) => a.s - b.s);
  const slots = []; let cur = from;
  for (const b of blocks) {
    if (b.e <= cur) continue;
    if (b.s > cur) slots.push({ s: cur, e: Math.min(b.s, to) });
    cur = Math.max(cur, b.e);
    if (cur >= to) break;
  }
  if (cur < to) slots.push({ s: cur, e: to });
  return slots.filter(s => s.e - s.s >= 15);
}

// Premier créneau libre pour une durée donnée, à partir d'un jour (jusqu'à 7 jours)
export function nextFreeSlot(fromIso, duration, events, excludeTaskId) {
  for (let i = 0; i < 8; i++) {
    const iso = isoDay(addDays(parseDay(fromIso), i));
    if (!isWorkDay(iso) && i > 0) continue;
    const slots = freeSlots(iso, busyIntervals(iso, events, { excludeTaskIds: new Set([excludeTaskId]) }));
    const s = slots.find(x => x.e - x.s >= duration);
    if (s) return { day: iso, start: toHM(s.s) };
  }
  return null;
}

// Blocs de tâches qui chevauchent un événement
export function conflicts(iso, events) {
  const busy = busyIntervals(iso, events).filter(b => b.kind === 'event');
  return state.tasks.filter(t => !t.done && t.plan?.day === iso).filter(t => {
    const s = toMin(t.plan.start), e = s + durationOf(t);
    return busy.some(b => b.s < e && b.e > s);
  });
}

export function applyPlan(iso, blocks) {
  for (const b of blocks) b.task.plan = { day: iso, start: toHM(b.start) };
  state.planLog ||= [];
  const entry = state.planLog.find(x => x.day === iso);
  const ids = blocks.map(b => b.task.id);
  if (entry) entry.ids = [...new Set([...entry.ids, ...ids])];
  else state.planLog.unshift({ day: iso, ids, at: Date.now() });
  state.planLog = state.planLog.slice(0, 90);
  save();
}

// Plan tenu : part des tâches planifiées effectivement faites
export function planKept(fromIso, toIso) {
  const days = (state.planLog || []).filter(x => x.day >= fromIso && x.day <= toIso);
  let n = 0, ok = 0;
  for (const d of days) for (const id of d.ids) { const t = state.tasks.find(x => x.id === id); if (!t) continue; n++; if (t.done) ok++; }
  return n ? { n, ok, pct: Math.round(ok / n * 100) } : null;
}
