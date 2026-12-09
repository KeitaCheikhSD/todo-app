// Rituel « Préparer demain » : checklist du soir, type de journée, propositions adaptées, apprentissage
import { state, save, uid, todayIso, isoDay, addDays, parseDay, routineDone, periodKey, HORIZONS, goalProgress } from './store.js';
import { $, esc, icon, toast, vibrate } from './ui.js';
import { getUpcoming } from './calendar.js';
import * as P from './planner.js';

export const TYPES = {
  eni: { label: 'Jour ENI', emoji: '🎓', hint: 'Plus d\'énergie : une vraie session sur tes objectifs' },
  work: { label: 'Jour en entreprise', emoji: '🏢', hint: 'Journée pleine : juste une petite chose le soir' },
  weekend: { label: 'Week-end', emoji: '🌿', hint: 'Le bon moment pour ton créneau Vision' },
  free: { label: 'Journée libre', emoji: '☀️', hint: 'Du temps pour avancer' },
};

const DEFAULT_TEMPLATES = [
  { id: 'quran', on: true, title: '📖 Lire le Coran', minutes: 12, types: ['work', 'eni', 'weekend', 'free'], time: '22:05', moment: 'juste après ta préparation', ref: 'quranGoal', routineRef: 'quranRoutine', step: 'Reprendre là où tu t\'es arrêté', altEvery: 3, altTitle: '📖 Réviser une sourate que tu connais', altStep: 'La réciter de mémoire, puis vérifier' },
  { id: 'ai', on: true, title: '🤖 Session AI engineer', minutes: 40, types: ['eni', 'free'], time: '19:30', moment: 'en soirée', ref: 'aiGoal' },
  { id: 'gym', on: true, title: '🏋️ Salle', minutes: 60, types: ['eni'], time: '18:00', moment: 'après les cours', optional: true, step: 'Préparer ton sac ce soir' },
  { id: 'vision', on: true, title: '🎯 Créneau Vision : AI engineer', minutes: 60, types: ['weekend'], time: 'morning', moment: 'le matin', ref: 'aiGoal', oncePerWeekend: true },
  { id: 'memo', on: true, title: '🧠 Mémoriser une nouvelle sourate', minutes: 30, types: ['weekend'], time: 'after-vision', moment: 'dans la foulée', ref: 'quranGoal', oncePerWeekend: true, step: 'Écouter la sourate 3 fois, puis répéter verset par verset' },
];

export const ritualSettings = () => (state.settings.ritual ||= { on: true, time: '22:00', checklist: ['Habits', 'Repas', 'Sac'], defaultWeekday: 'work', setup: false, refs: {}, templates: DEFAULT_TEMPLATES.map(t => ({ ...t })) });
const logFor = (iso) => ((state.ritualLog ||= {})[iso] ||= { checked: [], answers: {}, done: false });
export const tomorrowIso = () => isoDay(addDays(new Date(), 1));
// Après minuit, « demain » reste le jour qui commence (on prépare la journée qui vient)
export const targetDay = () => new Date().getHours() < 5 ? todayIso() : tomorrowIso();
export const ritualDoneFor = (iso) => !!state.ritualLog?.[iso]?.done;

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

// ---------- Propositions ----------
const refGoal = (k) => { const id = ritualSettings().refs[k]; return id && state.goals.find(g => g.id === id && !g.done); };
const refRoutine = (k) => { const id = ritualSettings().refs[k]; return id && state.routines.find(r => r.id === id); };
const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const dayNum = (iso) => Math.floor(parseDay(iso).getTime() / 864e5);

function quiet(tpl, type) {
  const st = state.ritualStats?.[tpl.id]?.[type];
  return st && st.no >= 3 && st.no > 2 * st.yes;
}
// Prochaine étape concrète d'un objectif (tâches liées, puis étapes, objectifs enfants compris)
function nextStep(goal) {
  const family = [goal, ...state.goals.filter(c => c.parentId === goal.id && !c.done)];
  const ids = new Set(family.map(g => g.id));
  const task = state.tasks.filter(t => !t.done && ids.has(t.goalId) && !P.isPlanned(t))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || b.priority - a.priority)[0];
  if (task) return { task, label: task.title };
  for (const g of family) { const s = g.steps.find(x => !x.done); if (s) return { label: s.title, goal: g }; }
  return null;
}
function slotFor(iso, minutes, fromHM, toHM) {
  const evs = getUpcoming();
  const slots = P.freeSlots(iso, P.busyIntervals(iso, evs));
  const a = toMin(fromHM), b = toMin(toHM);
  const s = slots.map(x => ({ s: Math.max(x.s, a), e: Math.min(x.e, b) })).find(x => x.e - x.s >= minutes);
  return s ? P.toHM(Math.ceil(s.s / 5) * 5) : null;
}
function freeAt(iso, hm, minutes) {
  const s = toMin(hm), e = s + minutes;
  return !P.busyIntervals(iso, getUpcoming()).some(b => b.kind === 'event' && b.s < e && b.e > s);
}

export function proposals(iso) {
  const rs = ritualSettings(), type = detectType(iso), log = logFor(iso);
  const out = [];
  const wd = parseDay(iso).getDay();
  const otherWeekendDay = wd === 6 ? isoDay(addDays(parseDay(iso), 1)) : wd === 0 ? isoDay(addDays(parseDay(iso), -1)) : null;
  let visionEnd = null;
  for (const tpl of rs.templates) {
    if (!tpl.on || !tpl.types.includes(type)) continue;
    if (tpl.oncePerWeekend && otherWeekendDay && state.ritualLog?.[otherWeekendDay]?.answers?.[tpl.id] === 'yes') continue;
    const isQuiet = quiet(tpl, type);
    if (isQuiet && dayNum(iso) % 2 === 1 && !log.answers[tpl.id]) continue;
    let title = tpl.title, step = tpl.step || '', why = '', time = tpl.time, task = null, goalId = null, routineId = null;
    const goal = tpl.ref ? refGoal(tpl.ref) : null;
    if (tpl.ref && !goal && tpl.id !== 'gym') continue;
    if (goal) goalId = goal.id;
    if (tpl.routineRef) routineId = refRoutine(tpl.routineRef)?.id || null;
    if (tpl.id === 'quran' && tpl.altEvery && dayNum(iso) % tpl.altEvery === 0) { title = tpl.altTitle; step = tpl.altStep; why = 'pour garder ce que tu sais déjà'; }
    if (tpl.id === 'quran' && !why) { const r = routineId && state.routines.find(x => x.id === routineId); why = r ? 'ta routine du soir' : 'objectif Coran'; }
    if (tpl.id === 'ai' || tpl.id === 'vision') {
      const ns = goal && nextStep(goal);
      if (ns) { step = ns.label; task = ns.task || null; why = task ? 'prochaine tâche de ton objectif' : 'prochaine étape de ton objectif'; }
      else { step = 'Choisir et noter la prochaine petite étape (10 min)'; why = 'aucune étape définie : le Coach Claude peut t\'aider à découper'; }
    }
    if (tpl.id === 'memo' && goal?.metric) { const n = Math.round((goal.metric.current ?? goal.metric.start) + 1); title = `🧠 Mémoriser la sourate n°${n}`; why = `${fmt(goal.metric.current ?? goal.metric.start)} / ${fmt(goal.metric.target)} sourates`; }
    if (tpl.id === 'gym') why = 'optionnel, si tu en as envie';
    // Heure : créneau libre du matin le week-end, sinon heure habituelle (décalée si conflit)
    if (time === 'morning') {
      time = slotFor(iso, tpl.minutes, '09:00', '12:30');
      if (!time && wd === 6) { out.push({ tpl, skipped: true, note: 'Samedi matin est pris : je te proposerai ton créneau Vision dimanche.' }); continue; }
      if (!time) time = slotFor(iso, tpl.minutes, '14:00', '19:00');
      if (!time) continue;
      visionEnd = toMin(time) + tpl.minutes;
    } else if (time === 'after-vision') {
      time = visionEnd ? slotFor(iso, tpl.minutes, P.toHM(visionEnd + 15), '19:00') : slotFor(iso, tpl.minutes, '10:00', '19:00');
      if (!time) continue;
    } else if (!freeAt(iso, time, tpl.minutes)) {
      time = slotFor(iso, tpl.minutes, time, '23:00') || time;
    }
    out.push({ tpl, title, step, why, time, minutes: tpl.minutes, task, goalId, routineId, quiet: isQuiet, answer: log.answers[tpl.id] });
  }
  return { type, list: out };
}
const fmt = (v) => Number.isInteger(v) ? String(v) : v.toFixed(1);

// ---------- Réponses ----------
function stat(tplId, type, key, delta = 1) {
  const s = ((state.ritualStats ||= {})[tplId] ||= {})[type] ||= { yes: 0, no: 0 };
  s[key] = Math.max(0, s[key] + delta);
}
function removeIntent(iso, p) {
  const log = logFor(iso), id = log.taskIds?.[p.tpl.id], t = state.tasks.find(x => x.id === id);
  if (t?.auto) state.tasks = state.tasks.filter(x => x !== t); else if (t) t.plan = null;
}
export function unaccept(iso, p) {
  const log = logFor(iso);
  if (log.answers[p.tpl.id] !== 'yes') return;
  removeIntent(iso, p); stat(p.tpl.id, detectType(iso), 'yes', -1);
  delete log.answers[p.tpl.id]; save();
}
function intentTask(iso, tplId) { return state.tasks.find(t => t.auto && t.tplId === tplId && t.plan?.day === iso); }

export function accept(iso, p) {
  const log = logFor(iso), type = detectType(iso);
  if (log.answers[p.tpl.id] === 'yes') return;
  if (log.answers[p.tpl.id] === 'no') stat(p.tpl.id, type, 'no', -1); // annule le « non » compté
  log.answers[p.tpl.id] = 'yes'; stat(p.tpl.id, type, 'yes');
  let t;
  if (p.task) { t = p.task; t.plan = { day: iso, start: p.time }; t.duration ||= p.minutes; }
  else {
    t = { id: uid(), title: p.title, notes: p.step ? 'Premier pas : ' + p.step : '', listId: state.lists[0]?.id || null, goalId: p.goalId, routineId: p.routineId, due: iso, dueTime: null, priority: 2, reminder: null, done: false, createdAt: Date.now(), notifId: null, order: null, subtasks: [], duration: p.minutes, deep: p.tpl.id === 'ai' || p.tpl.id === 'vision', plan: { day: iso, start: p.time }, auto: true, tplId: p.tpl.id };
    state.tasks.push(t);
  }
  log.taskIds = { ...(log.taskIds || {}), [p.tpl.id]: t.id };
  P.applyPlan(iso, [{ task: t, start: toMin(p.time) }]);
  vibrate();
}
export function decline(iso, p) {
  const log = logFor(iso), type = detectType(iso);
  if (log.answers[p.tpl.id] === 'yes') { removeIntent(iso, p); stat(p.tpl.id, type, 'yes', -1); }
  if (log.answers[p.tpl.id] !== 'no') stat(p.tpl.id, type, 'no');
  log.answers[p.tpl.id] = 'no';
  save();
}

// Lecture de ce soir : tâche du jour liée à la routine Coran, puis focus
export function readNowTask() {
  const rs = ritualSettings(), tpl = rs.templates.find(t => t.id === 'quran');
  const iso = todayIso();
  let t = intentTask(iso, 'quran');
  const now = new Date(), hm = P.toHM(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5);
  if (!t) {
    t = { id: uid(), title: tpl?.title || '📖 Lire le Coran', notes: '', listId: state.lists[0]?.id || null, goalId: refGoal('quranGoal')?.id || null, routineId: refRoutine('quranRoutine')?.id || null, due: iso, dueTime: null, priority: 2, reminder: null, done: false, createdAt: Date.now(), notifId: null, order: null, subtasks: [], duration: tpl?.minutes || 12, plan: { day: iso, start: hm }, auto: true, tplId: 'quran' };
    state.tasks.push(t);
  }
  save();
  return t;
}
export function quranDoneToday() {
  const r = refRoutine('quranRoutine');
  if (r) return routineDone(r);
  const t = intentTask(todayIso(), 'quran'); return !!t?.done;
}

// Une tâche « intention » liée à une routine coche la routine quand elle est faite (et inversement si on la rouvre)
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

// ---------- Configuration initiale (tes objectifs) ----------
function findGoal(re) { return state.goals.find(g => !g.done && re.test(g.title)); }
function findRoutine(re) { return state.routines.find(r => re.test(r.title)); }
export function setupRitual(choices) {
  const rs = ritualSettings();
  if (choices.ai) {
    let g = findGoal(/ai engineer|ingénieur.*ia|ia engineer/i);
    if (!g) { g = { id: uid(), title: 'Devenir AI engineer', description: 'Avant la fin de mes études', horizon: 'long', parentId: null, due: '2028-10-06', reminder: null, review: 'monthly', steps: [], metric: null, done: false, createdAt: Date.now() }; state.goals.push(g); }
    rs.refs.aiGoal = g.id;
  }
  if (choices.quran) {
    let g = findGoal(/sourate|coran/i);
    if (!g) { g = { id: uid(), title: 'Mémoriser des sourates', description: 'Premier palier : 20, puis augmenter', horizon: 'mid', parentId: null, due: null, reminder: null, review: null, steps: [], metric: { unit: 'sourates', start: 11, target: 20, current: 11, history: [{ d: todayIso(), v: 11 }] }, done: false, createdAt: Date.now() }; state.goals.push(g); }
    rs.refs.quranGoal = g.id;
    let r = findRoutine(/coran/i);
    if (!r) { r = { id: uid(), title: '📖 Lire le Coran', freq: 'daily', days: [0, 1, 2, 3, 4, 5, 6], weekday: 1, monthDay: 1, time: null, reminder: false, goalId: g.id, log: {}, createdAt: Date.now() }; state.routines.push(r); }
    else if (!r.goalId) r.goalId = g.id;
    rs.refs.quranRoutine = r.id;
  }
  rs.templates.find(t => t.id === 'gym').on = !!choices.gym;
  if (choices.checklist) rs.checklist = choices.checklist;
  rs.setup = true;
  save();
}

// ---------- Écran ----------
let rerender = () => {}, focusFn = () => {}, goFn = () => {}, editList = false;
export function initRitual(render, onFocus, go) { rerender = render; focusFn = onFocus; goFn = go; }

export function renderRitual(main) {
  const rs = ritualSettings();
  if (!rs.setup) return renderSetup(main);
  const iso = targetDay(), log = logFor(iso), { type, list } = proposals(iso);
  const T = TYPES[type];
  const checked = new Set(log.checked);
  const nChecked = rs.checklist.filter(c => checked.has(c)).length;
  const answered = list.filter(p => !p.skipped && p.answer).length, total = list.filter(p => !p.skipped).length;
  const isEvening = new Date().getHours() >= 18 || new Date().getHours() < 5;
  const readDone = quranDoneToday();
  main.innerHTML = `
    <div class="rt-day">
      <div class="rt-emoji">${T.emoji}</div>
      <div><div class="rt-label">Demain · ${parseDay(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      <div class="rt-type">${T.label}</div><div class="hint" style="margin:2px 0 0">${T.hint}</div></div>
    </div>
    <div class="rt-types">${Object.entries(TYPES).map(([k, v]) => `<button class="chip sm ${k === type ? 'active' : ''}" data-rt-type="${k}">${v.emoji} ${v.label.replace('Jour en ', '').replace('Jour ', '').replace('Journée ', '')}</button>`).join('')}</div>

    <div class="section-title">1 · Ta préparation <span class="rt-count">${nChecked}/${rs.checklist.length}</span><button class="text-btn small" data-rt-edit style="margin-left:auto">${editList ? 'OK' : 'Modifier'}</button></div>
    <div class="card rt-check">
      ${editList ? `<textarea class="input" id="rtList" rows="3" placeholder="Un élément par ligne">${esc(rs.checklist.join('\n'))}</textarea><div class="hint">Un élément par ligne (habits, repas, sac, clés…)</div>`
        : rs.checklist.map(c => `<button class="rt-item ${checked.has(c) ? 'done' : ''}" data-rt-check="${esc(c)}"><span class="mini-check">${checked.has(c) ? icon.check : ''}</span>${esc(c)}</button>`).join('')}
    </div>

    <div class="section-title">2 · Pour demain, je te propose</div>
    ${list.map((p, i) => p.skipped ? `<div class="hint" style="margin:0 6px 8px">${esc(p.note)}</div>` : `
      <div class="rt-prop ${p.answer || ''}" data-rt-i="${i}">
        <div class="rt-prop-head"><div class="rt-title">${esc(p.title)}</div><div class="rt-when">${p.time} · ${p.minutes} min</div></div>
        ${p.step ? `<div class="rt-step">👉 ${p.task ? '' : 'Premier pas : '}${esc(p.step)}</div>` : ''}
        <div class="meta"><span>${esc(p.tpl.moment)}</span>${p.why ? `<span>${esc(p.why)}</span>` : ''}${p.quiet ? '<span>proposé moins souvent</span>' : ''}</div>
        <div class="rt-actions">
          <button class="btn ${p.answer === 'yes' ? 'primary' : 'ghost'}" data-rt-yes="${i}">${p.answer === 'yes' ? '✓ C\'est prévu' : 'Oui'}</button>
          <button class="btn ghost ${p.answer === 'no' ? 'on-no' : ''}" data-rt-no="${i}">${p.answer === 'no' ? 'Pas cette fois ✓' : 'Pas cette fois'}</button>
        </div>
      </div>`).join('') || '<div class="hint" style="margin:0 6px">Rien à proposer pour ce type de journée. Repose-toi bien.</div>'}
    ${type === 'weekend' && parseDay(iso).getDay() === 0 ? '<button class="btn ghost wide" data-rt-review>🗓️ Dimanche : pense à ton bilan de la semaine</button>' : ''}

    ${isEvening && !readDone && rs.refs.quranRoutine ? `
    <div class="section-title">3 · Et maintenant ?</div>
    <div class="card rt-now"><div><b>📖 Lire le Coran ce soir</b><div class="hint" style="margin:2px 0 0">10 à 15 min, juste après ta préparation</div></div>
      <button class="btn primary" data-rt-read>▶ Lire maintenant</button></div>` : ''}
    ${isEvening && readDone ? '<div class="hint center">📖 Lecture de ce soir faite ✓</div>' : ''}

    <div class="actions"><button class="btn primary" data-rt-done>${log.done ? '✓ Demain est prêt' : 'C\'est prêt pour demain 🌙'}</button></div>`;
  if (editList) { const ta = $('rtList'); ta.oninput = () => { rs.checklist = ta.value.split('\n').map(x => x.trim()).filter(Boolean); save(); }; }
  return total ? `${answered}/${total} propositions vues` : 'Préparer demain';
}

function renderSetup(main) {
  const has = (re, list) => list.some(x => re.test(x.title));
  main.innerHTML = `
    <div class="card">
      <div class="card-title">🌙 Ton rituel du soir</div>
      <div class="hint">Chaque soir à 22 h, l'appli t'aide à préparer demain en 2 minutes : ta checklist habituelle, puis une ou deux propositions adaptées à ta journée (ENI, entreprise ou week-end). Tu choisis : Oui ou Pas cette fois.</div>
    </div>
    <div class="section-title">Ce que je mets en place</div>
    <div class="card">
      <label class="rt-opt"><input type="checkbox" id="suAi" checked><div><b>🎯 Devenir AI engineer</b><small>Objectif long terme, avant la fin de tes études (octobre 2028)${has(/ai engineer/i, state.goals) ? ' · déjà présent, je l\'utilise' : ''}</small></div></label>
      <label class="rt-opt"><input type="checkbox" id="suQuran" checked><div><b>📖 Coran : sourates 11 → 20 et lecture du soir</b><small>Objectif chiffré + routine « Lire le Coran » 10 à 15 min chaque soir${has(/coran|sourate/i, state.goals) ? ' · objectif déjà présent, je l\'utilise' : ''}</small></div></label>
      <label class="rt-opt"><input type="checkbox" id="suGym" checked><div><b>🏋️ La salle les jours ENI</b><small>Proposée seulement ces jours-là, sans insister</small></div></label>
    </div>
    <div class="section-title">Ta préparation habituelle</div>
    <div class="card"><textarea class="input" id="suList" rows="3">Habits\nRepas\nSac</textarea><div class="hint">Un élément par ligne. Tu pourras la modifier à tout moment.</div></div>
    <div class="actions"><button class="btn primary" data-rt-setup>Créer mon rituel</button></div>`;
  return 'Préparer demain';
}

export function onRitualClick(e) {
  const iso = targetDay();
  if (e.target.closest('[data-rt-setup]')) {
    setupRitual({ ai: $('suAi').checked, quran: $('suQuran').checked, gym: $('suGym').checked, checklist: $('suList').value.split('\n').map(x => x.trim()).filter(Boolean) });
    toast('Rituel créé ✓ Rendez-vous ce soir à 22 h'); rerender(); return true;
  }
  const ty = e.target.closest('[data-rt-type]'); if (ty) { logFor(iso).type = ty.dataset.rtType; save(); rerender(); return true; }
  if (e.target.closest('[data-rt-edit]')) { editList = !editList; rerender(); return true; }
  const c = e.target.closest('[data-rt-check]');
  if (c) { const log = logFor(iso), v = c.dataset.rtCheck; log.checked = log.checked.includes(v) ? log.checked.filter(x => x !== v) : [...log.checked, v]; save(); vibrate(8); rerender(); return true; }
  const y = e.target.closest('[data-rt-yes]'), n = e.target.closest('[data-rt-no]');
  if (y || n) {
    const { list } = proposals(iso); const p = list[+(y || n).dataset[y ? 'rtYes' : 'rtNo']]; if (!p) return true;
    if (y) { if (p.answer === 'yes') unaccept(iso, p); else accept(iso, p); }
    else if (p.answer === 'no') { stat(p.tpl.id, detectType(iso), 'no', -1); delete logFor(iso).answers[p.tpl.id]; }
    else decline(iso, p);
    save(); rerender(); return true;
  }
  if (e.target.closest('[data-rt-read]')) { const t = readNowTask(); focusFn(t, t.duration || 12); return true; }
  if (e.target.closest('[data-rt-review]')) { goFn('review'); return true; }
  if (e.target.closest('[data-rt-done]')) {
    const log = logFor(iso); log.done = true; save(); vibrate(30);
    const yes = Object.values(log.answers).filter(a => a === 'yes').length;
    toast(yes ? `Demain est prêt : ${yes} chose${yes > 1 ? 's' : ''} prévue${yes > 1 ? 's' : ''}. Bonne nuit 🌙` : 'Demain est prêt. Bonne nuit 🌙');
    rerender(); return true;
  }
  return false;
}
