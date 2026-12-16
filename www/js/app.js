// Point d'entrée : navigation, menu latéral, listes, réglages
import { state, save, uid, onSave, replaceState, COLORS, periodKey, routineDone, todayIso } from './store.js';
import { $, esc, toast, openSheet, closeSheets, anySheetOpen, switchCtl } from './ui.js';
import * as T from './tasks.js';
import * as R from './routines.js';
import * as G from './goals.js';
import * as N from './notes.js';
import * as C from './coach.js';
import * as A from './agenda.js';
import * as Tr from './trash.js';
import * as Rv from './review.js';
import * as F from './focus.js';
import * as L from './lock.js';
import * as P from './planner.js';
import * as Rt from './ritual.js';
import * as Qc from './coran.js';
import { initDuas } from './ddata.js';
import * as Dc from './douas.js';
import * as Al from './alphabet.js';
import * as Gy from './gym.js';
import { scheduleSync, syncNow, initNotifications, exportBackup, parseBackup, isNative } from './native.js';

let page = 'tasks'; // tasks | routines | goals | notes | settings
const PAGES = {
  tasks: { title: null },
  agenda: { title: 'Agenda' },
  routines: { title: 'Routines' },
  goals: { title: 'Vision' },
  notes: { title: 'Notes' },
  coach: { title: 'Coach Claude' },
  review: { title: 'Bilan de la semaine' },
  focus: { title: 'Focus' },
  tomorrow: { title: 'Préparer demain' },
  coran: { title: 'Coran' },
  douas: { title: 'Douas' },
  alphabet: { title: 'Alphabet arabe' },
  salle: { title: 'Salle' },
  settings: { title: 'Réglages' },
  trash: { title: 'Corbeille' },
};

// ---------- Rendu global ----------
function render() {
  const main = $('main');
  let sub = '';
  $('chips').hidden = page !== 'tasks';
  $('listMenuBtn').hidden = true;
  $('fab').hidden = ['settings', 'coach', 'trash', 'review', 'focus', 'tomorrow', 'coran', 'douas', 'alphabet', 'salle'].includes(page);
  document.body.dataset.page = page;
  if (page === 'tasks') {
    $('chips').innerHTML = T.renderChips();
    const h = T.renderTasksHeader();
    $('viewTitle').textContent = h.title;
    $('listMenuBtn').hidden = !h.listMenu;
    sub = T.renderTasks(main);
    const hour = new Date().getHours();
    if ((hour >= 20 || hour < 2) && Rt.ritualSettings().on && !Rt.ritualDoneFor(Rt.targetDay())) main.insertAdjacentHTML('afterbegin', `<button class="rt-banner" data-go-ritual>🌙 <span><b>Préparer demain</b><small>2 minutes : ta préparation et ce que tu veux avancer</small></span>›</button>`);
  } else {
    $('viewTitle').textContent = PAGES[page].title;
    if (page === 'agenda') sub = A.renderAgenda(main);
    if (page === 'routines') sub = R.renderRoutines(main);
    if (page === 'goals') sub = G.renderGoals(main);
    if (page === 'notes') sub = N.renderNotes(main);
    if (page === 'coach') sub = C.renderCoach(main);
    if (page === 'review') sub = Rv.renderReview(main);
    if (page === 'focus') sub = F.renderFocus(main); else F.leaveFocus();
    if (page === 'tomorrow') sub = Rt.renderRitual(main);
    if (page === 'settings') sub = renderSettings(main);
    if (page === 'trash') sub = Tr.renderTrash(main);
    if (page === 'alphabet') Al.renderAlphabet(main).then(x => { if (page === 'alphabet') $('viewSub').textContent = x || ''; });
    if (page === 'douas') Dc.renderDouas(main).then(x => { if (page === 'douas') $('viewSub').textContent = x || ''; });
    if (page === 'salle') sub = Gy.renderSalle(main);
    if (page === 'coran') Qc.renderCoran(main).then(x => { if (page === 'coran') $('viewSub').textContent = x || ''; });
  }
  $('viewSub').textContent = sub;
  renderDrawer();
}

function go(p) {
  if (p === 'coach-plan') { C.openPlanImport(); p = 'coach'; }
  if (p === 'coran-read') { Qc.openReading(); p = 'coran'; }
  page = p; closeDrawer(); render(); window.scrollTo({ top: 0 });
}

// ---------- Menu latéral ----------
function renderDrawer() {
  const open = state.tasks.filter(t => !t.done).length;
  const goals = state.goals.filter(g => !g.done).length;
  const rToday = R.todaysRoutines();
  const rLeft = rToday.filter(r => !routineDone(r)).length;
  const item = (id, emoji, label, count) => `<button class="d-item ${page === id ? 'on' : ''}" data-go="${id}"><span class="d-emoji">${emoji}</span>${label}${count ? `<span class="d-count">${count}</span>` : ''}</button>`;
  $('drawerNav').innerHTML =
    item('tasks', '✅', 'Tâches', open) + item('agenda', '📅', 'Agenda') + item('tomorrow', '🌙', 'Préparer demain', Rt.ritualDoneFor(Rt.targetDay()) ? '✓' : '') + item('routines', '🔁', 'Routines', rLeft) +
    item('goals', '🎯', 'Vision', goals) + item('coran', '📖', 'Coran') + item('douas', '🤲', 'Douas') + item('salle', '🏋️', 'Salle', Gy.salleBadge()) + item('alphabet', '🔤', 'Alphabet arabe') + item('notes', '📝', 'Notes', state.notes.length) + item('coach', '✨', 'Coach Claude') + item('review', '🗓️', 'Bilan de la semaine') + item('focus', '⏱️', 'Focus', F.drawerBadge());
  R.renderDrawerRoutines($('drawerRoutines'));
  $('drawerRoutinesTitle').textContent = rToday.length ? `Routines du jour · ${rToday.length - rLeft}/${rToday.length}` : 'Routines du jour';
  $('drawerSettings').classList.toggle('on', page === 'settings');
}
function openDrawer() { renderDrawer(); $('drawer').classList.add('open'); $('drawerBackdrop').classList.add('open'); }
function closeDrawer() { $('drawer').classList.remove('open'); $('drawerBackdrop').classList.remove('open'); }
const drawerOpen = () => $('drawer').classList.contains('open');

// ---------- Listes ----------
let editingList = null, lColor = COLORS[0], confirmDelete = false;
function openList(l) {
  editingList = l || null; confirmDelete = false;
  $('listSheetTitle').textContent = l ? 'Modifier la liste' : 'Nouvelle liste';
  $('lName').value = l?.name || '';
  lColor = l?.color || COLORS[state.lists.length % COLORS.length];
  renderColors();
  $('deleteListBtn').hidden = !l; $('deleteListBtn').textContent = 'Supprimer';
  openSheet('listSheet');
  setTimeout(() => $('lName').focus(), 250);
}
function renderColors() {
  $('lColors').innerHTML = COLORS.map(c => `<button data-color="${c}" class="${c === lColor ? 'on' : ''}" style="background:${c}" aria-label="Couleur"></button>`).join('');
}
function saveList() {
  const name = $('lName').value.trim();
  if (!name) return $('lName').focus();
  if (editingList) Object.assign(editingList, { name, color: lColor });
  else { const l = { id: uid(), name, color: lColor }; state.lists.push(l); T.setView(l.id); }
  save(); closeSheets(); render();
}
function deleteList(l) {
  const n = state.tasks.filter(t => t.listId === l.id).length;
  if (n && !confirmDelete) { confirmDelete = true; $('deleteListBtn').textContent = `Supprimer + ${n} tâche${n > 1 ? 's' : ''} ?`; return; }
  const tasks = state.tasks.filter(t => t.listId === l.id);
  state.tasks = state.tasks.filter(t => t.listId !== l.id);
  state.lists = state.lists.filter(x => x !== l);
  Tr.toTrash('list', l, { tasks });
  T.setView('all'); save(); closeSheets(); render();
}

// ---------- Réglages ----------
function renderSettings(main) {
  const d = state.settings.daily;
  const last = state.settings.lastExport ? new Date(state.settings.lastExport).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  main.innerHTML = `
    <div class="card">
      <div class="toggle-row"><div><div>Rappel quotidien</div><div class="hint">Un résumé de ta journée : tâches et routines</div></div><button class="switch" id="sDaily"></button></div>
      <div class="field" id="sDailyTime" ${d.on ? '' : 'hidden'}><label>Heure</label><input class="input" type="time" id="sTime" value="${d.time}"></div>
    </div>
    <div class="card">
      <div class="toggle-row"><div><div>🌙 Rituel « Préparer demain »</div><div class="hint">Notification chaque soir</div></div><button class="switch ${Rt.ritualSettings().on ? 'on' : ''}" id="rtOn"></button></div>
      <div class="field" id="rtWhen" ${Rt.ritualSettings().on ? '' : 'hidden'}><label>Heure</label><input class="input" type="time" id="rtTime" value="${Rt.ritualSettings().time}"></div>
      <div class="hint">Ce qui alimente le rituel se règle dans chaque objectif, chaque routine, ou dans Préparer demain → ⚙️ Mon rituel.</div>
      <div class="toggle-row"><div><div>Notification au début de chaque bloc</div><div class="hint">Avec les boutons ▶ Focus et ✓ Fait</div></div><button class="switch ${P.plannerSettings().notifyBlocks ? 'on' : ''}" id="pNotif"></button></div>
    </div>
    <div class="card">
      <div class="toggle-row"><div><div>Revue de la semaine</div><div class="hint">Notification pour faire ton bilan</div></div><button class="switch" id="sReview"></button></div>
      <div class="row" id="sReviewWhen" ${Rv.reviewSettings().on ? '' : 'hidden'}>
        <select class="input" id="sReviewDay">${['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'].map((n, i) => `<option value="${i}" ${Rv.reviewSettings().weekday === i ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <input class="input" type="time" id="sReviewTime" value="${Rv.reviewSettings().time}">
      </div>
    </div>
    <div class="card">
      <div class="card-title">Sauvegarde</div>
      <div class="hint">Tes données restent sur ce téléphone. Exporte-les régulièrement (Drive, mail…) pour ne rien perdre si tu changes de téléphone.</div>
      ${last ? `<div class="hint">Dernier export : ${last}</div>` : ''}
      <div class="actions"><button class="btn ghost" id="sImport">Importer</button><button class="btn primary" id="sExport">Exporter</button></div>
      <input type="file" id="sFile" accept="application/json,.json" hidden>
    </div>
    <div class="card">
      <div class="card-title">Agendas affichés</div>
      <div id="sCalendars"></div>
    </div>
    <div class="card">
      <div class="toggle-row"><div><div>Verrouillage par empreinte</div><div class="hint">À l'ouverture et au retour dans l'appli</div></div><button class="switch ${L.lockSettings().on ? 'on' : ''}" id="sLock"></button></div>
      <div class="field" id="sLockDelay" ${L.lockSettings().on ? '' : 'hidden'}><label>Reverrouiller après</label>
        <select class="input" id="sLockDelaySel">${[[0, 'Immédiatement'], [1, '1 minute'], [5, '5 minutes'], [15, '15 minutes']].map(([v, n]) => `<option value="${v}" ${L.lockSettings().delayMin === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    </div>
    <div class="card">
      <div class="card-title">Corbeille</div>
      <div class="hint">${(state.trash || []).length} élément(s) récupérable(s) pendant 30 jours.</div>
      <div class="actions"><button class="btn ghost" data-go-trash>Ouvrir la corbeille</button></div>
    </div>
    <div class="card">
      <div class="card-title">Widget</div>
      <div class="hint">Appui long sur l'écran d'accueil → Widgets → « Mes tâches » pour voir tes tâches et routines du jour.</div>
    </div>
    <div class="hint center">Mes tâches · ${state.tasks.length} tâches · ${state.routines.length} routines · ${state.goals.length} objectifs · ${state.notes.length} notes</div>`;
  switchCtl($('sDaily'), d.on, (v) => { d.on = v; $('sDailyTime').hidden = !v; save(); if (v) toast(`Rappel chaque jour à ${d.time}`); });
  $('sTime').onchange = () => { d.time = $('sTime').value || '08:00'; save(); };
  main.querySelector('[data-go-trash]').onclick = () => go('trash');
  $('sLock').onclick = async () => { const want = !L.lockSettings().on; await L.setLock(want); render(); };
  $('sLockDelaySel').onchange = () => { L.lockSettings().delayMin = Number($('sLockDelaySel').value); save(); };
  const rts = Rt.ritualSettings();
  switchCtl($('rtOn'), rts.on, (v) => { rts.on = v; $('rtWhen').hidden = !v; save(); });
  $('rtTime').onchange = () => { rts.time = $('rtTime').value || '22:00'; save(); };
  switchCtl($('pNotif'), P.plannerSettings().notifyBlocks, (v) => { P.plannerSettings().notifyBlocks = v; save(); });
  const rv = Rv.reviewSettings();
  switchCtl($('sReview'), rv.on, (v) => { rv.on = v; $('sReviewWhen').hidden = !v; save(); });
  $('sReviewDay').onchange = () => { rv.weekday = Number($('sReviewDay').value); save(); };
  $('sReviewTime').onchange = () => { rv.time = $('sReviewTime').value || '19:00'; save(); };
  $('sExport').onclick = async () => { try { await exportBackup(); render(); } catch (e) { toast('Export impossible : ' + (e.message || e)); } };
  $('sImport').onclick = () => $('sFile').click();
  $('sFile').onchange = async () => {
    const file = $('sFile').files[0]; if (!file) return;
    try {
      const data = parseBackup(await file.text());
      const n = data.tasks.length;
      if (!confirm(`Remplacer toutes tes données par cette sauvegarde (${n} tâches) ?`)) return;
      replaceState(data); render(); toast('Sauvegarde restaurée ✓');
    } catch (e) { toast('Fichier invalide'); }
    $('sFile').value = '';
  };
  A.renderCalendarSettings($('sCalendars'));
  return '';
}

// ---------- Événements ----------
function onMainClick(e) {
  if (e.target.closest('[data-go-ritual]')) return go('tomorrow');
  if (e.target.closest('[data-go-coran-read]')) return go('coran-read');
  if (e.target.closest('[data-go-coran]')) return go('coran');
  if (page === 'tasks') return T.onMainClick(e);
  if (page === 'agenda') return A.onAgendaClick(e);
  if (page === 'routines') return R.onRoutineClick(e);
  if (page === 'goals') return G.onGoalsClick(e);
  if (page === 'notes') return N.onNotesClick(e);
  if (page === 'coach') return C.onCoachClick(e);
  if (page === 'trash') return Tr.onTrashClick(e, render);
  if (page === 'review') return Rv.onReviewClick(e);
  if (page === 'focus') return F.onFocusClick(e);
  if (page === 'tomorrow') return Rt.onRitualClick(e);
  if (page === 'coran') return Qc.onCoranClick(e);
  if (page === 'douas') return Dc.onDouasClick(e);
  if (page === 'alphabet') return Al.onAlphabetClick(e);
  if (page === 'salle') return Gy.onSalleClick(e);
}

function init() {
  Tr.purgeTrash();
  initDuas(() => render());
  Al.initAlphabetUI(() => { if (page === 'alphabet') render(); });
  Dc.initDouasUI(() => { if (page === 'douas') render(); });
  Gy.initSalle(() => { if (page === 'salle') render(); });
  Qc.initCoran(() => { if (page === 'coran') render(); });
  T.initTasks(render, (t) => { F.startFocus(t.id); go('focus'); });
  R.initRoutines(render);
  G.initGoals(render, (t, preset) => T.openTask(t, preset), (r, preset) => R.openRoutine(r, preset));
  N.initNotes(render);
  C.initCoach(render);
  Rv.initReview(render, go);
  F.initFocus(render);
  Rt.initRitual(render, (t, min) => { F.startFocus(t.id, min); F.runNow(); go('focus'); }, go, (g) => G.openGoal(g), (r) => R.openRoutine(r));
  L.initLock();
  A.initAgenda(render, (t) => T.openTask(t), (t) => { t.done = !t.done; t.doneAt = t.done ? Date.now() : null; save(); }, (t, min) => { F.startFocus(t.id, min); F.runNow(); go('focus'); });
  T.attachGestures($('main'));

  $('main').addEventListener('click', onMainClick);
  $('chips').addEventListener('click', e => {
    if (e.target.closest('[data-add-list]')) return openList();
    const c = e.target.closest('[data-view]'); if (!c) return;
    T.setView(c.dataset.view); render(); window.scrollTo({ top: 0 });
  });
  $('fab').onclick = () => {
    if (page === 'tasks') T.openTask();
    if (page === 'agenda') A.openAdd();
    if (page === 'routines') R.openRoutine();
    if (page === 'goals') G.openGoal();
    if (page === 'notes') N.openNote();
  };
  $('menuBtn').onclick = openDrawer;
  $('drawerBackdrop').onclick = closeDrawer;
  $('drawer').addEventListener('click', e => {
    const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go);
    if (e.target.closest('[data-r-check]')) { R.onRoutineClick(e); return; }
    if (e.target.closest('#drawerRoutinesTitle')) go('routines');
  });
  // Balayer le menu vers la gauche pour le fermer
  let dx0 = null;
  $('drawer').addEventListener('pointerdown', e => { dx0 = e.clientX; });
  $('drawer').addEventListener('pointerup', e => { if (dx0 != null && dx0 - e.clientX > 60) closeDrawer(); dx0 = null; });

  $('backdrop').onclick = closeSheets;
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheets);
  $('listMenuBtn').onclick = () => openList(state.lists.find(l => l.id === T.view));
  $('lColors').onclick = e => { const b = e.target.closest('[data-color]'); if (b) { lColor = b.dataset.color; renderColors(); } };
  $('saveListBtn').onclick = saveList;
  $('lName').addEventListener('keydown', e => { if (e.key === 'Enter') saveList(); });
  $('deleteListBtn').onclick = () => editingList && deleteList(editingList);

  // Bouton retour Android
  const App = window.Capacitor?.Plugins?.App;
  App?.addListener('backButton', () => {
    if (anySheetOpen()) closeSheets();
    else if (drawerOpen()) closeDrawer();
    else if (page === 'trash') go('settings');
    else if (page === 'coran' && Qc.inSession()) Qc.closeSession();
    else if (page === 'alphabet' && Al.inLesson()) Al.back();
    else if (page !== 'tasks') go('tasks');
    else if (T.view !== 'all') { T.setView('all'); render(); }
    else App.exitApp();
  });
  App?.addListener('appStateChange', ({ isActive }) => { if (isActive) { F.catchUp(); A.invalidate(); A.refreshUpcoming(); render(); syncNow(); } });

  // Actions depuis les notifications
  initNotifications({
    block: (action, ex) => {
      const t = state.tasks.find(x => x.id === ex.id); if (!t) return;
      if (action === 'focus') { F.startFocus(t.id, P.durationOf(t)); F.runNow(); go('focus'); }
      else if (action === 'done') { if (!t.done) { t.done = true; t.doneAt = Date.now(); save(); } go('agenda'); toast('Tâche terminée ✓'); }
      else go('agenda');
    },
    task: (action, ex) => {
      const t = state.tasks.find(x => x.id === ex.id); if (!t) return;
      if (action === 'done') { if (!t.done) T.toggleDone(t, true); go('tasks'); toast('Tâche terminée ✓'); }
      else if (action === 'snooze') { t.snoozeUntil = Date.now() + 3600e3; save(); toast('Rappel dans 1 heure'); }
      else { go('tasks'); T.openTask(t); }
    },
    routine: (action, ex) => {
      const r = state.routines.find(x => x.id === ex.id); if (!r) return;
      if (action === 'done') { if (!r.log[ex.period]) R.toggleRoutine(r, ex.period); toast('Routine faite ✓'); }
      go('routines');
    },
    goal: (action, ex) => { const g = state.goals.find(x => x.id === ex.id); go('goals'); if (g) G.openGoal(g); },
    digest: () => go('agenda'),
    review: () => go('review'),
    focus: () => go('focus'),
    ritual: () => go('tomorrow'),
    gym: () => go('salle'),
  });

  onSave(() => { if (Rt.syncLinkedRoutines()) save(); });
  onSave(scheduleSync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  // Rafraîchit à minuit / toutes les minutes (retards, routines du jour)
  setInterval(() => { if (!document.hidden && !anySheetOpen() && page !== 'coach' && !document.activeElement?.matches?.('input, textarea, select')) render(); }, 60000);

  render();
  syncNow();
}

init();
