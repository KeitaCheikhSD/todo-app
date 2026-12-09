// Routines : tâches récurrentes cochées chaque jour / semaine / mois
import { state, save, uid, periodKey, routineIsCurrent, routineDone, routineStreak } from './store.js';
import { $, esc, icon, toast, openSheet, closeSheets, segment, switchCtl, vibrate } from './ui.js';
import { HORIZONS } from './store.js';
import { toTrash, restore } from './trash.js';
import { typeChips, durOptions } from './ritual.js';

const DAY_NAMES = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const DAY_FULL = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function freqLabel(r) {
  if (r.freq === 'weekly') return `Chaque ${DAY_FULL[r.weekday ?? 1]}`;
  if (r.freq === 'monthly') return (r.monthDay || 1) === 1 ? 'Le 1er du mois' : `Le ${r.monthDay} du mois`;
  if (r.days.length === 7) return 'Tous les jours';
  if (r.days.length === 5 && [1, 2, 3, 4, 5].every(d => r.days.includes(d))) return 'En semaine';
  if (r.days.length === 2 && r.days.includes(0) && r.days.includes(6)) return 'Le week-end';
  return WEEK_ORDER.filter(d => r.days.includes(d)).map(d => DAY_FULL[d].slice(0, 3)).join(', ');
}

const sorted = () => [...state.routines].sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.createdAt - b.createdAt);
export const todaysRoutines = () => sorted().filter(r => routineIsCurrent(r));

export function toggleRoutine(r, period = periodKey(r)) {
  if (r.log[period]) delete r.log[period]; else r.log[period] = true;
  // garde l'historique raisonnable
  const keys = Object.keys(r.log).sort();
  if (keys.length > 400) keys.slice(0, keys.length - 400).forEach(k => delete r.log[k]);
  save(); vibrate();
}

function routineRow(r, withMeta = true) {
  const done = routineDone(r);
  const streak = routineStreak(r);
  return `
    <div class="routine ${done ? 'done' : ''}" data-routine="${r.id}">
      <button class="check" data-r-check aria-label="Fait">${icon.check}</button>
      <div class="task-body" data-r-edit>
        <div class="task-title">${esc(r.title)}</div>
        ${withMeta ? `<div class="meta"><span>${esc(freqLabel(r))}</span>${r.time ? `<span>${r.reminder ? icon.bell : ''}${r.time}</span>` : ''}${streak > 1 ? `<span class="streak">🔥 ${streak}</span>` : ''}</div>` : ''}
      </div>
    </div>`;
}

export function renderRoutines(main) {
  const all = sorted();
  const today = all.filter(r => routineIsCurrent(r));
  const other = all.filter(r => !routineIsCurrent(r));
  const doneN = today.filter(r => routineDone(r)).length;
  if (!all.length) {
    main.innerHTML = `<div class="empty"><div class="big">🔁</div>Aucune routine.<br>Ajoute tes habitudes : sport, lecture, ménage…<br>Elles se recochent automatiquement chaque jour, semaine ou mois.</div>`;
    return '';
  }
  const pct = today.length ? Math.round(doneN / today.length * 100) : 0;
  main.innerHTML = `
    ${today.length ? `<div class="progress-card"><div class="pc-row"><span>Aujourd'hui</span><b>${doneN}/${today.length}</b></div><div class="bar"><i style="width:${pct}%"></i></div></div>` : ''}
    ${today.filter(r => r.freq === 'daily').length ? `<div class="section-title">Quotidiennes</div>` + today.filter(r => r.freq === 'daily').map(r => routineRow(r)).join('') : ''}
    ${today.filter(r => r.freq === 'weekly').length ? `<div class="section-title">Cette semaine</div>` + today.filter(r => r.freq === 'weekly').map(r => routineRow(r)).join('') : ''}
    ${today.filter(r => r.freq === 'monthly').length ? `<div class="section-title">Ce mois-ci</div>` + today.filter(r => r.freq === 'monthly').map(r => routineRow(r)).join('') : ''}
    ${other.length ? `<div class="section-title">Pas aujourd'hui</div>` + other.map(r => routineRow(r)).join('') : ''}`;
  return today.length ? (doneN === today.length ? 'Tout est fait 🎉' : `${today.length - doneN} à faire`) : '';
}

// Checklist compacte dans le menu latéral
export function renderDrawerRoutines(el) {
  const list = todaysRoutines();
  el.innerHTML = list.length
    ? list.map(r => `
      <button class="d-routine ${routineDone(r) ? 'done' : ''}" data-routine="${r.id}" data-r-check>
        <span class="mini-check">${routineDone(r) ? icon.check : ''}</span><span class="dr-title">${esc(r.title)}</span>${r.time ? `<span class="dr-time">${r.time}</span>` : ''}
      </button>`).join('')
    : `<div class="d-empty">Aucune routine aujourd'hui</div>`;
}

let rerender = () => {};
export function onRoutineClick(e) {
  const row = e.target.closest('[data-routine]'); if (!row) return false;
  const r = state.routines.find(x => x.id === row.dataset.routine); if (!r) return false;
  if (e.target.closest('[data-r-check]')) {
    toggleRoutine(r);
    if (routineDone(r)) { const s = routineStreak(r); if (s > 1) toast(`🔥 ${s} ${r.freq === 'daily' ? 'jours' : r.freq === 'weekly' ? 'semaines' : 'mois'} d'affilée !`); }
    rerender(); return true;
  }
  if (e.target.closest('[data-r-edit]')) { openRoutine(r); return true; }
  return false;
}

// ---------- Feuille d'édition ----------
let editing = null, f = {}, setFreq, rt = null;
function renderRt() {
  $('rRtOn').classList.toggle('on', !!rt?.on);
  $('rRtBody').hidden = !rt?.on;
  if (!rt) return;
  $('rRtTypes').innerHTML = typeChips(rt.types, 'data-rrt');
  $('rRtDur').innerHTML = durOptions(rt.minutes || 15);
  $('rRtTime').value = rt.time || $('rTime').value || '21:00';
  $('rRtStep').value = rt.step || '';
}
export function initRoutines(render) {
  rerender = render;
  setFreq = segment($('rFreq'), 'daily', (v) => { f.freq = v; syncFreq(); });
  $('rDays').onclick = (e) => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const d = Number(b.dataset.d);
    if (f.freq === 'weekly') f.weekday = d;
    else f.days = f.days.includes(d) ? f.days.filter(x => x !== d) : [...f.days, d];
    syncFreq();
  };
  $('rPresets').onclick = (e) => {
    const b = e.target.closest('[data-preset]'); if (!b) return;
    f.days = { all: [0, 1, 2, 3, 4, 5, 6], week: [1, 2, 3, 4, 5], weekend: [0, 6] }[b.dataset.preset];
    syncFreq();
  };
  switchCtl($('rReminder'), false, (v) => { f.reminder = v; if (v && !$('rTime').value) $('rTime').value = '08:00'; });
  $('saveRoutineBtn').onclick = saveRoutine;
  $('rRtOn').onclick = () => { rt ||= { on: false, types: ['work', 'eni', 'weekend', 'free'], minutes: 15, time: $('rTime').value || '21:00' }; rt.on = !rt.on; renderRt(); };
  $('rRtTypes').onclick = (e) => { const b = e.target.closest('[data-rrt]'); if (!b || !rt) return; const k = b.dataset.rrt; rt.types = rt.types.includes(k) ? rt.types.filter(x => x !== k) : [...rt.types, k]; renderRt(); };
  $('rTitle').addEventListener('keydown', e => { if (e.key === 'Enter') saveRoutine(); });
  $('deleteRoutineBtn').onclick = () => {
    if (!editing) return;
    const r = editing;
    state.routines = state.routines.filter(x => x !== r);
    const entry = toTrash('routine', r); save(); closeSheets(); rerender();
    toast('Routine mise à la corbeille', 'Annuler', () => { restore(entry, true); rerender(); });
  };
}
function syncFreq() {
  $('rDaysField').hidden = f.freq === 'monthly';
  $('rMonthField').hidden = f.freq !== 'monthly';
  $('rPresets').hidden = f.freq !== 'daily';
  $('rDaysLabel').textContent = f.freq === 'weekly' ? 'Jour de la semaine' : 'Jours';
  $('rDays').innerHTML = WEEK_ORDER.map(d => {
    const on = f.freq === 'weekly' ? d === f.weekday : f.days.includes(d);
    return `<button class="day ${on ? 'on' : ''}" data-d="${d}">${DAY_NAMES[d]}</button>`;
  }).join('');
}
export function openRoutine(r, preset = {}) {
  editing = r || null;
  f = { freq: r?.freq || 'daily', days: [...(r?.days || [0, 1, 2, 3, 4, 5, 6])], weekday: r?.weekday ?? 1, reminder: !!r?.reminder };
  $('routineSheetTitle').textContent = r ? 'Modifier la routine' : 'Nouvelle routine';
  $('rTitle').value = r?.title || '';
  $('rTime').value = r?.time || '';
  $('rMonthDay').value = r?.monthDay || 1;
  $('rReminder').classList.toggle('on', f.reminder);
  setFreq(f.freq); syncFreq();
  const goals = state.goals.filter(g => !g.done || g.id === r?.goalId);
  $('rGoalField').hidden = !goals.length;
  $('rGoal').innerHTML = '<option value="">Aucun</option>' + HORIZONS.map(h => { const gs = goals.filter(g => g.horizon === h.id); return gs.length ? `<optgroup label="${h.name}">${gs.map(g => `<option value="${g.id}">${esc(g.title)}</option>`).join('')}</optgroup>` : ''; }).join('');
  $('rGoal').value = r?.goalId || preset.goalId || '';
  rt = r?.ritual ? { ...r.ritual, types: [...(r.ritual.types || [])] } : null; renderRt();
  $('deleteRoutineBtn').hidden = !r;
  openSheet('routineSheet');
  if (!r) setTimeout(() => $('rTitle').focus(), 250);
}
function saveRoutine() {
  const title = $('rTitle').value.trim();
  if (!title) return $('rTitle').focus();
  if (f.freq === 'daily' && !f.days.length) return toast('Choisis au moins un jour');
  const data = {
    title, freq: f.freq, days: f.days, weekday: f.weekday,
    monthDay: Math.min(31, Math.max(1, Number($('rMonthDay').value) || 1)),
    time: $('rTime').value || null, reminder: f.reminder && !!$('rTime').value,
    goalId: $('rGoal').value || null,
    ritual: rt ? { ...rt, minutes: Number($('rRtDur').value) || rt.minutes || 15, time: $('rRtTime').value || rt.time, step: $('rRtStep').value.trim() } : undefined,
  };
  if (data.ritual === undefined) delete data.ritual;
  if (editing) Object.assign(editing, data);
  else state.routines.push({ id: uid(), createdAt: Date.now(), log: {}, ...data });
  save(); closeSheets(); rerender();
}
