// Vision : objectifs court / moyen / long terme en cascade, objectifs chiffrés, étapes,
// tâches et routines liées, carte mentale
import { state, save, uid, HORIZONS, dayLabel, relativeDays, todayIso, goalProgress, goalRegularity, metricPct, routineRate } from './store.js';
import { $, esc, icon, toast, openSheet, closeSheets, segment, vibrate, autosize } from './ui.js';
import { toTrash, restore } from './trash.js';
import { freqLabel } from './routines.js';
import { typeChips, durOptions, momentOptions, freqOptions } from './ritual.js';

let horizon = 'short', mode = 'list', zoom = 1, rerender = () => {}, openTaskFn = () => {}, openRoutineFn = () => {};
const HZ_RANK = { long: 0, mid: 1, short: 2 };
const hzOf = (id) => HORIZONS.find(h => h.id === id) || HORIZONS[0];
const parentOf = (g) => g.parentId ? state.goals.find(x => x.id === g.parentId) : null;

export function renderGoals(main) {
  const counts = Object.fromEntries(HORIZONS.map(h => [h.id, state.goals.filter(g => g.horizon === h.id && !g.done).length]));
  const tabs = `
    <div class="goal-top">
      <div class="seg hz-tabs" ${mode === 'map' ? 'hidden' : ''}>${HORIZONS.map(h => `<button data-hz="${h.id}" class="${horizon === h.id ? 'on' : ''}"><span class="dot" style="background:${h.color}"></span>${h.name.replace(' terme', '')}${counts[h.id] ? ` <small>${counts[h.id]}</small>` : ''}</button>`).join('')}</div>
      <div class="seg mode-tabs"><button data-mode="list" class="${mode === 'list' ? 'on' : ''}">Liste</button><button data-mode="map" class="${mode === 'map' ? 'on' : ''}">Carte</button></div>
      ${mode === 'map' ? '<div class="mm-zoom"><button data-zoom="-1" aria-label="Réduire">−</button><button data-zoom="1" aria-label="Agrandir">+</button></div>' : ''}
    </div>`;
  if (mode === 'map') { main.innerHTML = tabs + mindMap(); return `${state.goals.filter(g => !g.done).length} objectifs en cours`; }

  const hz = hzOf(horizon);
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

// Petit graphique d'évolution d'un objectif chiffré
function sparkline(m, color) {
  const pts = [...(m.history || [])];
  if (pts.length < 2) return '';
  const vals = pts.map(p => p.v).concat([m.start, m.target]);
  const min = Math.min(...vals), max = Math.max(...vals), W = 120, H = 28;
  const x = (i) => i / (pts.length - 1) * W, y = (v) => H - 2 - (max === min ? 0.5 : (v - min) / (max - min)) * (H - 4);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><line x1="0" x2="${W}" y1="${y(m.target)}" y2="${y(m.target)}" stroke="${color}" stroke-opacity=".35" stroke-dasharray="3 3"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(pts.length - 1)}" cy="${y(pts[pts.length - 1].v)}" r="3" fill="${color}"/></svg>`;
}
const fmtNum = (v) => v == null ? '–' : Number.isInteger(v) ? v.toLocaleString('fr-FR') : v.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

function goalCard(g) {
  const p = goalProgress(g), hz = hzOf(g.horizon), reg = goalRegularity(g), parent = parentOf(g);
  const late = !g.done && g.due && g.due < todayIso();
  const m = g.metric;
  return `
    <div class="goal ${g.done ? 'done' : ''}" data-goal="${g.id}" style="--hz:${hz.color}">
      ${parent ? `<div class="goal-parent">↳ ${esc(parent.title)}</div>` : ''}
      <div class="goal-head"><div class="task-title">${g.done ? '✅ ' : ''}${esc(g.title)}</div><b>${p.pct}%</b></div>
      ${g.description ? `<div class="task-notes">${esc(g.description)}</div>` : ''}
      ${m ? `<div class="metric-row"><span class="metric-val"><b>${fmtNum(m.current ?? m.start)}</b> / ${fmtNum(m.target)} ${esc(m.unit || '')}</span>${sparkline(m, hz.color)}</div>` : ''}
      <div class="bar"><i style="width:${p.pct}%;background:${hz.color}"></i></div>
      <div class="meta">
        ${g.due ? `<span class="${late ? 'late' : ''}">${icon.cal}${esc(dayLabel(g.due))} · ${relativeDays(g.due)}</span>` : ''}
        ${p.total ? `<span>${icon.sub}${p.done}/${p.total}</span>` : ''}
        ${p.children ? `<span>🎯 ${p.children} sous-objectif${p.children > 1 ? 's' : ''}</span>` : ''}
        ${reg ? `<span>🔁 ${reg.pct == null ? reg.count + ' routine' + (reg.count > 1 ? 's' : '') : 'régularité ' + reg.pct + ' %'}</span>` : ''}
        ${(g.reminder != null || g.review) && !g.done ? `<span>${icon.bell}${g.review === 'weekly' ? 'hebdo' : g.review === 'monthly' ? 'mensuel' : ''}</span>` : ''}
      </div>
    </div>`;
}

// ---------- Carte mentale (arbre horizontal en SVG) ----------
function mindMap() {
  const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
  const goalNode = (g, depth = 0) => {
    const h = hzOf(g.horizon);
    return {
      label: trunc(g.title, 20), kind: 'goal', color: h.color, id: g.id, pct: goalProgress(g).pct,
      children: [
        ...(depth < 3 ? state.goals.filter(c => c.parentId === g.id && !c.done).map(c => goalNode(c, depth + 1)) : []),
        ...state.routines.filter(r => r.goalId === g.id).map(r => ({ label: trunc(r.title, 19), kind: 'routine', color: h.color, id: r.id })),
        ...g.steps.map(s => ({ label: trunc(s.title, 19), kind: 'step', done: s.done, color: h.color, goalId: g.id })),
        ...state.tasks.filter(t => t.goalId === g.id).map(t => ({ label: trunc(t.title, 19), kind: 'task', done: t.done, color: h.color, id: t.id })),
      ],
    };
  };
  // Un objectif rattaché à un parent apparaît sous son parent, pas sous son horizon
  const isChild = (g) => { const p = parentOf(g); return p && !p.done; };
  const root = { label: '', kind: 'root', children: HORIZONS.map(h => ({
    label: h.name.replace(' terme', ''), kind: 'hz', color: h.color, hz: h.id,
    children: state.goals.filter(g => g.horizon === h.id && !g.done && !isChild(g)).map(g => goalNode(g)),
  })) };

  const ROW = 32, PADX = 12, CW = 6.9, GAP = 26;
  const widths = [];
  const walk = (n, depth) => {
    n.depth = depth;
    n.w = depth === 0 ? 0 : Math.max(56, n.label.length * CW + PADX * 2 + (n.kind === 'goal' ? 30 : n.kind === 'hz' ? 0 : 14));
    widths[depth] = Math.max(widths[depth] || 0, n.w);
    (n.children || []).forEach(c => walk(c, depth + 1));
  };
  walk(root, 0);
  const colX = []; let x = -GAP + 8;
  for (let d = 0; d < widths.length; d++) { colX[d] = x; x += widths[d] + GAP; }
  x -= GAP - 8;
  let y = 22;
  const place = (n) => {
    if (!n.children?.length) { n.y = y; y += ROW + (n.kind === 'hz' ? 8 : 0); return; }
    n.children.forEach(place);
    n.y = (n.children[0].y + n.children[n.children.length - 1].y) / 2;
    if (n.kind === 'hz') y += 14;
  };
  place(root);
  const W = Math.max(x, 200), H = y;
  const fit = Math.min(1, (Math.min(window.innerWidth, 720) - 12) / W);
  const scale = fit * zoom;

  let links = '', nodes = '';
  const draw = (n) => {
    const nx = colX[n.depth], ny = n.y;
    (n.children || []).forEach(c => {
      if (n.kind === 'root') return draw(c);
      const x1 = nx + n.w, x2 = colX[c.depth], mx = (x1 + x2) / 2;
      links += `<path d="M${x1},${ny} C${mx},${ny} ${mx},${c.y} ${x2},${c.y}" stroke="${c.color || 'var(--muted)'}" stroke-opacity=".55" stroke-width="${c.kind === 'hz' || c.kind === 'goal' ? 2.2 : 1.5}" fill="none" ${c.kind === 'routine' ? 'stroke-dasharray="4 3"' : ''}/>`;
      draw(c);
    });
    if (n.kind === 'root') return;
    const h = n.kind === 'hz' ? 32 : 26;
    const leaf = n.kind === 'step' || n.kind === 'task' || n.kind === 'routine';
    const fill = n.kind === 'hz' ? n.color : n.kind === 'goal' ? 'var(--surface)' : 'var(--surface-2)';
    const txt = n.kind === 'hz' ? '#fff' : 'var(--text)';
    const attr = n.kind === 'goal' ? `data-goal="${n.id}"` : n.kind === 'task' ? `data-map-task="${n.id}"` : n.kind === 'routine' ? `data-map-routine="${n.id}"` : n.kind === 'step' ? `data-goal="${n.goalId}"` : `data-hz-node="${n.hz}"`;
    const mark = n.kind === 'step' ? `<circle cx="13" cy="${h / 2}" r="5" fill="${n.done ? n.color : 'none'}" stroke="${n.color}" stroke-width="1.6"/>`
      : n.kind === 'task' ? `<rect x="8" y="${h / 2 - 5}" width="10" height="10" rx="2.5" fill="${n.done ? n.color : 'none'}" stroke="${n.color}" stroke-width="1.6"/>`
      : n.kind === 'routine' ? `<text x="7" y="${h / 2 + 4.5}" font-size="11" fill="${n.color}">↻</text>` : '';
    nodes += `<g class="mm-node" ${attr} transform="translate(${nx},${ny - h / 2})">
      <rect width="${n.w}" height="${h}" rx="${h / 2}" fill="${fill}" ${n.kind === 'goal' ? `stroke="${n.color}" stroke-width="2"` : ''}/>
      ${mark}
      <text x="${leaf ? 24 : PADX}" y="${h / 2 + 4.5}" font-size="12.5" font-weight="${leaf ? 400 : 600}" fill="${txt}" ${n.done ? 'opacity=".5" text-decoration="line-through"' : ''}>${esc(n.label)}</text>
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
      ${empty ? '<div class="hint center">Ajoute des objectifs pour remplir ta carte.</div>' : '<div class="hint center">○ étape · □ tâche · ↻ routine. Touche un élément pour l\'ouvrir, + pour agrandir.</div>'}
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
  const mr = e.target.closest('[data-map-routine]');
  if (mr) { const r = state.routines.find(x => x.id === mr.dataset.mapRoutine); if (r) openRoutineFn(r); return true; }
  const g = e.target.closest('[data-goal]');
  if (g) { const goal = state.goals.find(x => x.id === g.dataset.goal); if (goal) openGoal(goal); return true; }
  return false;
}

// ---------- Feuille d'édition ----------
let editing = null, f = {}, steps = [], setHz, metricOn = false, history = [], rtOn = false, slots = [];
// Créneaux du rituel du soir pour cet objectif
function renderSlots() {
  $('gRtOn').classList.toggle('on', rtOn);
  $('gRtBody').hidden = !rtOn;
  $('gRtSlots').innerHTML = slots.map((sl, i) => `
    <div class="slot" data-slot-i="${i}">
      <div class="slot-head"><b>Créneau ${i + 1}</b><button class="icon-btn sm" data-sl-del="${i}" aria-label="Retirer">${icon.x}</button></div>
      ${typeChips(sl.types, `data-sl-type="${i}" data-k`)}
      <div class="row mt"><div><label>Durée</label><select class="input" data-sl-dur="${i}">${durOptions(sl.minutes)}</select></div><div><label>Quand</label><select class="input" data-sl-moment="${i}">${momentOptions(sl.moment)}</select></div></div>
      ${sl.moment === 'time' ? `<div class="mt"><label>Heure</label><input class="input" type="time" data-sl-time="${i}" value="${sl.time || '19:00'}"></div>` : ''}
      <div class="mt"><label>Fréquence</label><select class="input" data-sl-freq="${i}">${freqOptions(sl.freq)}</select></div>
      <input class="input mt" data-sl-label="${i}" placeholder="Titre de la proposition (facultatif)" value="${esc(sl.label || '')}">
    </div>`).join('') || '<div class="hint">Ajoute un créneau : quels jours, combien de temps, à quel moment.</div>';
}
export function initGoals(render, openTask, openRoutine) {
  rerender = render; openTaskFn = openTask; openRoutineFn = openRoutine || (() => {});
  setHz = segment($('gHorizon'), 'short', (v) => { f.horizon = v; fillParents(); });
  $('saveGoalBtn').onclick = saveGoal;
  $('deleteGoalBtn').onclick = () => {
    if (!editing) return;
    const g = editing;
    state.goals = state.goals.filter(x => x !== g);
    const tasks = state.tasks.filter(t => t.goalId === g.id).map(t => (t.goalId = null, t.id));
    const routines = state.routines.filter(r => r.goalId === g.id).map(r => (r.goalId = null, r.id));
    const children = state.goals.filter(c => c.parentId === g.id).map(c => (c.parentId = null, c.id));
    const entry = toTrash('goal', g, { tasks, routines, children });
    save(); closeSheets(); rerender();
    toast('Objectif mis à la corbeille', 'Annuler', () => { restore(entry, true); rerender(); });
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
  const goTo = (fn) => { if (saveGoal(true)) { closeSheets(); rerender(); setTimeout(fn, 220); } };
  $('gLinked').addEventListener('click', e => {
    const b = e.target.closest('[data-linked]');
    if (b) { const t = state.tasks.find(x => x.id === b.dataset.linked); if (t) goTo(() => openTaskFn(t)); return; }
    const r = e.target.closest('[data-linked-routine]');
    if (r) { const rt = state.routines.find(x => x.id === r.dataset.linkedRoutine); if (rt) goTo(() => openRoutineFn(rt)); }
  });
  $('gAddTask').onclick = () => { const id = saveGoal(true); if (id) goTo(() => openTaskFn(null, { goalId: id })); };
  $('gAddRoutine').onclick = () => { const id = saveGoal(true); if (id) goTo(() => openRoutineFn(null, { goalId: id })); };
  $('gMetricToggle').onclick = () => { metricOn = !metricOn; syncMetric(); if (metricOn) setTimeout(() => $('gUnit').focus(), 50); };
  $('gMetricUpdate').onclick = () => {
    const v = parseFloat(String($('gMetricNew').value).replace(',', '.'));
    if (isNaN(v)) return $('gMetricNew').focus();
    history.push({ d: todayIso(), v }); $('gCurrent').value = v; $('gMetricNew').value = '';
    renderHistory(); toast('Valeur enregistrée');
  };
  autosize($('gDesc'));
  $('gRtOn').onclick = () => { rtOn = !rtOn; if (rtOn && !slots.length) slots.push({ types: ['eni', 'weekend'], minutes: 30, moment: 'evening', time: '19:30', freq: 'each' }); renderSlots(); };
  $('gRtAdd').onclick = () => { slots.push({ types: ['weekend'], minutes: 30, moment: 'morning', time: '10:00', freq: 'w1' }); renderSlots(); };
  const box = $('gRtSlots');
  box.onclick = (e) => {
    const d = e.target.closest('[data-sl-del]'); if (d) { slots.splice(+d.dataset.slDel, 1); renderSlots(); return; }
    const t = e.target.closest('[data-sl-type]');
    if (t) { const sl = slots[+t.dataset.slType], k = t.getAttribute('data-k'); sl.types = sl.types.includes(k) ? sl.types.filter(x => x !== k) : [...sl.types, k]; renderSlots(); }
  };
  box.onchange = (e) => {
    const el = e.target, i = +(el.dataset.slDur ?? el.dataset.slMoment ?? el.dataset.slTime ?? el.dataset.slFreq ?? el.dataset.slLabel);
    if (isNaN(i)) return;
    const sl = slots[i];
    if ('slDur' in el.dataset) sl.minutes = Number(el.value);
    if ('slMoment' in el.dataset) { sl.moment = el.value; renderSlots(); }
    if ('slTime' in el.dataset) sl.time = el.value;
    if ('slFreq' in el.dataset) sl.freq = el.value;
    if ('slLabel' in el.dataset) sl.label = el.value.trim();
  };
}
function syncMetric() {
  $('gMetricToggle').classList.toggle('on', metricOn);
  $('gMetricFields').hidden = !metricOn;
}
function renderHistory() {
  const h = history.slice(-5).reverse();
  $('gHistory').innerHTML = h.length ? h.map(p => `<span>${new Date(p.d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} : <b>${fmtNum(p.v)}</b></span>`).join('') : '';
}
function fillParents() {
  const rank = HZ_RANK[f.horizon];
  const desc = new Set(); // évite les cycles : on exclut l'objectif lui-même et ses descendants
  const collect = (id) => state.goals.filter(c => c.parentId === id).forEach(c => { if (!desc.has(c.id)) { desc.add(c.id); collect(c.id); } });
  if (editing) { desc.add(editing.id); collect(editing.id); }
  const options = state.goals.filter(g => !g.done && !desc.has(g.id) && HZ_RANK[g.horizon] <= rank)
    .sort((a, b) => HZ_RANK[a.horizon] - HZ_RANK[b.horizon]);
  $('gParentField').hidden = !options.length;
  const cur = $('gParent').value || editing?.parentId || f.parentId || '';
  $('gParent').innerHTML = '<option value="">Aucun (objectif principal)</option>' + HORIZONS.map(h => {
    const gs = options.filter(g => g.horizon === h.id);
    return gs.length ? `<optgroup label="${h.name}">${gs.map(g => `<option value="${g.id}">${esc(g.title)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  $('gParent').value = options.some(o => o.id === cur) ? cur : '';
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
export function openGoal(g, preset = {}) {
  editing = g || null;
  f = { horizon: g?.horizon || preset.horizon || horizon, parentId: preset.parentId };
  $('goalSheetTitle').textContent = g ? 'Objectif' : 'Nouvel objectif';
  $('gTitle').value = g?.title || '';
  $('gDesc').value = g?.description || '';
  setHz(f.horizon);
  $('gParent').value = '';
  fillParents();
  $('gDue').value = g?.due || '';
  $('gReminder').value = g?.reminder == null ? '' : String(g.reminder);
  $('gReview').value = g?.review || '';
  const m = g?.metric;
  metricOn = !!m; history = (m?.history || []).map(p => ({ ...p }));
  $('gUnit').value = m?.unit || ''; $('gStart').value = m?.start ?? ''; $('gTarget').value = m?.target ?? ''; $('gCurrent').value = m?.current ?? ''; $('gMetricNew').value = '';
  syncMetric(); renderHistory();
  steps = (g?.steps || []).map(s => ({ ...s })); renderSteps(); $('gStepAdd').value = '';
  rtOn = !!g?.ritual?.on; slots = (g?.ritual?.slots || []).map(x => ({ ...x, types: [...x.types] })); renderSlots();
  const linked = g ? state.tasks.filter(t => t.goalId === g.id) : [];
  const routines = g ? state.routines.filter(r => r.goalId === g.id) : [];
  $('gLinked').innerHTML = routines.map(r => { const rate = routineRate(r); return `<button class="linked" data-linked-routine="${r.id}"><span class="mini-ico">↻</span>${esc(r.title)}<small>${esc(freqLabel(r))}${rate.pct != null ? ' · ' + rate.pct + ' %' : ''}</small></button>`; }).join('')
    + linked.map(t => `<button class="linked ${t.done ? 'done' : ''}" data-linked="${t.id}"><span class="mini-check">${t.done ? icon.check : ''}</span>${esc(t.title)}${t.due ? `<small>${esc(dayLabel(t.due))}</small>` : ''}</button>`).join('');
  const children = g ? state.goals.filter(c => c.parentId === g.id) : [];
  $('gChildren').innerHTML = children.length ? `<label>Sous-objectifs</label>` + children.map(c => `<div class="linked">🎯 ${esc(c.title)}<small>${hzOf(c.horizon).name} · ${goalProgress(c).pct} %</small></div>`).join('') : '';
  $('gDoneBtn').hidden = !g; $('gDoneBtn').textContent = g?.done ? 'Rouvrir l\'objectif' : '🎉 Objectif atteint';
  $('deleteGoalBtn').hidden = !g;
  openSheet('goalSheet');
  requestAnimationFrame(() => $('gDesc').dispatchEvent(new Event('input')));
  if (!g) setTimeout(() => $('gTitle').focus(), 250);
}
const num = (id) => { const v = parseFloat(String($(id).value).replace(',', '.')); return isNaN(v) ? null : v; };
function saveGoal(keepOpen) {
  const title = $('gTitle').value.trim();
  if (!title) { $('gTitle').focus(); return null; }
  if ($('gStepAdd').value.trim()) addStep();
  let metric = null;
  if (metricOn) {
    const start = num('gStart'), target = num('gTarget');
    if (start == null || target == null) { toast('Indique une valeur de départ et une cible'); $('gStart').focus(); return null; }
    const current = num('gCurrent');
    const last = history[history.length - 1];
    if (current != null && (!last || last.v !== current)) history.push({ d: todayIso(), v: current });
    if (!history.length) history.push({ d: todayIso(), v: start });
    metric = { unit: $('gUnit').value.trim(), start, target, current: current ?? history[history.length - 1].v, history: history.slice(-60) };
  }
  const data = {
    title, description: $('gDesc').value.trim(), horizon: f.horizon,
    parentId: $('gParent').value || null,
    due: $('gDue').value || null,
    reminder: $('gReminder').value === '' || !$('gDue').value ? null : Number($('gReminder').value),
    review: $('gReview').value || null,
    steps: steps.filter(s => s.title.trim()),
    metric,
    ritual: { on: rtOn && slots.some(x => x.types.length), slots: slots.filter(x => x.types.length) },
  };
  if (editing) Object.assign(editing, data);
  else { editing = { id: uid(), createdAt: Date.now(), done: false, ...data }; state.goals.push(editing); }
  horizon = data.horizon;
  const pct = metricPct(metric);
  save();
  if (keepOpen !== true) { closeSheets(); rerender(); if (pct === 100 && !editing.done) toast('🎯 Cible atteinte ! Marque l\'objectif comme atteint'); }
  return editing.id;
}
