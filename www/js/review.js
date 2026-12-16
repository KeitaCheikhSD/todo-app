// Revue de la semaine : bilan chiffré, questions de réflexion, envoi à Claude, historique
import { weekStats as gymWeek } from './gym.js';
import { state, save, uid, todayIso, isoDay, parseDay, addDays, periodKey, routineAppliesOn, goalProgress, isoWeek, HORIZONS } from './store.js';
import { $, esc, toast, vibrate, autosize } from './ui.js';
import { reviewPrompt } from './coach.js';
import { isNative } from './native.js';
import { planKept } from './planner.js';

let rerender = () => {}, goFn = () => {}, sent = false;
const draft = () => (state.reviewDraft ||= { week: isoWeek(new Date()), good: '', hard: '', focus: '' });
export const reviewSettings = () => (state.settings.review ||= { on: true, weekday: 0, time: '19:00' });

function weekStats() {
  const end = parseDay(todayIso()), start = addDays(end, -6);
  const from = start.getTime(), to = end.getTime() + 864e5;
  const done = state.tasks.filter(t => t.done && t.doneAt >= from && t.doneAt < to);
  const created = state.tasks.filter(t => t.createdAt >= from && t.createdAt < to);
  const late = state.tasks.filter(t => !t.done && t.due && t.due < todayIso());
  const routines = state.routines.map(r => {
    let ok = 0, n = 0;
    if (r.freq === 'daily') {
      for (let i = 0; i < 7; i++) {
        const d = addDays(start, i);
        if (!r.days.includes(d.getDay()) || (r.createdAt && d.getTime() < r.createdAt - 864e5)) continue;
        n++; if (r.log[periodKey(r, d)]) ok++;
      }
    } else if (r.freq === 'weekly') { n = 1; ok = r.log[periodKey(r, end)] ? 1 : 0; }
    else {
      for (let i = 0; i < 7; i++) { const d = addDays(start, i); if (routineAppliesOn(r, d)) { n = 1; ok = r.log[periodKey(r, d)] ? 1 : 0; } }
    }
    return { r, ok, n };
  }).filter(x => x.n);
  const rOk = routines.reduce((a, x) => a + x.ok, 0), rN = routines.reduce((a, x) => a + x.n, 0);
  const last = (state.reviews || [])[0];
  const goals = state.goals.filter(g => !g.done).map(g => {
    const pct = goalProgress(g).pct, before = last?.goals?.[g.id];
    return { g, pct, delta: before == null ? null : pct - before };
  });
  const focusMin = (state.focusLog || []).filter(f => f.at >= from && f.at < to).reduce((a, f) => a + f.min, 0);
  const kept = planKept(isoDay(start), isoDay(end));
  const gym = gymWeek(isoDay(start));
  return { start, end, done, created, late, routines, rate: rN ? Math.round(rOk / rN * 100) : null, goals, focusMin, last, kept, gym };
}

function summaryText(s) {
  const d = draft();
  const L = [
    `Semaine du ${s.start.toLocaleDateString('fr-FR')} au ${s.end.toLocaleDateString('fr-FR')}.`,
    `Tâches terminées : ${s.done.length} (créées : ${s.created.length}, en retard actuellement : ${s.late.length}).`,
    s.rate != null ? `Routines tenues : ${s.rate} % — ` + s.routines.map(x => `${x.r.title} ${x.ok}/${x.n}`).join(', ') : 'Pas de routine suivie cette semaine.',
    s.goals.length ? 'Objectifs : ' + s.goals.map(x => `${x.g.title} ${x.pct} %${x.delta != null ? ` (${x.delta >= 0 ? '+' : ''}${x.delta} pts)` : ''}`).join(' ; ') : '',
    s.kept ? `Propositions acceptées et tenues : ${s.kept.pct} % (${s.kept.ok}/${s.kept.n}).` : '',
    s.focusMin ? `Temps de focus : ${Math.round(s.focusMin / 60 * 10) / 10} h.` : '',
    s.gym?.sessions ? `Salle : ${s.gym.sessions} séance(s), ${s.gym.prs} record(s).` : '',
    d.good && `Ce qui a bien marché : ${d.good}`,
    d.hard && `Ce qui a coincé : ${d.hard}`,
    d.focus && `Ma priorité pour la semaine prochaine : ${d.focus}`,
  ];
  return L.filter(Boolean).join('\n');
}

export function renderReview(main) {
  const s = weekStats(), d = draft();
  if (d.week !== isoWeek(new Date()) && !d.good && !d.hard && !d.focus) d.week = isoWeek(new Date());
  const bar = (pct, color = 'var(--accent)') => `<div class="bar"><i style="width:${pct ?? 0}%;background:${color}"></i></div>`;
  const hzColor = (g) => HORIZONS.find(h => h.id === g.horizon)?.color;
  const doneThisWeek = (state.reviews || []).some(r => r.week === isoWeek(new Date()));
  main.innerHTML = `
    <div class="hint" style="margin:0 6px 10px">Du ${s.start.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à aujourd'hui${doneThisWeek ? ' · ✅ bilan déjà fait cette semaine' : ''}</div>
    <div class="stats">
      <div class="stat"><b>${s.done.length}</b><span>tâches faites</span></div>
      <div class="stat"><b>${s.rate == null ? '–' : s.rate + ' %'}</b><span>routines tenues</span></div>
      <div class="stat ${s.late.length ? 'warn' : ''}"><b>${s.late.length}</b><span>en retard</span></div>
      ${s.kept ? `<div class="stat"><b>${s.kept.pct} %</b><span>propositions tenues (${s.kept.ok}/${s.kept.n})</span></div>` : ''}
      ${s.focusMin ? `<div class="stat"><b>${Math.floor(s.focusMin / 60)}h${String(s.focusMin % 60).padStart(2, '0')}</b><span>de focus</span></div>` : ''}
      ${s.gym?.sessions ? `<div class="stat"><b>${s.gym.sessions}</b><span>séance${s.gym.sessions > 1 ? 's' : ''} de salle${s.gym.prs ? ` · 🏆 ${s.gym.prs}` : ''}</span></div>` : ''}
    </div>
    ${s.routines.length ? `<div class="section-title">Routines</div><div class="card">${s.routines.map(x => `<div class="rv-row"><span>${esc(x.r.title)}</span><b>${x.ok}/${x.n}</b></div>${bar(Math.round(x.ok / x.n * 100), x.ok / x.n >= .7 ? 'var(--ok)' : x.ok / x.n >= .4 ? 'var(--p2)' : 'var(--danger)')}`).join('')}</div>` : ''}
    ${s.goals.length ? `<div class="section-title">Objectifs${s.last ? ' · depuis le dernier bilan' : ''}</div><div class="card">${s.goals.map(x => `<div class="rv-row"><span>${esc(x.g.title)}</span><b>${x.pct} %${x.delta != null ? ` <em class="${x.delta > 0 ? 'up' : x.delta < 0 ? 'down' : ''}">${x.delta > 0 ? '▲ +' + x.delta : x.delta < 0 ? '▼ ' + x.delta : '= stable'}</em>` : ''}</b></div>${bar(x.pct, hzColor(x.g))}`).join('')}</div>` : ''}
    <div class="section-title">Réflexion</div>
    <div class="card">
      <label class="q">✅ Ce qui a bien marché</label><textarea class="input" rows="1" data-rv="good" placeholder="Une ou deux phrases">${esc(d.good)}</textarea>
      <label class="q">🧱 Ce qui a coincé</label><textarea class="input" rows="1" data-rv="hard" placeholder="Obstacles, imprévus, manque d'énergie…">${esc(d.hard)}</textarea>
      <label class="q">🎯 Ma priorité de la semaine prochaine</label><textarea class="input" rows="1" data-rv="focus" placeholder="La chose la plus importante">${esc(d.focus)}</textarea>
    </div>
    <div class="card">
      <div class="card-title">Ajuster avec Claude</div>
      <div class="hint">Claude reçoit ce bilan, ta vision et ton agenda, puis propose le plan de ta semaine prochaine.</div>
      <div class="actions"><button class="btn ghost" data-rv-copy>Copier</button><button class="btn primary" data-rv-send>Envoyer à Claude</button></div>
      ${sent ? `<button class="btn ghost wide" data-rv-import>Importer le plan de Claude →</button>` : ''}
    </div>
    <div class="actions"><button class="btn primary" data-rv-finish>Terminer le bilan</button></div>
    ${(state.reviews || []).length ? `<div class="section-title">Bilans précédents</div>` + state.reviews.slice(0, 8).map(r => `<div class="rv-hist"><b>${new Date(r.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</b> · ${r.stats.done} tâches · routines ${r.stats.rate ?? '–'} %${r.answers.focus ? `<div class="hint">🎯 ${esc(r.answers.focus)}</div>` : ''}</div>`).join('') : ''}`;
  main.querySelectorAll('[data-rv]').forEach(t => { autosize(t); t.oninput = () => { draft()[t.dataset.rv] = t.value; save(); }; });
  return 'Revue de la semaine';
}

async function send(copyOnly) {
  const text = reviewPrompt(summaryText(weekStats()));
  try { await navigator.clipboard.writeText(text); } catch {}
  sent = true;
  const P = window.Capacitor?.Plugins;
  if (!copyOnly && isNative && P?.Share) { try { await P.Share.share({ text, dialogTitle: 'Choisis Claude' }); } catch {} }
  else toast('Bilan copié : colle-le dans Claude');
  rerender();
}

function finish() {
  const s = weekStats(), d = draft();
  state.reviews ||= [];
  state.reviews = state.reviews.filter(r => r.week !== isoWeek(new Date()));
  state.reviews.unshift({
    id: uid(), week: isoWeek(new Date()), at: Date.now(),
    stats: { done: s.done.length, rate: s.rate, late: s.late.length, focusMin: s.focusMin, kept: s.kept?.pct ?? null },
    goals: Object.fromEntries(state.goals.map(g => [g.id, goalProgress(g).pct])),
    answers: { good: d.good, hard: d.hard, focus: d.focus },
  });
  state.reviews = state.reviews.slice(0, 60);
  state.reviewDraft = null; sent = false;
  if (d.focus || d.good || d.hard) {
    state.notes.push({ id: uid(), title: `Bilan de la semaine — ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`, body: summaryText(s).replace(/^Semaine.*\n/, ''), pinned: false, createdAt: Date.now(), updatedAt: Date.now() });
  }
  save(); vibrate(30);
  const n = state.reviews.length;
  toast(n > 1 ? `Bilan enregistré ✓ (${n} semaines suivies)` : 'Premier bilan enregistré ✓');
  rerender();
}

export function onReviewClick(e) {
  if (e.target.closest('[data-rv-send]')) { send(false); return true; }
  if (e.target.closest('[data-rv-copy]')) { send(true); return true; }
  if (e.target.closest('[data-rv-import]')) { goFn('coach-plan'); return true; }
  if (e.target.closest('[data-rv-finish]')) { finish(); return true; }
  return false;
}
export function initReview(render, go) { rerender = render; goFn = go; }
