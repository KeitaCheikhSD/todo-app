// Point d'entrée : navigation, menu latéral, listes, réglages
import { state, save, uid, onSave, replaceState, COLORS, periodKey, routineDone } from './store.js';
import { $, esc, toast, openSheet, closeSheets, anySheetOpen, switchCtl } from './ui.js';
import * as T from './tasks.js';
import * as R from './routines.js';
import * as G from './goals.js';
import * as N from './notes.js';
import * as C from './coach.js';
import * as A from './agenda.js';
import { scheduleSync, syncNow, initNotifications, exportBackup, parseBackup, isNative } from './native.js';

let page = 'tasks'; // tasks | routines | goals | notes | settings
const PAGES = {
  tasks: { title: null },
  agenda: { title: 'Agenda' },
  routines: { title: 'Routines' },
  goals: { title: 'Vision' },
  notes: { title: 'Notes' },
  coach: { title: 'Coach Claude' },
  settings: { title: 'Réglages' },
};

// ---------- Rendu global ----------
function render() {
  const main = $('main');
  let sub = '';
  $('chips').hidden = page !== 'tasks';
  $('listMenuBtn').hidden = true;
  $('fab').hidden = page === 'settings' || page === 'coach';
  document.body.dataset.page = page;
  if (page === 'tasks') {
    $('chips').innerHTML = T.renderChips();
    const h = T.renderTasksHeader();
    $('viewTitle').textContent = h.title;
    $('listMenuBtn').hidden = !h.listMenu;
    sub = T.renderTasks(main);
  } else {
    $('viewTitle').textContent = PAGES[page].title;
    if (page === 'agenda') sub = A.renderAgenda(main);
    if (page === 'routines') sub = R.renderRoutines(main);
    if (page === 'goals') sub = G.renderGoals(main);
    if (page === 'notes') sub = N.renderNotes(main);
    if (page === 'coach') sub = C.renderCoach(main);
    if (page === 'settings') sub = renderSettings(main);
  }
  $('viewSub').textContent = sub;
  renderDrawer();
}

function go(p) {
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
    item('tasks', '✅', 'Tâches', open) + item('agenda', '📅', 'Agenda') + item('routines', '🔁', 'Routines', rLeft) +
    item('goals', '🎯', 'Vision', goals) + item('notes', '📝', 'Notes', state.notes.length) + item('coach', '✨', 'Coach Claude');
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
  state.tasks = state.tasks.filter(t => t.listId !== l.id);
  state.lists = state.lists.filter(x => x !== l);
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
      <div class="card-title">Widget</div>
      <div class="hint">Appui long sur l'écran d'accueil → Widgets → « Mes tâches » pour voir tes tâches et routines du jour.</div>
    </div>
    <div class="hint center">Mes tâches · ${state.tasks.length} tâches · ${state.routines.length} routines · ${state.goals.length} objectifs · ${state.notes.length} notes</div>`;
  switchCtl($('sDaily'), d.on, (v) => { d.on = v; $('sDailyTime').hidden = !v; save(); if (v) toast(`Rappel chaque jour à ${d.time}`); });
  $('sTime').onchange = () => { d.time = $('sTime').value || '08:00'; save(); };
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
  if (page === 'tasks') return T.onMainClick(e);
  if (page === 'agenda') return A.onAgendaClick(e);
  if (page === 'routines') return R.onRoutineClick(e);
  if (page === 'goals') return G.onGoalsClick(e);
  if (page === 'notes') return N.onNotesClick(e);
  if (page === 'coach') return C.onCoachClick(e);
}

function init() {
  T.initTasks(render);
  R.initRoutines(render);
  G.initGoals(render, (t, preset) => T.openTask(t, preset));
  N.initNotes(render);
  C.initCoach(render);
  A.initAgenda(render, (t) => T.openTask(t), null);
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
    else if (page !== 'tasks') go('tasks');
    else if (T.view !== 'all') { T.setView('all'); render(); }
    else App.exitApp();
  });
  App?.addListener('appStateChange', ({ isActive }) => { if (isActive) { A.invalidate(); A.refreshUpcoming(); render(); syncNow(); } });

  // Actions depuis les notifications
  initNotifications({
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
    digest: () => go('tasks'),
  });

  onSave(scheduleSync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  // Rafraîchit à minuit / toutes les minutes (retards, routines du jour)
  setInterval(() => { if (!document.hidden && !anySheetOpen() && page !== 'coach') render(); }, 60000);

  render();
  syncNow();
}

init();
