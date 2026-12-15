// Rituel « Préparer demain » piloté par la Vision : les objectifs, les routines et des propositions
// personnelles alimentent les suggestions du soir, adaptées au type de journée et à l'agenda.
import { state, save, uid, todayIso, isoDay, addDays, parseDay, routineDone, periodKey, isoWeek, routineAppliesOn } from './store.js';
import { $, esc, icon, toast, vibrate, openSheet, closeSheets } from './ui.js';
import { getUpcoming } from './calendar.js';
import * as P from './planner.js';
import { ritualHints } from './qdata.js';
import { dueDuas, duaById, dstate } from './ddata.js';

export const TYPES = {
  eni: { label: 'Jour ENI', short: 'ENI', emoji: '🎓', hint: 'Plus d\'énergie : une vraie session sur tes objectifs' },
  work: { label: 'Jour en entreprise', short: 'Entreprise', emoji: '🏢', hint: 'Journée pleine : juste une petite chose le soir' },
  weekend: { label: 'Week-end', short: 'Week-end', emoji: '🌿', hint: 'Le bon moment pour avancer sur ta vision' },
  free: { label: 'Journée libre', short: 'Libre', emoji: '☀️', hint: 'Du temps pour avancer' },
};
export const MOMENTS = {
  morning: { label: 'Le matin', from: '07:00', to: '12:30' },
  pause: { label: 'Pendant une pause', from: '12:00', to: '14:00' },
  evening: { label: 'Le soir', from: '18:00', to: '23:00' },
  time: { label: 'À une heure précise' },
};
export const FREQS = { each: 'Chaque jour concerné', w1: '1 fois par semaine', w2: '2 fois par semaine', w3: '3 fois par semaine' };
const DEFAULT_MAX = { work: 1, eni: 3, weekend: 3, free: 3 };

export const ritualSettings = () => {
  const rs = (state.settings.ritual ||= { on: true, time: '22:00', checklist: ['Habits', 'Repas', 'Sac'], defaultWeekday: 'work', setup: false, refs: {} });
  rs.max ||= { ...DEFAULT_MAX };
  rs.custom ||= [];
  rs.refs ||= {};
  migrateTemplates(rs);
  return rs;
};
const logFor = (iso) => ((state.ritualLog ||= {})[iso] ||= { checked: [], answers: {}, done: false });
export const tomorrowIso = () => isoDay(addDays(new Date(), 1));
export const targetDay = () => new Date().getHours() < 5 ? todayIso() : tomorrowIso();
export const ritualDoneFor = (iso) => !!state.ritualLog?.[iso]?.done;
const toMin = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + (m || 0); };
const dayNum = (iso) => Math.floor(parseDay(iso).getTime() / 864e5);

// Ancienne version (propositions fixes) → réglages des objectifs, routines et propositions perso
function migrateTemplates(rs) {
  if (!rs.templates || rs.v2) return;
  const tpl = (id) => rs.templates.find(t => t.id === id);
  const goal = (k) => rs.refs?.[k] && state.goals.find(g => g.id === rs.refs[k]);
  const routine = (k) => rs.refs?.[k] && state.routines.find(r => r.id === rs.refs[k]);
  const ai = goal('aiGoal'), qg = goal('quranGoal'), qr = routine('quranRoutine');
  if (ai) {
    ai.ritual = { on: true, slots: [] };
    if (tpl('ai')?.on !== false) ai.ritual.slots.push({ types: ['eni', 'free'], minutes: 40, moment: 'evening', time: '19:30', freq: 'each', label: '🤖 Session AI engineer' });
    if (tpl('vision')?.on !== false) ai.ritual.slots.push({ types: ['weekend'], minutes: 60, moment: 'morning', freq: 'w1', label: '🎯 Créneau Vision : AI engineer' });
  }
  if (qg && tpl('memo')?.on !== false) qg.ritual = { on: true, slots: [{ types: ['weekend'], minutes: 30, moment: 'morning', freq: 'w1', label: '🧠 Mémoriser la sourate n°{next}', step: 'Écouter la sourate 3 fois, puis répéter verset par verset' }] };
  if (qr && tpl('quran')?.on !== false) qr.ritual = { on: true, types: ['work', 'eni', 'weekend', 'free'], minutes: 12, time: '22:05', step: 'Reprendre là où tu t\'es arrêté', alt: { every: 3, title: '📖 Réviser une sourate que tu connais', step: 'La réciter de mémoire, puis vérifier' } };
  if (tpl('gym')?.on) rs.custom.push({ id: uid(), on: true, title: '🏋️ Salle', types: ['eni'], weekday: null, minutes: 60, moment: 'time', time: '18:00', freq: 'each', step: 'Préparer ton sac ce soir', optional: true });
  // Les anciennes réponses étaient rangées par proposition fixe : on les rattache aux nouvelles sources
  const map = { quran: qr && 'r:' + qr.id, ai: ai && `g:${ai.id}:0`, vision: ai && `g:${ai.id}:1`, memo: qg && `g:${qg.id}:0` };
  for (const log of Object.values(state.ritualLog || {})) {
    for (const [k, v] of Object.entries(log.answers || {})) if (map[k]) { log.answers[map[k]] = v; delete log.answers[k]; }
    for (const [k, v] of Object.entries(log.taskIds || {})) if (map[k]) { log.taskIds[map[k]] = v; delete log.taskIds[k]; }
  }
  for (const t of state.tasks) if (t.tplId && map[t.tplId]) { t.src = map[t.tplId]; delete t.tplId; }
  delete rs.templates; rs.v2 = true;
}

// ---------- Type de journée, reconnu grâce à l'agenda ----------
export function detectType(iso) {
  const forced = state.ritualLog?.[iso]?.type;
  if (forced) return forced;
  const evs = getUpcoming().filter(e => e.startDay <= iso && e.endDay >= iso);
  if (evs.some(e => /\bENI\b|🎓/i.test(e.title))) return 'eni';
  if (evs.some(e => /entreprise|🏢|alternance/i.test(e.title))) return 'work';
  const wd = parseDay(iso).getDay();
  if (wd === 0 || wd === 6) return 'weekend';
  return ritualSettings().defaultWeekday || 'work';
}

// ---------- Créneaux libres (agenda + ce qui est déjà prévu) ----------
function busyFor(iso, extra) {
  return P.busyIntervals(iso, getUpcoming()).map(x => x.kind === 'event' ? { s: x.s - 10, e: x.e + 10 } : x).concat(extra);
}
function findSlot(iso, minutes, from, to, extra) {
  const busy = busyFor(iso, extra).sort((a, b) => a.s - b.s);
  let cur = toMin(from); const end = toMin(to);
  if (iso === todayIso()) { const n = new Date(); cur = Math.max(cur, n.getHours() * 60 + n.getMinutes() + 5); }
  cur = Math.ceil(cur / 5) * 5;
  for (const b of busy) {
    if (b.e <= cur) continue;
    if (b.s - cur >= minutes && cur + minutes <= end) return cur;
    cur = Math.max(cur, Math.ceil(b.e / 5) * 5);
  }
  return cur + minutes <= end ? cur : null;
}
function placeAt(iso, minutes, moment, time, extra, type) {
  if (moment === 'time' && time) {
    const s = toMin(time);
    if (!busyFor(iso, extra).some(b => b.s < s + minutes && b.e > s)) return s;
    return findSlot(iso, minutes, time, '23:30', extra);
  }
  const m = MOMENTS[moment] || MOMENTS.evening;
  const from = moment === 'morning' && (type === 'weekend' || type === 'free') ? '09:00' : m.from;
  return findSlot(iso, minutes, from, m.to, extra);
}

// ---------- Sources de propositions ----------
function weekCount(src, iso) {
  const wk = isoWeek(parseDay(iso));
  return Object.entries(state.ritualLog || {}).filter(([d, l]) => d !== iso && isoWeek(parseDay(d)) === wk && l.answers?.[src] === 'yes').length;
}
function quiet(src, type) { const st = state.ritualStats?.[src]?.[type]; return !!(st && st.no >= 3 && st.no > 2 * st.yes); }
function nextStep(goal) {
  const family = [goal, ...state.goals.filter(c => c.parentId === goal.id && !c.done)];
  const ids = new Set(family.map(g => g.id));
  const task = state.tasks.filter(t => !t.done && ids.has(t.goalId) && !t.auto && !P.isPlanned(t))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || b.priority - a.priority)[0];
  if (task) return { task, label: task.title };
  for (const g of family) { const s = g.steps.find(x => !x.done); if (s) return { label: s.title }; }
  return null;
}
// Dernière avancée d'un objectif (tâche faite, valeur saisie)
function lastProgress(g) {
  let last = g.createdAt || 0;
  for (const t of state.tasks) if (t.goalId === g.id && t.done && t.doneAt > last) last = t.doneAt;
  const h = g.metric?.history?.[g.metric.history.length - 1]; if (h) last = Math.max(last, parseDay(h.d).getTime());
  return last;
}

function candidates(iso, type) {
  const rs = ritualSettings(), wd = parseDay(iso).getDay(), out = [];
  // Routines
  for (const r of state.routines) {
    const rt = r.ritual; if (!rt?.on || !rt.types?.includes(type)) continue;
    if (r.freq === 'daily' && !routineAppliesOn(r, parseDay(iso))) continue;
    const alt = rt.alt && dayNum(iso) % rt.alt.every === 0;
    const g = r.goalId && state.goals.find(x => x.id === r.goalId);
    // Coran : la proposition nomme la page à reprendre ou la sourate à réviser
    const qh = /coran/i.test(r.title) ? ritualHints() : null;
    const rev = alt && qh?.revision;
    out.push({ src: 'r:' + r.id, kind: 'routine', title: rev ? rev.title : alt ? rt.alt.title : r.title, step: rev ? rev.step : alt ? rt.alt.step : qh ? qh.readStep : rt.step || '', minutes: rt.minutes || 15, moment: 'time', time: rt.time || r.time || '21:00',
      why: alt ? 'pour garder ce que tu sais déjà' : `ta routine${g ? ' · ' + g.title : ''}`, routineId: r.id, goalId: r.goalId || null, score: r.id === dstate().routines?.soir ? 30 : 70, quran: !!qh });
  }
  // Objectifs de la Vision
  for (const g of state.goals) {
    if (g.done || !g.ritual?.on) continue;
    (g.ritual.slots || []).forEach((sl, i) => {
      if (!sl.types?.includes(type)) return;
      const src = `g:${g.id}:${i}`;
      const n = { w1: 1, w2: 2, w3: 3 }[sl.freq];
      if (n && weekCount(src, iso) >= n) return;
      const ns = nextStep(g);
      const cur = g.metric ? Math.round(g.metric.current ?? g.metric.start) : null;
      const qm = sl.label?.includes('{next}') && /sourate/i.test((g.metric?.unit || '') + g.title) ? ritualHints()?.memo : null;
      const title = qm ? qm.title : sl.label ? sl.label.replace('{next}', cur != null ? cur + 1 : '') : `🎯 ${g.title}`;
      const step = qm ? qm.step : sl.step || (ns ? ns.label : 'Choisir et noter la prochaine petite étape (10 min)');
      let why = g.metric ? `${cur} / ${g.metric.target} ${g.metric.unit || ''}`.trim()
        : ns ? (ns.task ? 'prochaine tâche de ton objectif' : 'prochaine étape de ton objectif') : 'aucune étape : le Coach Claude peut t\'aider à découper';
      // Priorité : échéance proche, objectif qui stagne, court terme
      let score = 40;
      const days = g.due ? Math.round((parseDay(g.due) - parseDay(iso)) / 864e5) : null;
      if (days != null) score += days <= 14 ? 35 : days <= 30 ? 25 : days <= 90 ? 12 : 4;
      const idle = Math.floor((Date.now() - lastProgress(g)) / 864e5);
      score += Math.min(30, Math.floor(idle / 2));
      if (g.horizon === 'short') score += 8;
      if (n) { const dow = (parseDay(iso).getDay() + 6) % 7; score += dow === 6 ? 45 : dow === 5 ? 20 : 0; } // fin de semaine : ne pas la rater
      if (idle >= 7) why += idle > 60 ? ' · pas avancé depuis longtemps' : ` · pas avancé depuis ${idle} j`;
      out.push({ src, kind: 'goal', quran: !!qm, title, step, minutes: sl.minutes || 30, moment: sl.moment || 'evening', time: sl.time, why, goalId: g.id, task: !sl.step && ns?.task || null, score, freqLabel: n ? FREQS[sl.freq] : null });
    });
  }
  // Douas : une révision due ce jour-là (doua apprise dans la section Douas)
  const dd = dueDuas().find(x => x.due <= iso && duaById(x.id));
  if (dd) out.push({ src: 'd:rev', kind: 'dua', title: `🤲 Réviser ${duaById(dd.id).title}`, step: 'La réciter de mémoire, puis noter', minutes: 5, moment: 'time', time: '22:25', why: 'pour garder ce que tu sais déjà', score: 35 });
  // Propositions personnelles
  for (const c of rs.custom) {
    if (!c.on || !c.types?.includes(type)) continue;
    const hasDay = c.weekday != null && c.weekday !== '';
    if (hasDay && Number(c.weekday) !== wd) continue;
    const src = 'c:' + c.id, n = { w1: 1, w2: 2, w3: 3 }[c.freq];
    if (n && weekCount(src, iso) >= n) continue;
    const dow = (wd + 6) % 7, endBoost = n ? (dow === 6 ? 45 : dow === 5 ? 20 : 0) : 0;
    out.push({ src, kind: 'custom', title: c.title, step: c.step || '', minutes: c.minutes || 30, moment: c.moment || 'evening', time: c.time, why: c.optional ? 'optionnel, si tu en as envie' : 'ta proposition', score: (hasDay ? 65 : 50) - (c.optional ? 20 : 0) + endBoost });
  }
  return out;
}

// Propositions pour une journée : priorité, maximum par type de journée, placement dans l'agenda
export function proposals(iso) {
  const rs = ritualSettings(), type = detectType(iso), log = logFor(iso);
  const all = candidates(iso, type).map(c => ({ ...c, quiet: quiet(c.src, type), answer: log.answers[c.src] }));
  const pool = all.filter(c => c.answer || !c.quiet || dayNum(iso) % 2 === 0)
    .sort((a, b) => (b.answer === 'yes') - (a.answer === 'yes') || (log.forced?.includes(b.src) ? 1 : 0) - (log.forced?.includes(a.src) ? 1 : 0) || b.score - a.score);
  const max = rs.max[type] ?? 3;
  const chosen = [], waiting = [], extra = [];
  for (const c of pool) {
    const keep = c.answer === 'yes' || log.forced?.includes(c.src);
    if (chosen.length >= max && !keep) { waiting.push(c); continue; }
    const id = log.taskIds?.[c.src], t = c.answer === 'yes' && id && state.tasks.find(x => x.id === id);
    const start = t?.plan ? toMin(t.plan.start) : placeAt(iso, c.minutes, c.moment, c.time, extra, type);
    if (start == null) { waiting.push({ ...c, noSlot: true }); continue; }
    c.time = P.toHM(start); extra.push({ s: start, e: start + c.minutes });
    chosen.push(c);
  }
  chosen.sort((a, b) => a.time.localeCompare(b.time));
  return { type, list: chosen, waiting };
}

// ---------- Réponses ----------
function stat(src, type, key, delta = 1) {
  const s = ((state.ritualStats ||= {})[src] ||= {})[type] ||= { yes: 0, no: 0 };
  s[key] = Math.max(0, s[key] + delta);
}
function removeIntent(iso, src) {
  const log = logFor(iso), id = log.taskIds?.[src], t = state.tasks.find(x => x.id === id);
  if (t?.auto) state.tasks = state.tasks.filter(x => x !== t); else if (t) t.plan = null;
}
export function accept(iso, p) {
  const log = logFor(iso), type = detectType(iso);
  if (log.answers[p.src] === 'yes') return;
  if (log.answers[p.src] === 'no') stat(p.src, type, 'no', -1);
  log.answers[p.src] = 'yes'; stat(p.src, type, 'yes');
  let t;
  if (p.task) { t = p.task; t.plan = { day: iso, start: p.time }; t.duration ||= p.minutes; }
  else {
    t = { id: uid(), title: p.title, notes: p.step ? 'Premier pas : ' + p.step : '', listId: state.lists[0]?.id || null, goalId: p.goalId || null, routineId: p.routineId || null, due: iso, dueTime: null, priority: 2, reminder: null, done: false, createdAt: Date.now(), notifId: null, order: null, subtasks: [], duration: p.minutes, deep: p.kind === 'goal' && p.minutes >= 30, plan: { day: iso, start: p.time }, auto: true, src: p.src };
    state.tasks.push(t);
  }
  log.taskIds = { ...(log.taskIds || {}), [p.src]: t.id };
  P.applyPlan(iso, [{ task: t, start: toMin(p.time) }]);
  vibrate();
}
export function unaccept(iso, p) {
  const log = logFor(iso);
  if (log.answers[p.src] !== 'yes') return;
  removeIntent(iso, p.src); stat(p.src, detectType(iso), 'yes', -1);
  delete log.answers[p.src];
}
export function decline(iso, p) {
  const log = logFor(iso), type = detectType(iso);
  if (log.answers[p.src] === 'yes') { removeIntent(iso, p.src); stat(p.src, type, 'yes', -1); }
  if (log.answers[p.src] !== 'no') stat(p.src, type, 'no');
  log.answers[p.src] = 'no';
}

// Routine du soir à faire maintenant (lecture…) : tâche du jour liée à la routine, puis focus
function eveningRoutine() {
  const type = detectType(todayIso());
  const ok = (r) => r.ritual?.on && r.ritual.types?.includes(type) && toMin(r.ritual.time || r.time || '00:00') >= 20 * 60;
  // La lecture du Coran passe avant les adhkar du soir
  return state.routines.find(r => ok(r) && r.id !== dstate().routines?.soir) || state.routines.find(ok);
}
export function readNowTask() {
  const r = eveningRoutine(); if (!r) return null;
  const iso = todayIso(), src = 'r:' + r.id;
  let t = state.tasks.find(x => x.auto && x.src === src && x.plan?.day === iso);
  const now = new Date(), hm = P.toHM(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5);
  if (!t) {
    t = { id: uid(), title: r.title, notes: '', listId: state.lists[0]?.id || null, goalId: r.goalId || null, routineId: r.id, due: iso, dueTime: null, priority: 2, reminder: null, done: false, createdAt: Date.now(), notifId: null, order: null, subtasks: [], duration: r.ritual?.minutes || 12, plan: { day: iso, start: hm }, auto: true, src };
    state.tasks.push(t);
  }
  save();
  return t;
}

// Une tâche liée à une routine coche la routine quand elle est faite (et inversement si on la rouvre)
export function syncLinkedRoutines() {
  let changed = false;
  for (const t of state.tasks) {
    if (!t.routineId || !t.plan) continue;
    const r = state.routines.find(x => x.id === t.routineId); if (!r) continue;
    const key = periodKey(r, parseDay(t.plan.day));
    if (t.done && !r.log[key]) { r.log[key] = true; t.routineMarked = true; changed = true; }
    else if (!t.done && t.routineMarked && r.log[key]) { delete r.log[key]; t.routineMarked = false; changed = true; }
  }
  return changed;
}

// ---------- Configuration initiale ----------
function findGoal(re) { return state.goals.find(g => !g.done && re.test(g.title)); }
function findRoutine(re) { return state.routines.find(r => re.test(r.title)); }
export function setupRitual(choices) {
  const rs = ritualSettings();
  if (choices.ai) {
    let g = findGoal(/ai engineer|ingénieur.*ia|ia engineer/i);
    if (!g) { g = { id: uid(), title: 'Devenir AI engineer', description: 'Avant la fin de mes études', horizon: 'long', parentId: null, due: '2028-10-06', reminder: null, review: 'monthly', steps: [], metric: null, done: false, createdAt: Date.now() }; state.goals.push(g); }
    g.ritual ||= { on: true, slots: [
      { types: ['eni', 'free'], minutes: 40, moment: 'evening', time: '19:30', freq: 'each', label: '🤖 Session AI engineer' },
      { types: ['weekend'], minutes: 60, moment: 'morning', freq: 'w1', label: '🎯 Créneau Vision : AI engineer' }] };
  }
  if (choices.quran) {
    let g = findGoal(/sourate|coran/i);
    if (!g) { g = { id: uid(), title: 'Mémoriser des sourates', description: 'Premier palier : 20, puis augmenter', horizon: 'mid', parentId: null, due: null, reminder: null, review: null, steps: [], metric: { unit: 'sourates', start: 11, target: 20, current: 11, history: [{ d: todayIso(), v: 11 }] }, done: false, createdAt: Date.now() }; state.goals.push(g); }
    g.ritual ||= { on: true, slots: [{ types: ['weekend'], minutes: 30, moment: 'morning', freq: 'w1', label: '🧠 Mémoriser la sourate n°{next}', step: 'Écouter la sourate 3 fois, puis répéter verset par verset' }] };
    let r = findRoutine(/coran/i);
    if (!r) { r = { id: uid(), title: '📖 Lire le Coran', freq: 'daily', days: [0, 1, 2, 3, 4, 5, 6], weekday: 1, monthDay: 1, time: null, reminder: false, goalId: g.id, log: {}, createdAt: Date.now() }; state.routines.push(r); }
    else if (!r.goalId) r.goalId = g.id;
    r.ritual ||= { on: true, types: ['work', 'eni', 'weekend', 'free'], minutes: 12, time: '22:05', step: 'Reprendre là où tu t\'es arrêté', alt: { every: 3, title: '📖 Réviser une sourate que tu connais', step: 'La réciter de mémoire, puis vérifier' } };
  }
  if (choices.gym && !rs.custom.some(c => /salle/i.test(c.title))) rs.custom.push({ id: uid(), on: true, title: '🏋️ Salle', types: ['eni'], weekday: null, minutes: 60, moment: 'time', time: '18:00', freq: 'each', step: 'Préparer ton sac ce soir', optional: true });
  if (choices.checklist) rs.checklist = choices.checklist;
  rs.setup = true; rs.v2 = true;
  save();
}

// ---------- Contrôles réutilisables ----------
export function typeChips(sel, attr) {
  return `<div class="type-chips">${Object.entries(TYPES).map(([k, v]) => `<button type="button" class="${sel.includes(k) ? 'on' : ''}" ${attr}="${k}">${v.emoji} ${v.short}</button>`).join('')}</div>`;
}
const DURS = [10, 15, 20, 30, 40, 45, 60, 90, 120];
const durLabel = (m) => m < 60 ? m + ' min' : `${Math.floor(m / 60)} h${m % 60 ? m % 60 : ''}`;
export const durOptions = (v) => DURS.map(m => `<option value="${m}" ${m === v ? 'selected' : ''}>${durLabel(m)}</option>`).join('');
export const momentOptions = (v) => Object.entries(MOMENTS).map(([k, m]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${m.label}</option>`).join('');
export const freqOptions = (v) => Object.entries(FREQS).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('');

// ---------- Écran ----------
let rerender = () => {}, focusFn = () => {}, goFn = () => {}, openGoalFn = () => {}, openRoutineFn = () => {}, editList = false, showWaiting = false, showManage = false;
export function initRitual(render, onFocus, go, openGoal, openRoutine) {
  rerender = render; focusFn = onFocus; goFn = go; openGoalFn = openGoal || (() => {}); openRoutineFn = openRoutine || (() => {});
  initCustomSheet();
}

export function renderRitual(main) {
  const rs = ritualSettings();
  if (!rs.setup) return renderSetup(main);
  const iso = targetDay(), log = logFor(iso), { type, list, waiting } = proposals(iso);
  const T = TYPES[type];
  const checked = new Set(log.checked);
  const nChecked = rs.checklist.filter(c => checked.has(c)).length;
  const answered = list.filter(p => p.answer).length;
  const h = new Date().getHours(), isEvening = h >= 18 || h < 5;
  const er = eveningRoutine(), readDone = er ? routineDone(er) : true;
  const max = rs.max[type] ?? 3;
  main.innerHTML = `
    <div class="rt-day">
      <div class="rt-emoji">${T.emoji}</div>
      <div><div class="rt-label">Demain · ${parseDay(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      <div class="rt-type">${T.label}</div><div class="hint" style="margin:2px 0 0">${T.hint}</div></div>
    </div>
    <div class="rt-types">${Object.entries(TYPES).map(([k, v]) => `<button class="chip sm ${k === type ? 'active' : ''}" data-rt-type="${k}">${v.emoji} ${v.short}</button>`).join('')}</div>

    <div class="section-title">1 · Ta préparation <span class="rt-count">${nChecked}/${rs.checklist.length}</span><button class="text-btn small" data-rt-edit style="margin-left:auto">${editList ? 'OK' : 'Modifier'}</button></div>
    <div class="card rt-check">
      ${editList ? `<textarea class="input" id="rtList" rows="3" placeholder="Un élément par ligne">${esc(rs.checklist.join('\n'))}</textarea><div class="hint">Un élément par ligne (habits, repas, sac, clés…)</div>`
        : rs.checklist.map(c => `<button class="rt-item ${checked.has(c) ? 'done' : ''}" data-rt-check="${esc(c)}"><span class="mini-check">${checked.has(c) ? icon.check : ''}</span>${esc(c)}</button>`).join('')}
    </div>

    <div class="section-title">2 · Pour demain, je te propose <span class="rt-count">${list.length}/${max}</span></div>
    ${list.map((p, i) => propCard(p, i)).join('') || '<div class="hint" style="margin:0 6px 8px">Rien à proposer pour ce type de journée. Repose-toi bien.</div>'}
    ${waiting.length ? `<button class="text-btn small" data-rt-waiting>${showWaiting ? '▾' : '▸'} Aussi possible (${waiting.length})</button>
      ${showWaiting ? waiting.map(p => `<div class="rt-wait"><div><b>${esc(p.title)}</b><small>${p.minutes} min · ${p.noSlot ? 'pas de créneau libre' : 'attend son tour'}</small></div>${p.noSlot ? '' : `<button class="text-btn small" data-rt-force="${esc(p.src)}">Ajouter</button>`}</div>`).join('') : ''}` : ''}
    <button class="btn ghost wide mt" data-rt-add>＋ Ajouter une proposition</button>
    ${type === 'weekend' && parseDay(iso).getDay() === 0 ? '<button class="btn ghost wide" data-rt-review>🗓️ Dimanche : pense à ton bilan de la semaine</button>' : ''}

    ${isEvening && er && !readDone ? `
    <div class="section-title">3 · Et maintenant ?</div>
    <div class="card rt-now"><div><b>${esc(er.title)} ce soir</b><div class="hint" style="margin:2px 0 0">${er.ritual?.minutes || 12} min, juste après ta préparation</div></div>
      <button class="btn primary" data-rt-read>▶ Maintenant</button></div>
    ${/coran/i.test(er.title) ? '<div class="center"><button class="text-btn small" data-go-coran-read>📖 Ouvrir à ma page</button></div>' : ''}` : ''}
    ${isEvening && er && readDone ? `<div class="hint center">${esc(er.title)} : fait ce soir ✓</div>` : ''}

    <div class="actions"><button class="btn primary" data-rt-done>${log.done ? '✓ Demain est prêt' : 'C\'est prêt pour demain 🌙'}</button></div>
    <div class="center"><button class="text-btn small" data-rt-manage>${showManage ? '▾ Masquer' : '⚙️ Mon rituel : ce qui l\'alimente'}</button></div>
    ${showManage ? manageHtml() : ''}`;
  if (editList) { const ta = $('rtList'); ta.oninput = () => { rs.checklist = ta.value.split('\n').map(x => x.trim()).filter(Boolean); save(); }; }
  main.querySelectorAll('[data-mg-max]').forEach(sel => { sel.onchange = () => { rs.max[sel.dataset.mgMax] = Number(sel.value); save(); rerender(); }; });
  return list.length ? `${answered}/${list.length} propositions vues` : 'Préparer demain';
}
function propCard(p, i) {
  return `<div class="rt-prop ${p.answer || ''}">
    <div class="rt-prop-head"><div class="rt-title">${esc(p.title)}</div><div class="rt-when">${p.time} · ${p.minutes} min</div></div>
    ${p.step ? `<div class="rt-step">👉 ${p.task ? '' : 'Premier pas : '}${esc(p.step)}</div>` : ''}
    <div class="meta">${p.kind === 'goal' ? '<span>🎯 objectif</span>' : p.kind === 'routine' ? '<span>🔁 routine</span>' : '<span>✎ perso</span>'}${p.why ? `<span>${esc(p.why)}</span>` : ''}${p.freqLabel ? `<span>${esc(p.freqLabel)}</span>` : ''}${p.quiet ? '<span>proposé moins souvent</span>' : ''}</div>
    <div class="rt-actions">
      <button class="btn ${p.answer === 'yes' ? 'primary' : 'ghost'}" data-rt-yes="${i}">${p.answer === 'yes' ? '✓ C\'est prévu' : 'Oui'}</button>
      <button class="btn ghost ${p.answer === 'no' ? 'on-no' : ''}" data-rt-no="${i}">${p.answer === 'no' ? 'Pas cette fois ✓' : 'Pas cette fois'}</button>
    </div>
    ${p.quran ? '<button class="text-btn small" data-go-coran>📖 Ouvrir la section Coran</button>' : ''}
  </div>`;
}
function manageHtml() {
  const rs = ritualSettings();
  const goals = state.goals.filter(g => !g.done);
  const types = (ts) => (ts || []).map(k => TYPES[k]?.emoji).join(' ');
  return `<div class="card manage">
    <div class="mg-title">🎯 Objectifs <small>touche pour régler</small></div>
    ${goals.map(g => { const on = g.ritual?.on && g.ritual.slots?.length; return `<button class="mg-row ${on ? '' : 'off'}" data-mg-goal="${g.id}"><span>${esc(g.title)}</span><small>${on ? g.ritual.slots.map(s => `${types(s.types)} ${durLabel(s.minutes)}`).join(' · ') : 'pas dans le rituel'}</small></button>`; }).join('') || '<div class="hint">Aucun objectif.</div>'}
    <div class="mg-title">🔁 Routines</div>
    ${state.routines.map(r => `<button class="mg-row ${r.ritual?.on ? '' : 'off'}" data-mg-routine="${r.id}"><span>${esc(r.title)}</span><small>${r.ritual?.on ? `${types(r.ritual.types)} ${durLabel(r.ritual.minutes || 15)} · ${r.ritual.time || ''}` : 'pas dans le rituel'}</small></button>`).join('') || '<div class="hint">Aucune routine.</div>'}
    <div class="mg-title">✎ Propositions perso</div>
    ${rs.custom.map(c => `<button class="mg-row ${c.on ? '' : 'off'}" data-mg-custom="${c.id}"><span>${esc(c.title)}</span><small>${types(c.types)} ${durLabel(c.minutes)}${c.weekday != null && c.weekday !== '' ? ' · ' + ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][c.weekday] : ''}</small></button>`).join('') || '<div class="hint">Aucune.</div>'}
    <div class="mg-title">Maximum de propositions par jour</div>
    <div class="mg-max">${Object.entries(TYPES).map(([k, v]) => `<label>${v.emoji} ${v.short}<select class="input" data-mg-max="${k}">${[0, 1, 2, 3, 4, 5].map(n => `<option ${n === (rs.max[k] ?? 3) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`).join('')}</div>
  </div>`;
}

function renderSetup(main) {
  const has = (re, list) => list.some(x => re.test(x.title));
  main.innerHTML = `
    <div class="card">
      <div class="card-title">🌙 Ton rituel du soir</div>
      <div class="hint">Chaque soir à 22 h, l'appli t'aide à préparer demain en 2 minutes : ta checklist habituelle, puis quelques propositions tirées de tes objectifs, adaptées à ta journée (ENI, entreprise ou week-end) et à ton agenda. Tu choisis : Oui ou Pas cette fois.</div>
    </div>
    <div class="section-title">Ce que je mets en place</div>
    <div class="card">
      <label class="rt-opt"><input type="checkbox" id="suAi" checked><div><b>🎯 Devenir AI engineer</b><small>Objectif long terme (octobre 2028) : une session les jours ENI, un créneau le week-end${has(/ai engineer/i, state.goals) ? ' · déjà présent, je l\'utilise' : ''}</small></div></label>
      <label class="rt-opt"><input type="checkbox" id="suQuran" checked><div><b>📖 Coran : sourates 11 → 20 et lecture du soir</b><small>Objectif chiffré + routine « Lire le Coran » 10 à 15 min chaque soir${has(/coran|sourate/i, state.goals) ? ' · objectif déjà présent, je l\'utilise' : ''}</small></div></label>
      <label class="rt-opt"><input type="checkbox" id="suGym" checked><div><b>🏋️ La salle les jours ENI</b><small>Proposée seulement ces jours-là, sans insister</small></div></label>
      <div class="hint">Tes autres objectifs se règlent dans leur fiche, section « Dans mon rituel du soir ».</div>
    </div>
    <div class="section-title">Ta préparation habituelle</div>
    <div class="card"><textarea class="input" id="suList" rows="3">Habits\nRepas\nSac</textarea><div class="hint">Un élément par ligne. Tu pourras la modifier à tout moment.</div></div>
    <div class="actions"><button class="btn primary" data-rt-setup>Créer mon rituel</button></div>`;
  return 'Préparer demain';
}

export function onRitualClick(e) {
  const iso = targetDay(), rs = ritualSettings();
  if (e.target.closest('[data-rt-setup]')) {
    setupRitual({ ai: $('suAi').checked, quran: $('suQuran').checked, gym: $('suGym').checked, checklist: $('suList').value.split('\n').map(x => x.trim()).filter(Boolean) });
    toast('Rituel créé ✓ Rendez-vous ce soir'); rerender(); return true;
  }
  const ty = e.target.closest('[data-rt-type]'); if (ty) { logFor(iso).type = ty.dataset.rtType; save(); rerender(); return true; }
  if (e.target.closest('[data-rt-edit]')) { editList = !editList; rerender(); return true; }
  const c = e.target.closest('[data-rt-check]');
  if (c) { const log = logFor(iso), v = c.dataset.rtCheck; log.checked = log.checked.includes(v) ? log.checked.filter(x => x !== v) : [...log.checked, v]; save(); vibrate(8); rerender(); return true; }
  const y = e.target.closest('[data-rt-yes]'), n = e.target.closest('[data-rt-no]');
  if (y || n) {
    const { list } = proposals(iso); const p = list[+(y || n).dataset[y ? 'rtYes' : 'rtNo']]; if (!p) return true;
    if (y) { if (p.answer === 'yes') unaccept(iso, p); else accept(iso, p); }
    else if (p.answer === 'no') { stat(p.src, detectType(iso), 'no', -1); delete logFor(iso).answers[p.src]; }
    else decline(iso, p);
    save(); rerender(); return true;
  }
  if (e.target.closest('[data-rt-waiting]')) { showWaiting = !showWaiting; rerender(); return true; }
  const f = e.target.closest('[data-rt-force]'); if (f) { const log = logFor(iso); log.forced = [...(log.forced || []), f.dataset.rtForce]; save(); rerender(); return true; }
  if (e.target.closest('[data-rt-add]')) { openCustom(); return true; }
  if (e.target.closest('[data-rt-manage]')) { showManage = !showManage; rerender(); return true; }
  if (e.target.closest('[data-mg-max]')) return true;
  const mg = e.target.closest('[data-mg-goal]'); if (mg) { const g = state.goals.find(x => x.id === mg.dataset.mgGoal); if (g) openGoalFn(g); return true; }
  const mr = e.target.closest('[data-mg-routine]'); if (mr) { const r = state.routines.find(x => x.id === mr.dataset.mgRoutine); if (r) openRoutineFn(r); return true; }
  const mc = e.target.closest('[data-mg-custom]'); if (mc) { openCustom(rs.custom.find(x => x.id === mc.dataset.mgCustom)); return true; }
  if (e.target.closest('[data-rt-read]')) { const t = readNowTask(); if (t) focusFn(t, t.duration || 12); return true; }
  if (e.target.closest('[data-rt-review]')) { goFn('review'); return true; }
  if (e.target.closest('[data-rt-done]')) {
    const log = logFor(iso); log.done = true; save(); vibrate(30);
    const yes = Object.values(log.answers).filter(a => a === 'yes').length;
    toast(yes ? `Demain est prêt : ${yes} chose${yes > 1 ? 's' : ''} prévue${yes > 1 ? 's' : ''}. Bonne nuit 🌙` : 'Demain est prêt. Bonne nuit 🌙');
    rerender(); return true;
  }
  return false;
}

// ---------- Feuille « proposition perso » ----------
let editingCustom = null, cTypes = [];
function initCustomSheet() {
  $('cuTypes').onclick = (e) => { const b = e.target.closest('[data-cu-type]'); if (!b) return; const k = b.dataset.cuType; cTypes = cTypes.includes(k) ? cTypes.filter(x => x !== k) : [...cTypes, k]; $('cuTypes').innerHTML = typeChips(cTypes, 'data-cu-type'); };
  $('cuMoment').onchange = () => { $('cuTimeField').hidden = $('cuMoment').value !== 'time'; };
  $('cuOn').onclick = () => $('cuOn').classList.toggle('on');
  $('cuSave').onclick = () => {
    const title = $('cuTitle').value.trim(); if (!title) return $('cuTitle').focus();
    if (!cTypes.length) return toast('Choisis au moins un type de journée');
    const data = { title, types: cTypes, weekday: $('cuDay').value === '' ? null : Number($('cuDay').value), minutes: Number($('cuDur').value), moment: $('cuMoment').value, time: $('cuTime').value || '20:00', freq: $('cuFreq').value, step: $('cuStep').value.trim(), on: $('cuOn').classList.contains('on') };
    const rs = ritualSettings();
    if (editingCustom) Object.assign(editingCustom, data); else rs.custom.push({ id: uid(), ...data });
    save(); closeSheets(); rerender(); toast(editingCustom ? 'Proposition modifiée ✓' : 'Proposition ajoutée ✓');
  };
  $('cuDelete').onclick = () => { if (!editingCustom) return; const rs = ritualSettings(); rs.custom = rs.custom.filter(x => x !== editingCustom); save(); closeSheets(); rerender(); toast('Proposition supprimée'); };
}
function openCustom(c) {
  editingCustom = c || null; cTypes = [...(c?.types || ['weekend'])];
  $('cuSheetTitle').textContent = c ? 'Proposition perso' : 'Nouvelle proposition';
  $('cuTitle').value = c?.title || '';
  $('cuStep').value = c?.step || '';
  $('cuTypes').innerHTML = typeChips(cTypes, 'data-cu-type');
  $('cuDay').value = c?.weekday ?? '';
  $('cuDur').innerHTML = durOptions(c?.minutes || 30);
  $('cuMoment').innerHTML = momentOptions(c?.moment || 'evening'); $('cuTime').value = c?.time || '20:00';
  $('cuTimeField').hidden = $('cuMoment').value !== 'time';
  $('cuFreq').innerHTML = freqOptions(c?.freq || 'each');
  $('cuOn').classList.toggle('on', c ? c.on !== false : true);
  $('cuDelete').hidden = !c;
  openSheet('customSheet');
  if (!c) setTimeout(() => $('cuTitle').focus(), 250);
}
