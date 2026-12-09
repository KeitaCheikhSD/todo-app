// Mode focus : minuteur réglable (travail / pause), lié à une tâche, survit à la mise en veille
import { state, save, todayIso, isoDay } from './store.js';
import { $, esc, toast, vibrate } from './ui.js';

let rerender = () => {}, tick = null, pageVisible = false;
export const focusState = () => (state.focus ||= { running: false, phase: 'work', endsAt: 0, remaining: 25 * 60, taskId: null, work: 25, brk: 5, autoNext: true });

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const remaining = () => { const f = focusState(); return f.running ? Math.max(0, Math.round((f.endsAt - Date.now()) / 1000)) : f.remaining; };
const phaseTotal = () => { const f = focusState(); return (f.phase === 'work' ? f.work : f.brk) * 60; };

// Fin de phase : enregistre la session et passe à la suivante
function completePhase(silent) {
  const f = focusState();
  if (f.phase === 'work') {
    (state.focusLog ||= []).push({ at: Date.now(), min: f.work, taskId: f.taskId });
    state.focusLog = state.focusLog.slice(-500);
    const t = state.tasks.find(x => x.id === f.taskId);
    if (t) { t.focusMin = (t.focusMin || 0) + f.work; if (t.auto && !t.done) { t.done = true; t.doneAt = Date.now(); } }
    f.phase = 'break';
    if (!silent) { vibrate([200, 100, 200]); toast('🍅 Session terminée, place à la pause'); }
  } else {
    f.phase = 'work';
    if (!silent) { vibrate([120, 80, 120]); toast('Pause terminée, on reprend ?'); }
  }
  f.remaining = phaseTotal();
  if (f.autoNext && f.phase === 'break') { f.running = true; f.endsAt = Date.now() + f.remaining * 1000; }
  else f.running = false;
  save();
}

// Rattrape les phases terminées pendant que l'appli était fermée
export function catchUp() {
  const f = focusState();
  let guard = 0;
  while (f.running && f.endsAt <= Date.now() && guard++ < 4) completePhase(guard > 1);
}

function loop() {
  clearInterval(tick);
  tick = setInterval(() => {
    const f = focusState();
    if (f.running && f.endsAt <= Date.now()) { completePhase(false); rerender(); return; }
    if (pageVisible) {
      const r = remaining(), el = $('fcTime');
      if (el) { el.textContent = fmt(r); const ring = $('fcRing'); if (ring) ring.style.strokeDashoffset = String(ringLen * (1 - r / phaseTotal())); }
    }
    const badge = document.querySelector('[data-go="focus"] .d-count');
    if (badge) badge.textContent = f.running ? fmt(r2()) : '';
    if (!f.running && !pageVisible) { clearInterval(tick); tick = null; }
  }, 1000);
}
const r2 = () => remaining();
const ringLen = 2 * Math.PI * 104;

export function drawerBadge() { const f = focusState(); return f.running ? fmt(remaining()) : ''; }

export function renderFocus(main) {
  pageVisible = true; catchUp();
  const f = focusState(), r = remaining(), total = phaseTotal();
  const open = state.tasks.filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const t = state.tasks.find(x => x.id === f.taskId);
  const today = isoDay(new Date());
  const todayLog = (state.focusLog || []).filter(l => isoDay(new Date(l.at)) === today);
  const color = f.phase === 'work' ? 'var(--accent)' : 'var(--p1)';
  main.innerHTML = `
    <div class="focus">
      <div class="fc-phase" style="color:${color}">${f.phase === 'work' ? 'Concentration' : 'Pause'}</div>
      <div class="fc-ring">
        <svg width="240" height="240" viewBox="0 0 240 240"><circle cx="120" cy="120" r="104" fill="none" stroke="var(--surface-2)" stroke-width="12"/>
          <circle id="fcRing" cx="120" cy="120" r="104" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" transform="rotate(-90 120 120)" stroke-dasharray="${ringLen}" style="stroke-dashoffset:${ringLen * (1 - r / total)};transition:stroke-dashoffset 1s linear"/></svg>
        <div class="fc-center"><div id="fcTime">${fmt(r)}</div><small>${t ? esc(t.title.length > 26 ? t.title.slice(0, 25) + '…' : t.title) : 'Sans tâche'}</small></div>
      </div>
      <div class="fc-actions">
        <button class="btn ghost" data-fc-reset aria-label="Réinitialiser">↺</button>
        <button class="btn primary big" data-fc-toggle>${f.running ? '⏸ Pause' : r < total ? '▶ Reprendre' : '▶ Démarrer'}</button>
        <button class="btn ghost" data-fc-skip aria-label="Passer">⏭</button>
      </div>
      <div class="fc-today">🍅 ${todayLog.length} session${todayLog.length > 1 ? 's' : ''} aujourd'hui · ${todayLog.reduce((a, l) => a + l.min, 0)} min</div>
    </div>
    <div class="card">
      <div class="field"><label>Tâche</label>
        <select class="input" id="fcTask" ${f.running ? 'disabled' : ''}><option value="">Sans tâche</option>${open.map(x => `<option value="${x.id}" ${x.id === f.taskId ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></div>
      <div class="row">
        <div class="field"><label>Travail</label><div class="stepper"><button data-fc-step="work:-5">−</button><b>${f.work} min</b><button data-fc-step="work:5">+</button></div></div>
        <div class="field"><label>Pause</label><div class="stepper"><button data-fc-step="brk:-1">−</button><b>${f.brk} min</b><button data-fc-step="brk:1">+</button></div></div>
      </div>
      <div class="toggle-row"><div class="hint" style="margin:0">Enchaîner automatiquement la pause</div><button class="switch ${f.autoNext ? 'on' : ''}" data-fc-auto></button></div>
      ${t?.focusMin ? `<div class="hint">Temps déjà passé sur cette tâche : ${t.focusMin} min</div>` : ''}
    </div>`;
  const sel = $('fcTask'); if (sel) sel.onchange = () => { f.taskId = sel.value || null; save(); rerender(); };
  if (!tick) loop();
  return f.running ? (f.phase === 'work' ? 'En cours de concentration' : 'En pause') : 'Une chose à la fois';
}
export function leaveFocus() { pageVisible = false; }

export function startFocus(taskId, minutes) {
  const f = focusState();
  if (taskId !== undefined && !f.running) {
    f.taskId = taskId; f.phase = 'work';
    if (minutes) f.work = Math.max(5, Math.min(180, minutes));
    f.remaining = f.work * 60;
  }
  save();
}

export function onFocusClick(e) {
  const f = focusState();
  if (e.target.closest('[data-fc-toggle]')) {
    if (f.running) { f.remaining = remaining(); f.running = false; }
    else { const r = remaining(); f.running = true; f.endsAt = Date.now() + r * 1000; vibrate(); }
    save(); rerender(); loop(); return true;
  }
  if (e.target.closest('[data-fc-reset]')) { f.running = false; f.phase = 'work'; f.remaining = f.work * 60; save(); rerender(); return true; }
  if (e.target.closest('[data-fc-skip]')) {
    f.running = false; f.phase = f.phase === 'work' ? 'break' : 'work'; f.remaining = phaseTotal(); save(); rerender(); return true;
  }
  const st = e.target.closest('[data-fc-step]');
  if (st) {
    const [k, d] = st.dataset.fcStep.split(':');
    f[k] = Math.max(k === 'work' ? 5 : 1, Math.min(k === 'work' ? 120 : 30, f[k] + Number(d)));
    if (!f.running) f.remaining = phaseTotal();
    save(); rerender(); return true;
  }
  if (e.target.closest('[data-fc-auto]')) { f.autoNext = !f.autoNext; save(); rerender(); return true; }
  return false;
}
// Démarre tout de suite (moins de friction pour se lancer)
export function runNow() {
  const f = focusState();
  if (f.running) return;
  const r = remaining(); f.running = true; f.endsAt = Date.now() + r * 1000; save(); loop(); vibrate();
}
export function initFocus(render) { rerender = render; catchUp(); if (focusState().running) loop(); }
