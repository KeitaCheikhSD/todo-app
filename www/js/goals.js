// Vision : objectifs court / moyen / long terme, étapes, tâches liées, carte mentale
import { state, save, uid, HORIZONS, dayLabel, relativeDays, todayIso, goalProgress } from './store.js';
import { $, esc, icon, toast, openSheet, closeSheets, segment, switchCtl, vibrate, autosize } from './ui.js';

let horizon = 'short', mode = 'list', zoom = 1, rerender = () => {}, openTaskFn = () => {};

export function renderGoalsHeader() { return mode; }

export function renderGoals(main) {
  const counts = Object.fromEntries(HORIZONS.map(h => [h.id, state.goals.filter(g => g.horizon === h.id && !g.done).length]));
  const tabs = `
    <div class="goal-top">
      <div class="seg hz-tabs" ${mode === 'map' ? 'hidden' : ''}>${HORIZONS.map(h => `<button data-hz="${h.id}" class="${horizon === h.id ? 'on' : ''}"><span class="dot" style="background:${h.color}"></span>${h.name.replace(' terme', '')}${counts[h.id] ? ` <small>${counts[h.id]}</small>` : ''}</button>`).join('')}</div>
      <div class="seg mode-tabs"><button data-mode="list" class="${mode === 'list' ? 'on' : ''}">Liste</button><button data-mode="map" class="${mode === 'map' ? 'on' : ''}">Carte</button></div>
      ${mode === 'map' ? '<div class="mm-zoom"><button data-zoom="-1" aria-label="Réduire">−</button><button data-zoom="1" aria-label="Agrandir">+</button></div>' : ''}
    </div>`;
  if (mode === 'map') { main.innerHTML = tabs + mindMap(); return `${state.goals.filter(g => !g.done).length} objectifs en cours`; }

  const hz = HORIZONS.find(h => h.id === horizon);
  const goals = state.goals.filter(g => g.horizon === horizon);
  const open = goals.filter(g => !g.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.createdAt - b.createdAt);
  const done = goals.filter(g => g.done);
  let html = tabs + `<div class="hz-hint">${hz.hint}</div>`;
  if (!goals.length) html += `<div class="empty"><div class="big">🎯</div>Aucun objectif ${hz.name.toLowerCase()}.<br>Appuie sur + pour définir où tu veux aller.</div>`;
  html += open.map(goalCard).join('');
  if (done.length) html += `<div class="section-title">Atteints (${done.length})</div>` + done.map(goalCard).join('');
  main.innerHTML = html;
  return `${open.length} objectif${open.length > 1 ? 's' : ''} en cours`;
}

function goalCard(g) {
  const p = goalProgress(g);
  const hz = HORIZONS.find(h => h.id === g.horizon);
  const late = !g.done && g.due && g.due < todayIso();
  return `
    <div class="goal ${g.done ? 'done' : ''}" data-goal="${g.id}" style="--hz:${hz.color}">
      <div class="goal-head"><div class="task-title">${g.done ? '✅ ' : ''}${esc(g.title)}</div><b>${p.pct}%</b></div>
      ${g.description ? `<div class="task-notes">${esc(g.description)}</div>` : ''}
      <div class="bar"><i style="width:${p.pct}%;background:${hz.color}"></i></div>
      <div class="meta">
        ${g.due ? `<span class="${late ? 'late' : ''}">${icon.cal}${esc(dayLabel(g.due))} · ${relativeDays(g.due)}</span>` : ''}
        ${p.total ? `<span>${icon.sub}${p.done}/${p.total}</span>` : ''}
        ${(g.reminder != null || g.review) && !g.done ? `<span>${icon.bell}${g.review === 'weekly' ? 'hebdo' : g.review === 'monthly' ? 'mensuel' : ''}</span>` : ''}
      </div>
    </div>`;
}

// ---------- Carte mentale (arbre horizontal en SVG) ----------
function mindMap() {
  const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
  const root = { label: '', kind: 'root', children: HORIZONS.map(h => ({
    label: h.name.replace(' terme', ''), kind: 'hz', color: h.color, hz: h.id,
    children: state.goals.filter(g => g.horizon === h.id && !g.done).map(g => ({
      label: trunc(g.title, 20), kind: 'goal', color: h.color, id: g.id, pct: goalProgress(g).pct,
      children: [
        ...g.steps.map(s => ({ label: trunc(s.title, 19), kind: 'step', done: s.done, color: h.color, goalId: g.id })),
        ...state.tasks.filter(t => t.goalId === g.id).map(t => ({ label: trunc(t.title, 19), kind: 'task', done: t.done, color: h.color, id: t.id })),
      ],
    })),
  })) };

  const ROW = 32, PADX = 12, CW = 6.9, GAP = 26;
  const colX = [], widths = [0, 0, 0, 0];
  const walk = (n, depth) => { n.depth = depth; n.w = depth === 0 ? 0 : Math.max(56, n.label.length * CW + PADX * 2 + (n.kind === 'goal' ? 30 : n.kind === 'step' || n.kind === 'task' ? 14 : 0)); widths[depth] = Math.max(widths[depth], n.w); (n.children || []).forEach(c => walk(c, depth + 1)); };
  walk(root, 0);
  let x = -GAP + 8; for (let d = 0; d < 4; d++) { colX[d] = x; x += widths[d] + GAP; }
  x -= GAP - 8;
  let y = 22;
  const place = (n) => {
    if (!n.children?.length) { n.y = y; y += ROW + (n.kind === 'hz' ? 8 : 0); return; }
    n.children.forEach(place);
    n.y = (n.children[0].y + n.children[n.children.length - 1].y) / 2;
    if (n.kind === 'hz') y += 14;
  };
  place(root);
  const W = x, H = y;
  const fit = Math.min(1, (Math.min(window.innerWidth, 720) - 12) / W);
  const scale = fit * zoom;

  let links = '', nodes = '';
  const draw = (n) => {
    const nx = colX[n.depth], ny = n.y;
    (n.children || []).forEach(c => {
      if (n.kind === 'root') return draw(c);
      const x1 = nx + n.w, x2 = colX[c.depth], mx = (x1 + x2) / 2;
      links += `<path d="M${x1},${ny} C${mx},${ny} ${mx},${c.y} ${x2},${c.y}" stroke="${c.color || 'var(--muted)'}" stroke-opacity=".55" stroke-width="${c.kind === 'hz' ? 2.5 : 1.6}" fill="none"/>`;
      draw(c);
    });
    if (n.kind === 'root') return;
    const h = n.kind === 'root' ? 38 : n.kind === 'hz' ? 32 : 26;
    const fill = n.kind === 'root' ? 'var(--text)' : n.kind === 'hz' ? n.color : n.kind === 'goal' ? 'var(--surface)' : 'var(--surface-2)';
    const txt = n.kind === 'root' ? 'var(--bg)' : n.kind === 'hz' ? '#fff' : 'var(--text)';
    const attr = n.kind === 'goal' ? `data-goal="${n.id}"` : n.kind === 'task' ? `data-map-task="${n.id}"` : n.kind === 'step' ? `data-goal="${n.goalId}"` : n.kind === 'hz' ? `data-hz-node="${n.hz}"` : '';
    nodes += `<g class="mm-node" ${attr} transform="translate(${nx},${ny - h / 2})">
      <rect width="${n.w}" height="${h}" rx="${h / 2}" fill="${fill}" ${n.kind === 'goal' ? `stroke="${n.color}" stroke-width="2"` : ''}/>
      ${n.kind === 'step' ? `<circle cx="13" cy="${h / 2}" r="5" fill="${n.done ? n.color : 'none'}" stroke="${n.color}" stroke-width="1.6"/>` : ''}${n.kind === 'task' ? `<rect x="8" y="${h / 2 - 5}" width="10" height="10" rx="2.5" fill="${n.done ? n.color : 'none'}" stroke="${n.color}" stroke-width="1.6"/>` : ''}
      <text x="${n.kind === 'step' || n.kind === 'task' ? 24 : PADX}" y="${h / 2 + 4.5}" font-size="${n.kind === 'root' ? 14 : 12.5}" font-weight="${n.kind === 'step' || n.kind === 'task' ? 400 : 600}" fill="${txt}" ${n.done ? 'opacity=".5" text-decoration="line-through"' : ''}>${esc(n.label)}</text>
      ${n.kind === 'goal' ? `<text x="${n.w - 10}" y="${h / 2 + 4.5}" font-size="11" text-anchor="end" fill="${n.color}" font-weight="700">${n.pct}%</text>` : ''}
    </g>`;
  };
  draw(root);
  const empty = !state.goals.some(g => !g.done);
  return `
    <div class="mm-wrap">
      <div class="mm-scroll" id="mmScroll">
        <svg width="${W * scale}" height="${H * scale}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif">${links}${nodes}</svg>
      </div>
      ${empty ? '<div class="hint center">Ajoute des objectifs pour remplir ta carte.</div>' : '<div class="hint center">Touche un objectif pour le modifier. Agrandis avec + pour lire les détails.</div>'}
    </div>`;
}

export function onGoalsClick(e) {
  const hz = e.target.closest('[data-hz]');
  if (hz) { horizon = hz.dataset.hz; return rerender(), true; }
  const m = e.target.closest('[data-mode]');
  if (m) { mode = m.dataset.mode; return rerender(), true; }
  const z = e.target.closest('[data-zoom]');
  if (z) { zoom = Math.min(2.5, Math.max(1, zoom + Number(z.dataset.zoom) * 0.25)); return rerender(), true; }
  const hn = e.target.closest('[data-hz-node]');
  if (hn) { horizon = hn.dataset.hzNode; mode = 'list'; return rerender(), true; }
  const mt = e.target.closest('[data-map-task]');
  if (mt) { const t = state.tasks.find(x => x.id === mt.dataset.mapTask); if (t) openTaskFn(t); return true; }
  const g = e.target.closest('[data-goal]');
  if (g) { const goal = state.goals.find(x => x.id === g.dataset.goal); if (goal) openGoal(goal); return true; }
  return false;
}

// ---------- Feuille d'édition ----------
let editing = null, f = {}, steps = [], setHz;
export function initGoals(render, openTask) {
  rerender = render; openTaskFn = openTask;
  setHz = segment($('gHorizon'), 'short', (v) => { f.horizon = v; });
  $('saveGoalBtn').onclick = saveGoal;
  $('deleteGoalBtn').onclick = () => {
    if (!editing) return;
    const g = editing, idx = state.goals.indexOf(g);
    state.goals.splice(idx, 1);
    const linked = state.tasks.filter(t => t.goalId === g.id); linked.forEach(t => t.goalId = null);
    save(); closeSheets(); rerender();
    toast('Objectif supprimé', 'Annuler', () => { state.goals.splice(idx, 0, g); linked.forEach(t => t.goalId = g.id); save(); rerender(); });
  };
  $('gDoneBtn').onclick = () => { if (!editing) return; editing.done = !editing.done; editing.doneAt = editing.done ? Date.now() : null; save(); closeSheets(); rerender(); if (editing.done) { vibrate(40); toast('🎉 Objectif atteint, bravo !'); } };
  $('gStepAdd').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } });
  $('gStepAddBtn').onclick = addStep;
  $('gSteps').addEventListener('click', e => {
    const row = e.target.closest('[data-sub]'); if (!row) return;
    const s = steps.find(x => x.id === row.dataset.sub);
    if (e.target.closest('[data-sub-del]')) steps = steps.filter(x => x !== s);
    else if (e.target.closest('[data-sub-check]')) s.done = !s.done;
    renderSteps();
  });
  $('gSteps').addEventListener('input', e => { const row = e.target.closest('[data-sub]'); const s = row && steps.find(x => x.id === row.dataset.sub); if (s) s.title = e.target.value; });
  $('gLinked').addEventListener('click', e => {
    const b = e.target.closest('[data-linked]'); if (!b) return;
    const t = state.tasks.find(x => x.id === b.dataset.linked);
    if (t && saveGoal(true)) { closeSheets(); rerender(); setTimeout(() => openTaskFn(t), 220); }
  });
  $('gAddTask').onclick = () => { const id = saveGoal(true); if (id) { closeSheets(); rerender(); setTimeout(() => openTaskFn(null, { goalId: id }), 220); } };
  autosize($('gDesc'));
}
function addStep() {
  const v = $('gStepAdd').value.trim(); if (!v) return;
  steps.push({ id: uid(), title: v, done: false }); $('gStepAdd').value = ''; renderSteps(); $('gStepAdd').focus();
}
function renderSteps() {
  $('gSteps').innerHTML = steps.map(s => `
    <div class="sub-row ${s.done ? 'done' : ''}" data-sub="${s.id}">
      <button class="mini-check" data-sub-check>${s.done ? icon.check : ''}</button>
      <input class="sub-input" value="${esc(s.title)}">
      <button class="icon-btn sm" data-sub-del aria-label="Retirer">${icon.x}</button>
    </div>`).join('');
}
export function openGoal(g) {
  editing = g || null;
  f = { horizon: g?.horizon || horizon };
  $('goalSheetTitle').textContent = g ? 'Objectif' : 'Nouvel objectif';
  $('gTitle').value = g?.title || '';
  $('gDesc').value = g?.description || '';
  setHz(f.horizon);
  $('gDue').value = g?.due || '';
  $('gReminder').value = g?.reminder == null ? '' : String(g.reminder);
  $('gReview').value = g?.review || '';
  steps = (g?.steps || []).map(s => ({ ...s })); renderSteps(); $('gStepAdd').value = '';
  const linked = g ? state.tasks.filter(t => t.goalId === g.id) : [];
  $('gLinked').innerHTML = linked.map(t => `<button class="linked ${t.done ? 'done' : ''}" data-linked="${t.id}"><span class="mini-check">${t.done ? icon.check : ''}</span>${esc(t.title)}${t.due ? `<small>${esc(dayLabel(t.due))}</small>` : ''}</button>`).join('');
  $('gDoneBtn').hidden = !g; $('gDoneBtn').textContent = g?.done ? 'Rouvrir l\'objectif' : '🎉 Objectif atteint';
  $('deleteGoalBtn').hidden = !g;
  openSheet('goalSheet');
  requestAnimationFrame(() => $('gDesc').dispatchEvent(new Event('input')));
  if (!g) setTimeout(() => $('gTitle').focus(), 250);
}
function saveGoal(keepOpen) {
  const title = $('gTitle').value.trim();
  if (!title) { $('gTitle').focus(); return null; }
  if ($('gStepAdd').value.trim()) addStep();
  const data = {
    title, description: $('gDesc').value.trim(), horizon: f.horizon,
    due: $('gDue').value || null,
    reminder: $('gReminder').value === '' || !$('gDue').value ? null : Number($('gReminder').value),
    review: $('gReview').value || null,
    steps: steps.filter(s => s.title.trim()),
  };
  if (editing) Object.assign(editing, data);
  else { editing = { id: uid(), createdAt: Date.now(), done: false, ...data }; state.goals.push(editing); }
  horizon = data.horizon;
  save();
  if (keepOpen !== true) { closeSheets(); rerender(); }
  return editing.id;
}
