// Vue Tâches : liste, filtres, swipe, réorganisation, feuille d'édition avec sous-tâches
import { state, save, uid, todayIso, isLate, dayLabel, HORIZONS, isoDay, addDays, parseDay } from './store.js';
import { $, esc, icon, toast, openSheet, closeSheets, segment, switchCtl, vibrate, autosize } from './ui.js';
import { taskReminderDate, isNative } from './native.js';
import { toTrash, restore } from './trash.js';
import * as P from './planner.js';

export let view = 'all'; // 'all' | 'today' | 'late' | <listId>
export const setView = (v) => { view = v; };

// ---------- Tri et filtres ----------
function filtered() {
  const today = todayIso();
  return state.tasks.filter(t => {
    if (view === 'all') return true;
    if (view === 'today') return t.due && t.due <= today && (!t.done || t.due === today);
    if (view === 'late') return isLate(t);
    return t.listId === view;
  });
}
// Même jour : l'ordre manuel prime ; sinon date, heure, priorité
function sortTasks(a, b) {
  const ad = a.due || '9999-99-99', bd = b.due || '9999-99-99';
  if (ad !== bd) return ad < bd ? -1 : 1;
  const ao = a.order ?? Infinity, bo = b.order ?? Infinity;
  if (ao !== bo) return ao < bo ? -1 : 1;
  const at = a.dueTime || '99', bt = b.dueTime || '99';
  if (at !== bt) return at < bt ? -1 : 1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  return a.createdAt - b.createdAt;
}

// ---------- Rendu ----------
export function renderTasksHeader() {
  const list = state.lists.find(l => l.id === view);
  return { title: view === 'all' ? 'Toutes' : view === 'today' ? "Aujourd'hui" : view === 'late' ? 'En retard' : (list?.name || 'Liste'), listMenu: !!list };
}

export function renderChips() {
  const open = state.tasks.filter(t => !t.done);
  const today = todayIso();
  const items = [
    { id: 'all', name: 'Toutes', count: open.length },
    { id: 'today', name: "Aujourd'hui", count: open.filter(t => t.due && t.due <= today).length },
  ];
  const lateN = open.filter(isLate).length;
  if (lateN) items.push({ id: 'late', name: 'En retard', count: lateN, color: 'var(--danger)' });
  state.lists.forEach(l => items.push({ id: l.id, name: l.name, color: l.color, count: open.filter(t => t.listId === l.id).length }));
  if (view === 'late' && !lateN) view = 'all';
  if (!items.some(i => i.id === view)) view = 'all';
  return items.map(i => `
    <button class="chip ${view === i.id ? 'active' : ''}" data-view="${esc(i.id)}">
      ${i.color ? `<span class="dot" style="background:${i.color}"></span>` : ''}${esc(i.name)}
      ${i.count ? `<span class="count">${i.count}</span>` : ''}
    </button>`).join('') + `<button class="chip add" data-add-list>+ Liste</button>`;
}

function taskHtml(t) {
  const list = state.lists.find(l => l.id === t.listId);
  const meta = [];
  if (t.due) {
    const cls = t.done ? '' : (isLate(t) ? 'late' : t.due === todayIso() ? 'today' : '');
    meta.push(`<span class="${cls}">${icon.cal}${esc(dayLabel(t.due, t.dueTime))}</span>`);
  }
  if (t.subtasks?.length) meta.push(`<span>${icon.sub}${t.subtasks.filter(s => s.done).length}/${t.subtasks.length}</span>`);
  if ((t.reminder != null && t.due) && !t.done) meta.push(`<span>${icon.bell}</span>`);
  if (t.goalId) { const g = state.goals.find(x => x.id === t.goalId); if (g) meta.push(`<span>${icon.target}${esc(g.title.length > 18 ? g.title.slice(0, 17) + '…' : g.title)}</span>`); }
  if (list && (view === 'all' || view === 'today' || view === 'late')) meta.push(`<span><i class="mini-dot" style="background:${list.color}"></i>${esc(list.name)}</span>`);
  return `
    <div class="swipe-wrap" data-id="${t.id}" data-due="${t.due || ''}">
      <div class="swipe-bg"><span class="sb-done">${icon.done}</span><span class="sb-del">${icon.trash}</span></div>
      <div class="task p${t.priority} ${t.done ? 'done' : ''}">
        <button class="check" data-check aria-label="Terminer">${icon.check}</button>
        <div class="task-body" data-edit>
          <div class="task-title">${esc(t.title)}</div>
          ${t.notes ? `<div class="task-notes">${esc(t.notes)}</div>` : ''}
          ${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}
        </div>
      </div>
    </div>`;
}

export function renderTasks(main) {
  const list = state.lists.find(l => l.id === view);
  const tasks = filtered();
  const open = tasks.filter(t => !t.done).sort(sortTasks);
  const done = tasks.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const sub = open.length ? `${open.length} tâche${open.length > 1 ? 's' : ''} à faire` : (done.length ? 'Tout est fait 🎉' : '');

  let html = '';
  if (!open.length && !done.length) {
    html = `<div class="empty"><div class="big">☀️</div>Rien ici pour l'instant.<br>Appuie sur + pour ajouter une tâche.</div>`;
  } else {
    if (view === 'all' || (list && open.length)) {
      const today = todayIso();
      const groups = [['En retard', open.filter(isLate)], ["Aujourd'hui", open.filter(t => !isLate(t) && t.due === today)],
        ['À venir', open.filter(t => t.due && t.due > today)], ['Sans date', open.filter(t => !t.due)]];
      groups.forEach(([name, arr]) => { if (arr.length) html += `<div class="section-title">${name}</div><div class="group">${arr.map(taskHtml).join('')}</div>`; });
    } else html += `<div class="group">${open.map(taskHtml).join('')}</div>`;
    if (done.length) {
      html += `<div class="section-title"><button data-toggle-done>${state.showDone ? '▾' : '▸'} Terminées (${done.length})</button></div>`;
      if (state.showDone) html += `<div class="group">${done.map(taskHtml).join('')}</div>`;
    }
    if (!localStorage.getItem('hint-swipe') && open.length) html += `<div class="hint center">Astuce : glisse une tâche → pour la terminer, ← pour la supprimer. Appui long pour la déplacer.</div>`;
  }
  main.innerHTML = html;
  return sub;
}

// ---------- Actions ----------
let rerender = () => {};
export function initTasks(render, onFocus) { rerender = render; initSheet(); $('focusTaskBtn').onclick = () => { if (editing) { const t = editing; closeSheets(); onFocus?.(t); } }; }

export function toggleDone(t, silent) {
  t.done = !t.done; t.doneAt = t.done ? Date.now() : null; t.snoozeUntil = null;
  save(); vibrate();
  if (t.done && !silent) toast('Tâche terminée', 'Annuler', () => { t.done = false; t.doneAt = null; save(); rerender(); });
}
export function deleteTask(t) {
  if (!state.tasks.includes(t)) return;
  state.tasks = state.tasks.filter(x => x !== t);
  const entry = toTrash('task', t); save(); rerender();
  toast('Tâche mise à la corbeille', 'Annuler', () => { restore(entry, true); rerender(); });
}

// Clics sur la liste
export function onMainClick(e) {
  if (e.target.closest('[data-toggle-done]')) { state.showDone = !state.showDone; save(); return rerender(); }
  const wrap = e.target.closest('.swipe-wrap'); if (!wrap || wrap.dataset.justSwiped) return;
  const t = state.tasks.find(x => x.id === wrap.dataset.id); if (!t) return;
  if (e.target.closest('[data-check]')) {
    toggleDone(t);
    wrap.querySelector('.task').classList.toggle('done', t.done);
    setTimeout(rerender, 250);
  } else if (e.target.closest('[data-edit]')) openTask(t);
}

// ---------- Swipe et glisser-déposer ----------
export function attachGestures(main) {
  let s = null;
  const LONG = 420;

  main.addEventListener('pointerdown', (e) => {
    const wrap = e.target.closest('.swipe-wrap');
    if (!wrap || e.target.closest('[data-check]') || e.button > 0) return;
    s = { wrap, card: wrap.querySelector('.task'), x0: e.clientX, y0: e.clientY, mode: null, id: e.pointerId };
    s.timer = setTimeout(() => startDrag(e), LONG);
  });

  function startDrag() {
    if (!s || s.mode) return;
    const t = state.tasks.find(x => x.id === s.wrap.dataset.id);
    if (!t || t.done) return;
    s.mode = 'drag'; vibrate(25);
    s.wrap.classList.add('dragging');
    try { s.wrap.setPointerCapture(s.id); } catch {}
  }

  main.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
    if (!s.mode) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        clearTimeout(s.timer); s.mode = 'swipe';
        s.wrap.classList.add('swiping');
        try { s.wrap.setPointerCapture(s.id); } catch {}
      } else if (Math.abs(dy) > 10) { clearTimeout(s.timer); s = null; return; }
      else return;
    }
    if (s.mode === 'swipe') {
      s.dx = dx;
      s.card.style.transform = `translateX(${dx}px)`;
      s.wrap.classList.toggle('to-done', dx > 0);
      s.wrap.classList.toggle('to-del', dx < 0);
      s.wrap.classList.toggle('armed', Math.abs(dx) > s.wrap.offsetWidth * 0.3);
    } else if (s.mode === 'drag') {
      const group = s.wrap.parentElement;
      const sibs = [...group.querySelectorAll('.swipe-wrap')].filter(w => w !== s.wrap && w.dataset.due === s.wrap.dataset.due);
      for (const w of sibs) {
        const r = w.getBoundingClientRect();
        const mid = r.top + r.height / 2;
        const myRect = s.wrap.getBoundingClientRect();
        if (e.clientY < mid && myRect.top > r.top) { group.insertBefore(s.wrap, w); vibrate(6); break; }
        if (e.clientY > mid && myRect.top < r.top) { group.insertBefore(s.wrap, w.nextSibling); vibrate(6); break; }
      }
      autoScroll(e.clientY);
    }
  });

  const end = (e) => {
    if (!s || (e && e.pointerId !== s.id)) return;
    clearTimeout(s.timer);
    const cur = s; s = null;
    if (cur.mode === 'swipe') {
      const t = state.tasks.find(x => x.id === cur.wrap.dataset.id);
      cur.wrap.dataset.justSwiped = '1';
      setTimeout(() => delete cur.wrap.dataset.justSwiped, 50);
      localStorage.setItem('hint-swipe', '1');
      if (t && Math.abs(cur.dx || 0) > cur.wrap.offsetWidth * 0.3) {
        cur.card.style.transition = 'transform .18s ease-in';
        cur.card.style.transform = `translateX(${cur.dx > 0 ? '110%' : '-110%'})`;
        setTimeout(() => { if (cur.dx > 0) { toggleDone(t); rerender(); } else deleteTask(t); }, 170);
      } else {
        cur.card.style.transition = 'transform .2s';
        cur.card.style.transform = '';
        setTimeout(() => { cur.wrap.classList.remove('swiping', 'to-done', 'to-del', 'armed'); cur.card.style.transition = ''; }, 200);
      }
    } else if (cur.mode === 'drag') {
      cur.wrap.classList.remove('dragging');
      cur.wrap.dataset.justSwiped = '1';
      setTimeout(() => delete cur.wrap.dataset.justSwiped, 50);
      localStorage.setItem('hint-swipe', '1');
      // Réattribue les ordres dans le groupe (même date) selon la position à l'écran
      const ids = [...cur.wrap.parentElement.querySelectorAll('.swipe-wrap')].filter(w => w.dataset.due === cur.wrap.dataset.due).map(w => w.dataset.id);
      ids.forEach((id, i) => { const t = state.tasks.find(x => x.id === id); if (t) t.order = i; });
      save(); rerender();
    }
  };
  main.addEventListener('pointerup', end);
  main.addEventListener('pointercancel', (e) => {
    if (s?.mode === 'drag' || s?.mode === 'swipe') return end(e);
    if (s) { clearTimeout(s.timer); s = null; }
  });
  // Bloque le défilement pendant un glisser-déposer
  main.addEventListener('touchmove', (e) => { if (s?.mode === 'drag' || s?.mode === 'swipe') e.preventDefault(); }, { passive: false });
  main.addEventListener('contextmenu', (e) => { if (e.target.closest('.swipe-wrap')) e.preventDefault(); });
}
function autoScroll(y) {
  const h = window.innerHeight;
  if (y < 90) window.scrollBy(0, -8); else if (y > h - 90) window.scrollBy(0, 8);
}

// ---------- Feuille d'édition ----------
let editing = null, fPriority = 0, fReminderOn = false, subs = [], setPrio, fDuration = null, fDeep = false, fPlan = null;
const DURS = [15, 30, 45, 60, 90, 120, 180];
const durLabel = (m) => m < 60 ? `${m} min` : `${m / 60 % 1 ? (m / 60).toFixed(1).replace('.', ',') : m / 60} h`;
function renderDur() {
  const cur = fDuration ?? P.DEFAULT_DURATION;
  $('fDur').innerHTML = DURS.map(m => `<button class="${m === cur ? 'on' : ''} ${fDuration == null && m === cur ? 'dflt' : ''}" data-dur="${m}">${durLabel(m)}</button>`).join('');
}
function renderPlanInfo() {
  const el = $('fPlanInfo');
  if (!fPlan || fPlan.day < todayIso()) { el.hidden = true; return; }
  el.hidden = false;
  const d = fDuration ?? P.DEFAULT_DURATION, [h, m] = fPlan.start.split(':').map(Number), end = P.toHM(h * 60 + m + d);
  el.innerHTML = `⏱ Planifiée ${fPlan.day === todayIso() ? "aujourd'hui" : dayLabel(fPlan.day)} · ${fPlan.start} – ${end} <button class="text-btn small" id="fUnplan">Retirer</button>`;
  $('fUnplan').onclick = () => { fPlan = null; renderPlanInfo(); };
}

function initSheet() {
  $('fDur').onclick = (e) => { const b = e.target.closest('[data-dur]'); if (!b) return; fDuration = Number(b.dataset.dur); renderDur(); renderPlanInfo(); };
  $('fDeep').onclick = () => { fDeep = !fDeep; $('fDeep').classList.toggle('on', fDeep); };
  setPrio = segment($('fPriority'), 0, (v) => { fPriority = Number(v); });
  $('fReminderToggle').onclick = () => {
    setReminder(!fReminderOn);
    if (fReminderOn && !$('fDue').value) { $('fDue').value = todayIso(); setReminder(true); }
  };
  $('fDue').onchange = $('fTime').onchange = () => setReminder(fReminderOn);
  $('saveTaskBtn').onclick = saveTask;
  $('fTitle').addEventListener('keydown', e => { if (e.key === 'Enter') saveTask(); });
  $('deleteTaskBtn').onclick = () => { if (editing) { closeSheets(); deleteTask(editing); } };
  $('fSubAdd').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addSub(); }
  });
  $('fSubAddBtn').onclick = addSub;
  $('fSubs').addEventListener('click', e => {
    const row = e.target.closest('[data-sub]'); if (!row) return;
    const s = subs.find(x => x.id === row.dataset.sub);
    if (e.target.closest('[data-sub-del]')) { subs = subs.filter(x => x !== s); renderSubs(); }
    else if (e.target.closest('[data-sub-check]')) { s.done = !s.done; renderSubs(); }
  });
  $('fSubs').addEventListener('input', e => {
    const row = e.target.closest('[data-sub]'); if (!row) return;
    const s = subs.find(x => x.id === row.dataset.sub); if (s) s.title = e.target.value;
  });
  autosize($('fNotes'));
}
function addSub() {
  const v = $('fSubAdd').value.trim(); if (!v) return;
  subs.push({ id: uid(), title: v, done: false });
  $('fSubAdd').value = ''; renderSubs(); $('fSubAdd').focus();
}
function renderSubs() {
  $('fSubs').innerHTML = subs.map(s => `
    <div class="sub-row ${s.done ? 'done' : ''}" data-sub="${s.id}">
      <button class="mini-check" data-sub-check>${s.done ? icon.check : ''}</button>
      <input class="sub-input" value="${esc(s.title)}">
      <button class="icon-btn sm" data-sub-del aria-label="Retirer">${icon.x}</button>
    </div>`).join('');
}
function setReminder(on) {
  fReminderOn = on;
  $('fReminderToggle').classList.toggle('on', on);
  $('reminderField').hidden = !on;
  $('reminderHint').textContent = on && !$('fDue').value ? 'Choisis une date d\'échéance' : (on && !$('fTime').value ? 'Sans heure : rappel à 9:00' : "Notification à l'heure choisie");
}

export function openTask(t, preset = {}) {
  editing = t || null;
  $('taskSheetTitle').textContent = t ? 'Modifier la tâche' : 'Nouvelle tâche';
  $('fTitle').value = t?.title || '';
  $('fNotes').value = t?.notes || '';
  $('fList').innerHTML = state.lists.map(l => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('') + '<option value="">Aucune liste</option>';
  $('fList').value = t ? (t.listId || '') : (state.lists.some(l => l.id === view) ? view : (state.lists[0]?.id || ''));
  const goals = state.goals.filter(g => !g.done || g.id === t?.goalId);
  $('goalField').hidden = !goals.length;
  $('fGoal').innerHTML = '<option value="">Aucun</option>' + HORIZONS.map(h => {
    const gs = goals.filter(g => g.horizon === h.id);
    return gs.length ? `<optgroup label="${h.name}">${gs.map(g => `<option value="${g.id}">${esc(g.title)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  $('fGoal').value = t?.goalId || preset.goalId || '';
  $('fDue').value = t?.due || (view === 'today' ? todayIso() : '');
  $('fTime').value = t?.dueTime || '';
  $('fReminderOffset').value = String(t?.reminder ?? 0);
  subs = (t?.subtasks || []).map(s => ({ ...s }));
  fDuration = t?.duration ?? null; fDeep = !!t?.deep; fPlan = t?.plan ? { ...t.plan } : null;
  renderDur(); $('fDeep').classList.toggle('on', fDeep); renderPlanInfo();
  renderSubs(); $('fSubAdd').value = '';
  fPriority = t?.priority || 0; setPrio(fPriority);
  setReminder(t ? t.reminder != null : false);
  $('deleteTaskBtn').hidden = !t;
  $('focusTaskBtn').hidden = !t || t.done;
  openSheet('taskSheet');
  requestAnimationFrame(() => { $('fNotes').dispatchEvent(new Event('input')); });
  if (!t) setTimeout(() => $('fTitle').focus(), 250);
}

function saveTask() {
  const title = $('fTitle').value.trim();
  if (!title) { $('fTitle').focus(); return; }
  if ($('fSubAdd').value.trim()) addSub();
  const data = {
    title, notes: $('fNotes').value.trim(), listId: $('fList').value || null,
    goalId: $('fGoal').value || null,
    due: $('fDue').value || null, dueTime: $('fDue').value ? ($('fTime').value || null) : null,
    priority: fPriority,
    reminder: fReminderOn && $('fDue').value ? Number($('fReminderOffset').value) : null,
    subtasks: subs.filter(s => s.title.trim()),
    duration: fDuration, deep: fDeep, plan: fPlan,
  };
  let t = editing;
  const prevDue = editing?.due;
  if (t) {
    if (t.due !== data.due) t.order = null;
    if (t.reminder !== data.reminder || t.due !== data.due || t.dueTime !== data.dueTime) t.snoozeUntil = null;
    Object.assign(t, data);
  } else { t = { id: uid(), done: false, createdAt: Date.now(), notifId: null, order: null, ...data }; state.tasks.push(t); }
  save(); closeSheets(); rerender();
  const when = taskReminderDate(t);
  if (when && when <= new Date()) toast('L\'heure du rappel est déjà passée');
  else if (when && !isNative) toast('Les rappels fonctionnent dans l\'appli Android');
}
