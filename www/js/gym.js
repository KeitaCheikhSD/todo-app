// Section Salle : noter ses charges pendant la séance, retrouver la dernière fois, repos, records, courbes.
// L'appli ne propose pas de séance et ne change jamais une charge toute seule.
import { state, save, uid, todayIso, isoDay, addDays } from './store.js';
import { $, esc, toast, vibrate, openSheet, closeSheets } from './ui.js';

let tab = 'session', rerender = () => {}, sheetCtx = null, search = '';

// ---------- Données ----------
export const gs = () => {
  const g = (state.gym ||= {});
  g.exercises ||= []; g.templates ||= []; g.sessions ||= []; g.body ||= [];
  g.active ??= null; g.rest ??= null;
  return g;
};
const exById = (id) => gs().exercises.find(e => e.id === id);
const activeSession = () => { const g = gs(); return g.sessions.find(s => s.id === g.active) || null; };
const fmt = (n) => n == null || n === '' ? '–' : String(Math.round(n * 100) / 100).replace('.', ',');
const e1rm = (w, r) => (w > 0 && r > 0) ? w * (1 + r / 30) : 0; // formule d'Epley
const dLabel = (iso) => new Date(iso + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

// Dernière séance terminée où l'exercice a des séries faites
function lastFor(exId, excludeId) {
  const ss = gs().sessions;
  for (let i = ss.length - 1; i >= 0; i--) {
    const s = ss[i]; if (s.id === excludeId || !s.end) continue;
    const it = s.items.find(x => x.exId === exId && x.sets.some(t => t.done));
    if (it) return { session: s, sets: it.sets.filter(t => t.done) };
  }
  return null;
}
// Records : meilleure charge (puis répétitions) et meilleur 1RM estimé, sans compter une série donnée
function records(exId, skip) {
  let bw = null, be = 0;
  for (const s of gs().sessions) for (const it of s.items) if (it.exId === exId) for (const t of it.sets) {
    if (!t.done || t === skip) continue;
    if (!bw || t.w > bw.w || (t.w === bw.w && t.r > bw.r)) bw = { w: t.w, r: t.r, d: s.date };
    be = Math.max(be, e1rm(t.w, t.r));
  }
  return { bestW: bw, bestE: be };
}
// « Tu peux monter » : toutes les séries de la dernière fois au haut de la fourchette
function canIncrease(ex, last) {
  return !!last && last.sets.length > 0 && last.sets.every(t => t.r >= (ex.max || 12));
}
const summarize = (sets) => {
  if (!sets.length) return '';
  const same = sets.every(t => t.w === sets[0].w && t.r === sets[0].r);
  return same ? `${sets.length} × ${sets[0].r} à ${fmt(sets[0].w)} kg` : sets.map(t => `${fmt(t.w)}×${t.r}`).join(' · ');
};
// Séries pré-remplies avec la dernière fois
function prefill(exId) {
  const ex = exById(exId), last = lastFor(exId);
  if (last) return last.sets.map(t => ({ w: t.w, r: t.r, done: false }));
  return Array.from({ length: 3 }, () => ({ w: 0, r: ex?.min || 8, done: false }));
}

// ---------- Séance ----------
function startSession(exIds = [], name = '') {
  const g = gs();
  const s = { id: uid(), date: todayIso(), start: Date.now(), end: null, name, items: exIds.filter(exById).map(exId => ({ exId, sets: prefill(exId) })) };
  g.sessions.push(s); g.active = s.id; save(); tab = 'session'; rerender(); window.scrollTo({ top: 0 });
}
function addExercise(exId) {
  const s = activeSession(); if (!s) return startSession([exId]);
  if (s.items.some(i => i.exId === exId)) return toast('Déjà dans la séance');
  s.items.push({ exId, sets: prefill(exId) }); save(); rerender();
  setTimeout(() => document.querySelector(`[data-item="${s.items.length - 1}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
}
function finishSession() {
  const g = gs(), s = activeSession(); if (!s) return;
  s.items = s.items.map(i => ({ ...i, sets: i.sets.filter(t => t.done) })).filter(i => i.sets.length);
  g.active = null; g.rest = null;
  if (!s.items.length) { g.sessions = g.sessions.filter(x => x !== s); save(); rerender(); return toast('Séance vide : rien n\'a été enregistré'); }
  s.end = Date.now();
  const prs = s.items.reduce((a, i) => a + i.sets.filter(t => t.pr).length, 0), sets = s.items.reduce((a, i) => a + i.sets.length, 0);
  save(); rerender(); window.scrollTo({ top: 0 });
  toast(`Séance enregistrée : ${sets} séries${prs ? ` · 🏆 ${prs} record${prs > 1 ? 's' : ''}` : ''}`);
}
function toggleSet(ii, si) {
  const s = activeSession(), it = s?.items[ii], t = it?.sets[si]; if (!t) return;
  t.done = !t.done;
  if (t.done) {
    const prev = records(it.exId, t).bestW;
    t.pr = !!prev && (t.w > prev.w || (t.w === prev.w && t.r > prev.r));
    if (t.pr) { toast(`🏆 Nouveau record : ${fmt(t.w)} kg × ${t.r}`); vibrate([30, 60, 30]); } else vibrate(15);
    startRest(exById(it.exId));
  } else { t.pr = false; }
  save(); rerender();
}

// ---------- Repos ----------
function startRest(ex) {
  const sec = ex?.rest || 90;
  gs().rest = { endsAt: Date.now() + sec * 1000, total: sec, label: ex?.name || '' };
}
function restLeft() { const r = gs().rest; return r ? Math.max(0, Math.ceil((r.endsAt - Date.now()) / 1000)) : 0; }
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
let audioCtx = null;
function beep() {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.35].forEach(dt => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.25, audioCtx.currentTime + dt); g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dt + 0.25);
      o.connect(g).connect(audioCtx.destination); o.start(audioCtx.currentTime + dt); o.stop(audioCtx.currentTime + dt + 0.3);
    });
  } catch {}
}
setInterval(() => {
  const g = state.gym; if (!g) return;
  if (g.rest) {
    const left = restLeft();
    const el = $('gRestTime'); if (el) el.textContent = mmss(left);
    const bar = $('gRestBar'); if (bar) bar.style.width = `${100 - left / (g.rest.total || 90) * 100}%`;
    if (left <= 0) { g.rest = null; save(); vibrate([300, 150, 300]); if (document.visibilityState === 'visible') { beep(); toast('⏱ Repos terminé'); } if (document.activeElement?.matches?.('input')) document.querySelector('.g-rest')?.remove(); else rerender(); }
  }
  const s = g.active && g.sessions?.find(x => x.id === g.active);
  const el = $('gElapsed'); if (el && s) el.textContent = mmss(Math.floor((Date.now() - s.start) / 1000));
}, 1000);

// ---------- Courbes ----------
function lineChart(pts, { w = 320, h = 110, color = 'var(--accent)', unit = '' } = {}) {
  if (pts.length < 2) return `<div class="hint">${pts.length ? 'Encore une séance pour voir la courbe.' : 'Pas encore de données.'}</div>`;
  const ys = pts.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const pad = 14, X = (i) => pad + i * (w - 2 * pad) / (pts.length - 1), Y = (v) => h - 18 - (v - lo) / span * (h - 36);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
  return `<svg class="g-chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${pts.map((p, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3" fill="${color}"/>`).join('')}
    <text x="${pad}" y="${h - 3}" class="g-ax">${esc(pts[0].x)}</text><text x="${w - pad}" y="${h - 3}" text-anchor="end" class="g-ax">${esc(pts[pts.length - 1].x)}</text>
    <text x="${w - pad}" y="11" text-anchor="end" class="g-ax">max ${fmt(hi)}${unit}</text>
  </svg>`;
}
function exSeries(exId) {
  const out = [];
  for (const s of gs().sessions) {
    if (!s.end) continue;
    const it = s.items.find(i => i.exId === exId); if (!it) continue;
    const best = Math.max(0, ...it.sets.filter(t => t.done).map(t => e1rm(t.w, t.r)));
    if (best) out.push({ x: new Date(s.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), y: Math.round(best * 10) / 10 });
  }
  return out.slice(-20);
}

// ---------- Rendu ----------
export function renderSalle(main) {
  const s = activeSession();
  const tabs = `<div class="seg g-tabs">${[['session', s ? '🏋️ Séance en cours' : '🏋️ Séance'], ['ex', '📋 Exercices'], ['prog', '📈 Progrès']].map(([k, n]) => `<button data-g-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  let body = tab === 'session' ? (s ? renderActive(s) : renderHome()) : tab === 'ex' ? renderExercises() : renderProgress();
  main.innerHTML = `<div id="gymRoot">${tabs}${body}</div>${restBanner()}`;
  const root = $('gymRoot');
  root.addEventListener('change', onInput);
  root.addEventListener('focusin', (e) => { if (e.target.matches('[data-g-in]')) e.target.select?.(); });
  return s ? `Séance · ${s.items.length} exercice${s.items.length > 1 ? 's' : ''}` : { session: 'Tes séances', ex: `${gs().exercises.length} exercices`, prog: 'Records et courbes' }[tab];
}
function restBanner() {
  const r = gs().rest; if (!r) return '';
  const left = restLeft();
  return `<div class="g-rest"><div class="g-rest-bar"><i id="gRestBar" style="width:${100 - left / (r.total || 90) * 100}%"></i></div>
    <span>⏱ Repos</span><b id="gRestTime">${mmss(left)}</b>
    <button data-g-rest="-15">−15</button><button data-g-rest="15">+15</button><button data-g-rest="skip">Passer</button></div>`;
}

function renderHome() {
  const g = gs(), hist = g.sessions.filter(s => s.end).slice(-12).reverse();
  return `
    <button class="btn primary wide g-start" data-g-new>＋ Nouvelle séance</button>
    ${g.templates.length ? `<div class="section-title">Mes modèles</div>` + g.templates.map(t => {
      const last = [...g.sessions].reverse().find(s => s.end && s.templateId === t.id);
      return `<div class="card g-tpl"><div><b>${esc(t.name)}</b><small>${t.exIds.map(id => esc(exById(id)?.name || '?')).join(' · ')}${last ? ` · dernière : ${dLabel(last.date)}` : ''}</small></div><button class="btn primary" data-g-tpl="${t.id}">▶</button></div>`;
    }).join('') : ''}
    ${hist.length ? `<div class="section-title">Dernières séances</div>` + hist.map(s => {
      const prs = s.items.reduce((a, i) => a + i.sets.filter(t => t.pr).length, 0);
      const mins = Math.round((s.end - s.start) / 60000);
      return `<div class="card g-hist"><div class="g-hist-head"><b>${s.name ? esc(s.name) + ' · ' : ''}${dLabel(s.date)}</b><small>${mins} min${prs ? ` · 🏆 ${prs}` : ''}</small></div>
        ${s.items.map(i => `<div class="g-hist-row"><span>${esc(exById(i.exId)?.name || 'Exercice supprimé')}</span><small>${summarize(i.sets)}</small></div>`).join('')}
        <div class="g-hist-actions"><button class="text-btn small" data-g-redo="${s.id}">↻ Refaire</button>${!s.templateId ? `<button class="text-btn small" data-g-mktpl="${s.id}">＋ Modèle</button>` : ''}<button class="text-btn small danger" data-g-delsess="${s.id}">Supprimer</button></div></div>`;
    }).join('') : `<div class="empty"><div class="big">🏋️</div>Lance une séance et ajoute tes exercices : la prochaine fois, tes charges seront déjà remplies.</div>`}`;
}

function renderActive(s) {
  return `
    <div class="g-head"><div><b>${s.name ? esc(s.name) : 'Séance du jour'}</b><small>⏱ <span id="gElapsed">${mmss(Math.floor((Date.now() - s.start) / 1000))}</span></small></div>
      <button class="btn primary" data-g-finish>Terminer</button></div>
    ${s.items.map((it, ii) => itemCard(s, it, ii)).join('')}
    <button class="btn ghost wide" data-g-pick>＋ Ajouter un exercice</button>
    <div class="g-foot">
      <button class="text-btn small" data-g-savetpl>💾 Enregistrer comme modèle</button>
      <button class="text-btn small danger" data-g-cancel>Annuler la séance</button>
    </div>`;
}
function itemCard(s, it, ii) {
  const ex = exById(it.exId) || { name: 'Exercice supprimé', step: 1 };
  const last = lastFor(it.exId, s.id), rec = records(it.exId);
  const up = canIncrease(ex, last);
  return `<div class="card g-item" data-item="${ii}">
    <div class="g-item-head" data-g-detail="${it.exId}"><b>${esc(ex.name)}</b>${rec.bestW ? `<span class="g-pr">🏆 ${fmt(rec.bestW.w)} kg × ${rec.bestW.r}</span>` : ''}</div>
    <div class="g-last">${last ? `Dernière fois (${dLabel(last.session.date)}) : <b>${summarize(last.sets)}</b>` : 'Première fois'}${up ? ' <span class="g-up">↑ tu peux monter</span>' : ''}</div>
    ${ex.note ? `<div class="g-note">📝 ${esc(ex.note)}</div>` : ''}
    ${it.sets.map((t, si) => `<div class="g-set ${t.done ? 'done' : ''}" data-set="${ii}:${si}">
      <span class="g-n">${si + 1}</span>
      <div class="g-num"><button data-g-adj="w:-1">−</button><input data-g-in="w" type="text" inputmode="decimal" autocomplete="off" value="${t.w ? fmt(t.w) : ''}" placeholder="0"><button data-g-adj="w:1">+</button></div>
      <span class="g-x">kg ×</span>
      <div class="g-num"><button data-g-adj="r:-1">−</button><input data-g-in="r" type="number" inputmode="numeric" value="${t.r || ''}" placeholder="0"><button data-g-adj="r:1">+</button></div>
      <button class="g-ok" data-g-done aria-label="Série faite">${t.pr ? '🏆' : '✓'}</button>
    </div>`).join('')}
    <div class="g-item-actions"><button class="text-btn small" data-g-addset="${ii}">＋ Série</button>${it.sets.length > 1 ? `<button class="text-btn small" data-g-rmset="${ii}">− Série</button>` : ''}<button class="text-btn small danger" data-g-rmitem="${ii}">Retirer</button></div>
  </div>`;
}

function renderExercises() {
  const g = gs();
  const list = [...g.exercises].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return `
    <button class="btn ghost wide g-start" data-g-newex>＋ Nouvel exercice</button>
    ${list.length ? list.map(ex => {
      const last = lastFor(ex.id), rec = records(ex.id);
      return `<button class="g-exrow" data-g-detail="${ex.id}"><span><b>${esc(ex.name)}</b><small>${last ? summarize(last.sets) : 'Pas encore fait'} · ${ex.min}-${ex.max} reps · repos ${ex.rest}s</small></span>${rec.bestW ? `<span class="g-pr">🏆 ${fmt(rec.bestW.w)}</span>` : ''}</button>`;
    }).join('') : '<div class="empty"><div class="big">📋</div>Crée tes exercices ici, ou directement pendant une séance.</div>'}
    ${g.templates.length ? `<div class="section-title">Modèles</div>` + g.templates.map(t => `<div class="card g-tpl"><div><b>${esc(t.name)}</b><small>${t.exIds.map(id => esc(exById(id)?.name || '?')).join(' · ')}</small></div><button class="text-btn small" data-g-rentpl="${t.id}">Renommer</button><button class="text-btn small danger" data-g-deltpl="${t.id}">Supprimer</button></div>`).join('') : ''}`;
}

function renderProgress() {
  const g = gs(), body = [...g.body].sort((a, b) => a.d.localeCompare(b.d));
  const lastB = body[body.length - 1], prevB = body[body.length - 2];
  const weekAgo = isoDay(addDays(new Date(), -6));
  const weekPr = g.sessions.filter(s => s.end && s.date >= weekAgo).reduce((a, s) => a + s.items.reduce((b, i) => b + i.sets.filter(t => t.pr).length, 0), 0);
  const exs = g.exercises.filter(ex => lastFor(ex.id));
  return `
    <div class="card"><div class="card-title">⚖️ Poids de corps</div>
      <div class="g-body-in"><input class="input" id="gBodyIn" type="text" inputmode="decimal" autocomplete="off" placeholder="${lastB ? fmt(lastB.kg) : 'ex. 72,5'}"><span>kg</span><button class="btn primary" data-g-body>Enregistrer</button></div>
      ${lastB ? `<div class="hint">Dernier : <b>${fmt(lastB.kg)} kg</b> le ${dLabel(lastB.d)}${prevB ? ` (${lastB.kg - prevB.kg >= 0 ? '+' : ''}${fmt(Math.round((lastB.kg - prevB.kg) * 10) / 10)} kg)` : ''}</div>` : ''}
      ${lineChart(body.slice(-30).map(b => ({ x: new Date(b.d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), y: b.kg })), { unit: ' kg' })}
      ${body.length ? `<button class="text-btn small danger" data-g-bodyundo>Supprimer la dernière pesée</button>` : ''}</div>
    <div class="stats g-stats"><div class="stat"><b>${g.sessions.filter(s => s.end && s.date >= weekAgo).length}</b><span>séances (7 j)</span></div><div class="stat"><b>🏆 ${weekPr}</b><span>records (7 j)</span></div><div class="stat"><b>${g.sessions.filter(s => s.end).length}</b><span>séances en tout</span></div></div>
    <div class="section-title">Par exercice</div>
    ${exs.length ? exs.map(ex => { const rec = records(ex.id); return `<button class="card g-progrow" data-g-detail="${ex.id}"><div class="g-progrow-head"><b>${esc(ex.name)}</b><span class="g-pr">🏆 ${fmt(rec.bestW.w)} kg × ${rec.bestW.r}</span></div>${lineChart(exSeries(ex.id), { h: 70 })}<small class="hint">Courbe : 1RM estimé (charge max théorique sur 1 répétition)</small></button>`; }).join('') : '<div class="hint center">Tes courbes apparaîtront après tes premières séances.</div>'}`;
}

// ---------- Feuilles ----------
function openPicker() {
  sheetCtx = { kind: 'pick' }; search = '';
  drawPicker(); openSheet('gymSheet');
  setTimeout(() => $('gPickSearch')?.focus(), 250);
}
function drawPicker() {
  const s = activeSession(), q = search.trim().toLowerCase();
  const list = [...gs().exercises].filter(ex => !q || ex.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const exact = gs().exercises.some(ex => ex.name.toLowerCase() === q);
  const listHtml = `${q && !exact ? `<button class="g-exrow create" data-g-create>＋ Créer « ${esc(search.trim())} »</button>` : ''}
    ${list.map(ex => { const inS = s?.items.some(i => i.exId === ex.id); const last = lastFor(ex.id); return `<button class="g-exrow ${inS ? 'in' : ''}" data-g-add="${ex.id}"><span><b>${esc(ex.name)}</b><small>${last ? summarize(last.sets) : 'Pas encore fait'}</small></span>${inS ? '<span class="g-pr">✓</span>' : ''}</button>`; }).join('')}
    ${!list.length && !q ? '<div class="hint center">Tape le nom d\'un exercice pour le créer.</div>' : ''}`;
  const existing = $('gPickList');
  if (existing) { existing.innerHTML = listHtml; return; }
  $('gymSheetBody').innerHTML = `<div class="sheet-title">Ajouter un exercice</div>
    <input class="input" id="gPickSearch" placeholder="Chercher ou créer (ex. Développé couché)" value="${esc(search)}" autocomplete="off">
    <div class="g-picklist" id="gPickList">${listHtml}</div>`;
  $('gPickSearch').oninput = (e) => { search = e.target.value; drawPicker(); };
  $('gPickSearch').onkeydown = (e) => { if (e.key === 'Enter') { const t = search.trim(); if (!t) return; const ex = gs().exercises.find(x => x.name.toLowerCase() === t.toLowerCase()); ex ? pick(ex.id) : createAndPick(t); } };
}
function newExercise(name) {
  const ex = { id: uid(), name: name.trim(), min: 8, max: 12, rest: 90, step: 1, note: '' };
  gs().exercises.push(ex); return ex;
}
function pick(id) { closeSheets(); addExercise(id); }
function createAndPick(name) { const ex = newExercise(name); save(); pick(ex.id); }

function openDetail(exId) {
  const ex = exById(exId); if (!ex) return;
  sheetCtx = { kind: 'detail', exId };
  const rec = records(exId);
  const hist = gs().sessions.filter(s => s.end && s.items.some(i => i.exId === exId)).slice(-10).reverse();
  $('gymSheetBody').innerHTML = `
    <div class="sheet-title">${esc(ex.name)}</div>
    <div class="stats"><div class="stat"><b>${rec.bestW ? fmt(rec.bestW.w) + ' kg' : '–'}</b><span>record${rec.bestW ? ` (× ${rec.bestW.r})` : ''}</span></div><div class="stat"><b>${rec.bestE ? fmt(Math.round(rec.bestE * 10) / 10) + ' kg' : '–'}</b><span>1RM estimé</span></div></div>
    ${lineChart(exSeries(exId))}
    ${hist.length ? `<div class="section-title">Historique</div>` + hist.map(s => { const it = s.items.find(i => i.exId === exId); return `<div class="g-hist-row"><span>${dLabel(s.date)}</span><small>${it.sets.map(t => `${fmt(t.w)}×${t.r}${t.pr ? '🏆' : ''}`).join(' · ')}</small></div>`; }).join('') : ''}
    <div class="section-title">Réglages</div>
    <div class="field"><label>Nom</label><input class="input" id="gdName" value="${esc(ex.name)}"></div>
    <div class="g-fields">
      <div class="field"><label>Reps min</label><input class="input" id="gdMin" type="number" inputmode="numeric" value="${ex.min}"></div>
      <div class="field"><label>Reps max</label><input class="input" id="gdMax" type="number" inputmode="numeric" value="${ex.max}"></div>
      <div class="field"><label>Repos (s)</label><input class="input" id="gdRest" type="number" inputmode="numeric" value="${ex.rest}"></div>
      <div class="field"><label>Cran (kg)</label><input class="input" id="gdStep" type="text" inputmode="decimal" value="${ex.step}"></div>
    </div>
    <div class="field"><label>Note (réglage machine, prise…)</label><input class="input" id="gdNote" value="${esc(ex.note || '')}" placeholder="ex. siège cran 4"></div>
    <div class="actions"><button class="btn danger" data-g-delex>Supprimer</button><button class="btn primary" data-g-saveex>Enregistrer</button></div>`;
  openSheet('gymSheet');
}
function saveDetail() {
  const ex = exById(sheetCtx.exId); if (!ex) return;
  const num = (id, d) => { const v = parseFloat(String($(id).value).replace(',', '.')); return isFinite(v) && v > 0 ? v : d; };
  ex.name = $('gdName').value.trim() || ex.name;
  ex.min = Math.round(num('gdMin', ex.min)); ex.max = Math.max(ex.min, Math.round(num('gdMax', ex.max)));
  ex.rest = Math.round(num('gdRest', ex.rest)); ex.step = num('gdStep', ex.step); ex.note = $('gdNote').value.trim();
  save(); closeSheets(); rerender(); toast('Exercice enregistré');
}
function askName(title, value, cb) {
  sheetCtx = { kind: 'name', cb };
  $('gymSheetBody').innerHTML = `<div class="sheet-title">${esc(title)}</div><input class="input" id="gNameIn" value="${esc(value || '')}" placeholder="ex. Push, Haut du corps…"><div class="actions"><button class="btn primary" data-g-nameok>OK</button></div>`;
  openSheet('gymSheet'); setTimeout(() => $('gNameIn')?.focus(), 250);
  $('gNameIn').onkeydown = (e) => { if (e.key === 'Enter') onSheet({ target: $('gymSheetBody').querySelector('[data-g-nameok]') }); };
}
function onSheet(e) {
  const t = e.target;
  const add = t.closest('[data-g-add]'); if (add) return pick(add.dataset.gAdd);
  if (t.closest('[data-g-create]')) return createAndPick(search);
  if (t.closest('[data-g-saveex]')) return saveDetail();
  if (t.closest('[data-g-delex]')) {
    const ex = exById(sheetCtx.exId);
    if (!confirmTwice(t.closest('[data-g-delex]'))) return;
    const g = gs(); g.exercises = g.exercises.filter(x => x !== ex); g.templates.forEach(tp => tp.exIds = tp.exIds.filter(id => id !== ex.id));
    const s = activeSession(); if (s) s.items = s.items.filter(i => i.exId !== ex.id);
    save(); closeSheets(); rerender(); return toast('Exercice supprimé (son historique reste dans les séances)');
  }
  if (t.closest('[data-g-nameok]')) { const v = $('gNameIn').value.trim(); if (!v) return; const cb = sheetCtx.cb; closeSheets(); cb(v); }
}
// Double appui pour confirmer, sans boîte de dialogue
function confirmTwice(btn) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = 'Confirmer ?';
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 2500);
  return false;
}

// ---------- Événements ----------
function onInput(e) {
  const inp = e.target.closest('[data-g-in]'); if (!inp) return;
  const [ii, si] = inp.closest('[data-set]').dataset.set.split(':').map(Number);
  const t = activeSession()?.items[ii]?.sets[si]; if (!t) return;
  const v = parseFloat(String(inp.value).replace(',', '.'));
  t[inp.dataset.gIn] = isFinite(v) && v >= 0 ? (inp.dataset.gIn === 'r' ? Math.round(v) : v) : 0;
  save();
}
export function onSalleClick(e) {
  const t = e.target;
  const tb = t.closest('[data-g-tab]'); if (tb) { tab = tb.dataset.gTab; rerender(); window.scrollTo({ top: 0 }); return true; }
  if (t.closest('[data-g-new]')) { startSession(); setTimeout(openPicker, 150); return true; }
  const tp = t.closest('[data-g-tpl]'); if (tp) { const tpl = gs().templates.find(x => x.id === tp.dataset.gTpl); startSession(tpl.exIds, tpl.name); activeSession().templateId = tpl.id; save(); return true; }
  const rd = t.closest('[data-g-redo]'); if (rd) { const s = gs().sessions.find(x => x.id === rd.dataset.gRedo); startSession(s.items.map(i => i.exId), s.name); if (s.templateId) { activeSession().templateId = s.templateId; save(); } return true; }
  const mk = t.closest('[data-g-mktpl]'); if (mk) { const s = gs().sessions.find(x => x.id === mk.dataset.gMktpl); askName('Nom du modèle', s.name, (name) => { const tpl = { id: uid(), name, exIds: s.items.map(i => i.exId) }; gs().templates.push(tpl); s.templateId = tpl.id; s.name = name; save(); rerender(); toast(`Modèle « ${name} » créé`); }); return true; }
  const ds = t.closest('[data-g-delsess]'); if (ds) { if (!confirmTwice(ds)) return true; const g = gs(); g.sessions = g.sessions.filter(x => x.id !== ds.dataset.gDelsess); save(); rerender(); return true; }
  if (t.closest('[data-g-finish]')) { finishSession(); return true; }
  if (t.closest('[data-g-cancel]')) { const b = t.closest('[data-g-cancel]'); if (!confirmTwice(b)) return true; const g = gs(); g.sessions = g.sessions.filter(x => x.id !== g.active); g.active = null; g.rest = null; save(); rerender(); return true; }
  if (t.closest('[data-g-savetpl]')) { const s = activeSession(); if (!s.items.length) { toast('Ajoute d\'abord des exercices'); return true; } askName('Nom du modèle', s.name, (name) => { const ex = gs().templates.find(x => x.id === s.templateId); if (ex) { ex.exIds = s.items.map(i => i.exId); ex.name = name; } else { const tpl = { id: uid(), name, exIds: s.items.map(i => i.exId) }; gs().templates.push(tpl); s.templateId = tpl.id; } s.name = name; save(); rerender(); toast(`Modèle « ${name} » enregistré`); }); return true; }
  if (t.closest('[data-g-pick]')) { openPicker(); return true; }
  if (t.closest('[data-g-newex]')) { askName('Nouvel exercice', '', (name) => { const ex = newExercise(name); save(); openDetail(ex.id); }); return true; }
  const rt = t.closest('[data-g-rentpl]'); if (rt) { const tpl = gs().templates.find(x => x.id === rt.dataset.gRentpl); askName('Renommer le modèle', tpl.name, (name) => { tpl.name = name; save(); rerender(); }); return true; }
  const dt = t.closest('[data-g-deltpl]'); if (dt) { if (!confirmTwice(dt)) return true; const g = gs(); g.templates = g.templates.filter(x => x.id !== dt.dataset.gDeltpl); save(); rerender(); return true; }
  const det = t.closest('[data-g-detail]'); if (det) { openDetail(det.dataset.gDetail); return true; }
  // Séries
  const adj = t.closest('[data-g-adj]');
  if (adj) {
    const row = adj.closest('[data-set]'), [ii, si] = row.dataset.set.split(':').map(Number);
    const it = activeSession().items[ii], set = it.sets[si], [k, d] = adj.dataset.gAdj.split(':');
    const step = k === 'w' ? (exById(it.exId)?.step || 1) : 1;
    set[k] = Math.max(0, Math.round(((set[k] || 0) + Number(d) * step) * 100) / 100);
    row.querySelector(`[data-g-in="${k}"]`).value = set[k] ? (k === 'w' ? fmt(set[k]) : set[k]) : ''; vibrate(5); save(); return true;
  }
  if (t.closest('[data-g-done]')) { const [ii, si] = t.closest('[data-set]').dataset.set.split(':').map(Number); toggleSet(ii, si); return true; }
  const as = t.closest('[data-g-addset]'); if (as) { const it = activeSession().items[+as.dataset.gAddset], lastS = it.sets[it.sets.length - 1]; it.sets.push({ w: lastS?.w || 0, r: lastS?.r || 8, done: false }); save(); rerender(); return true; }
  const rs = t.closest('[data-g-rmset]'); if (rs) { const it = activeSession().items[+rs.dataset.gRmset]; it.sets.pop(); save(); rerender(); return true; }
  const ri = t.closest('[data-g-rmitem]'); if (ri) { if (!confirmTwice(ri)) return true; activeSession().items.splice(+ri.dataset.gRmitem, 1); save(); rerender(); return true; }
  // Repos
  const rb = t.closest('[data-g-rest]');
  if (rb) { const r = gs().rest; if (!r) return true; if (rb.dataset.gRest === 'skip') gs().rest = null; else { r.endsAt += Number(rb.dataset.gRest) * 1000; r.total = Math.max(r.total, Math.ceil((r.endsAt - Date.now()) / 1000)); if (r.endsAt <= Date.now()) gs().rest = null; } save(); rerender(); return true; }
  // Poids de corps
  if (t.closest('[data-g-body]')) {
    const v = parseFloat(String($('gBodyIn').value).replace(',', '.'));
    if (!(v > 20 && v < 400)) { toast('Entre ton poids en kg'); return true; }
    const g = gs(), d = todayIso(), ex = g.body.find(b => b.d === d);
    if (ex) ex.kg = v; else g.body.push({ d, kg: v });
    save(); rerender(); toast('Poids enregistré'); return true;
  }
  if (t.closest('[data-g-bodyundo]')) { const b = t.closest('[data-g-bodyundo]'); if (!confirmTwice(b)) return true; const g = gs(); g.body.sort((a, c) => a.d.localeCompare(c.d)).pop(); save(); rerender(); return true; }
  return false;
}

export function initSalle(render) {
  rerender = render;
  $('gymSheetBody').onclick = onSheet;
}
export const salleBadge = () => state.gym?.active ? '●' : '';

// Pour le bilan de la semaine et les notifications
export function weekStats(fromIso) {
  const ss = (state.gym?.sessions || []).filter(s => s.end && s.date >= fromIso);
  return { sessions: ss.length, prs: ss.reduce((a, s) => a + s.items.reduce((b, i) => b + i.sets.filter(t => t.pr).length, 0), 0) };
}
