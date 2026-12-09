// Coach Claude : prépare une demande pour l'appli Claude (abonnement de l'utilisateur)
// puis réimporte le plan ou enregistre la réponse en note. Aucun appel API.
import { state, save, uid, HORIZONS, todayIso, parseDay, addDays, isoDay, periodKey, routineStreak, goalProgress, isLate } from './store.js';
import { $, esc, toast, vibrate, autosize } from './ui.js';
import { freqLabel } from './routines.js';
import { isNative } from './native.js';
import { getUpcoming } from './calendar.js';

const P = window.Capacitor?.Plugins || {};
let mode = 'analyse', weeks = '4', question = '', pasted = '', plan = null, sel = new Set(), rerender = () => {};

// Référence stable d'un objectif (ne change pas si on en ajoute/supprime d'autres)
const ref = (g) => 'G-' + g.id.slice(-4).toUpperCase();

// ---------- Contexte ----------
function routineRate(r) {
  let ok = 0, n = 0; const today = parseDay(todayIso()); const seen = new Set();
  for (let i = 1; i <= 28; i++) {
    const d = addDays(today, -i);
    if (r.createdAt && d.getTime() < r.createdAt - 864e5) break;
    if (r.freq === 'daily' && !r.days.includes(d.getDay())) continue;
    const k = periodKey(r, d); if (seen.has(k)) continue;
    seen.add(k); n++; if (r.log[k]) ok++;
  }
  return n ? `${ok}/${n} réussies sur 4 semaines` : 'trop récente pour mesurer';
}

function context() {
  const L = [`Date du jour : ${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} (${todayIso()})`, '', '## Ma vision (objectifs)'];
  if (!state.goals.length) L.push('(aucun objectif défini)');
  for (const h of HORIZONS) {
    const gs = state.goals.filter(g => g.horizon === h.id);
    if (!gs.length) continue;
    L.push(`### ${h.name} (${h.hint.toLowerCase()})`);
    for (const g of gs) {
      L.push(`- [${ref(g)}] ${g.title}${g.done ? ' — ATTEINT' : ''} — échéance : ${g.due || 'aucune'} — avancement ${goalProgress(g).pct} %`);
      const par = g.parentId && state.goals.find(x => x.id === g.parentId);
      if (par) L.push(`  Fait partie de : [${ref(par)}] ${par.title}`);
      if (g.metric) L.push(`  Mesure : ${g.metric.current ?? g.metric.start} / ${g.metric.target} ${g.metric.unit || ''} (départ ${g.metric.start})`);
      if (g.description) L.push(`  Pourquoi : ${g.description}`);
      if (g.steps.length) L.push(`  Étapes : ${g.steps.map(s => (s.done ? '[fait] ' : '') + s.title).join(' ; ')}`);
      const linked = state.tasks.filter(t => t.goalId === g.id);
      if (linked.length) L.push(`  Tâches liées : ${linked.map(t => (t.done ? '[fait] ' : '') + t.title + (t.due ? ` (${t.due})` : '')).join(' ; ')}`);
    }
  }
  L.push('', '## Mes routines');
  if (!state.routines.length) L.push('(aucune routine)');
  state.routines.forEach(r => { const g = state.goals.find(x => x.id === r.goalId); L.push(`- ${r.title} — ${freqLabel(r)}${r.time ? ' à ' + r.time : ''} — série : ${routineStreak(r)} — ${routineRate(r)}${g ? ` — sert ${ref(g)}` : ''}`); });
  const open = state.tasks.filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  L.push('', `## Mes tâches ouvertes (${open.length})`);
  open.slice(0, 60).forEach(t => {
    const g = state.goals.find(x => x.id === t.goalId);
    L.push(`- ${t.title}${t.due ? ` — ${t.due}${t.dueTime ? ' ' + t.dueTime : ''}` : ''}${isLate(t) ? ' (en retard)' : ''}${t.priority ? ` — priorité ${['', 'basse', 'moyenne', 'haute'][t.priority]}` : ''}${g ? ` — objectif ${ref(g)}` : ''}`);
  });
  const evs = getUpcoming().filter(e => !/^🏢|semaine en entreprise/i.test(e.title) || e.startDay <= isoDay(addDays(new Date(), 28))).slice(0, 40);
  if (evs.length) {
    L.push('', '## Mon agenda (6 prochaines semaines)');
    evs.forEach(e => L.push(`- ${e.startDay}${e.endDay !== e.startDay ? ' → ' + e.endDay : ''}${e.allDay ? '' : ' ' + new Date(e.start).toTimeString().slice(0, 5) + '–' + new Date(e.end).toTimeString().slice(0, 5)} : ${e.title}${e.location ? ' (' + e.location + ')' : ''}`));
  }
  const plannedToday = state.tasks.filter(t => t.plan?.day === todayIso()).sort((a, b) => a.plan.start.localeCompare(b.plan.start));
  if (plannedToday.length) {
    L.push('', "## Mon planning d'aujourd'hui");
    plannedToday.forEach(t => L.push(`- ${t.plan.start} (${t.duration || 30} min) : ${t.title}${t.done ? ' [fait]' : ''}`));
  }
  L.push('', `Tâches terminées ces 7 derniers jours : ${state.tasks.filter(t => t.done && t.doneAt > Date.now() - 7 * 864e5).length}`);
  if (state.settings.coachNotes && state.notes.length) {
    L.push('', '## Mes notes');
    state.notes.slice(0, 25).forEach(n => L.push(`- ${n.title ? n.title + ' : ' : ''}${n.body.slice(0, 300).replace(/\n/g, ' / ')}`));
  }
  return L.join('\n');
}

const INTRO = `Tu es mon coach personnel. Voici les données de mon appli d'organisation (vision à court, moyen et long terme, routines, tâches). Réponds en français, en me tutoyant, de façon directe et concrète, sans flatterie : si quelque chose ne tient pas, dis-le et propose mieux.`;

function planRules(end) {
  return `- Pars de mes objectifs, de leurs échéances et de ce qui existe déjà. Pas de doublons avec mes routines et tâches actuelles.
- Tiens compte de mon agenda (cours, déplacements…) pour ne pas surcharger les journées déjà prises.
- Des tâches concrètes datées entre ${todayIso()} et ${end}, réparties de façon réaliste (2-3 tâches importantes par jour maximum, en tenant compte de mes tâches existantes).
- Au maximum 4 nouvelles routines, seulement si elles servent clairement un objectif.
- Relie chaque élément à un objectif avec sa référence entre crochets (ex. G-AB12).

Donne d'abord une courte explication (5 lignes max), puis le plan dans UN SEUL bloc de code json, exactement dans ce format (je vais le copier dans mon appli) :
\`\`\`json
{"tasks":[{"title":"...","due":"AAAA-MM-JJ","priority":2,"goal":"G-AB12","subtasks":["..."],"why":"une phrase"}],
 "routines":[{"title":"...","freq":"daily","days":[1,2,3,4,5],"weekday":1,"monthDay":1,"time":"07:30","goal":"G-AB12","why":"une phrase"}]}
\`\`\`
priority : 0 aucune, 1 basse, 2 moyenne, 3 haute. days : 0 = dimanche … 6 = samedi (pour "daily"). weekday pour "weekly", monthDay pour "monthly". time peut valoir null.`;
}

// Prompt de la revue hebdomadaire (bilan + plan de la semaine suivante)
export function reviewPrompt(summary) {
  const end = isoDay(addDays(new Date(), 8));
  return `${INTRO}

${context()}

## Bilan de ma semaine
${summary}

Aide-moi à faire le point : en 5 à 8 lignes, ce que tu retiens de ma semaine (progrès, dérives, routines qui décrochent, objectifs qui stagnent) et 2 ajustements concrets. Puis propose le plan de ma semaine prochaine (jusqu'au ${end}).
` + planRules(end);
}
export function openPlanImport() { mode = 'plan'; plan = null; }

function buildPrompt() {
  const ctx = context();
  if (mode === 'analyse') return `${INTRO}

${ctx}

Fais une autocritique honnête de ma vision et de mes routines :
1. Ce qui tient la route.
2. Incohérences et angles morts : objectifs flous ou non mesurables, échéances irréalistes, objectifs qu'aucune routine ni tâche ne fait avancer, routines qui ne servent aucun objectif, surcharge, horizons mal classés.
3. Mes routines : régularité réelle d'après les taux de réussite, ce qu'il faut ajuster.
4. Mes 3 actions prioritaires pour cette semaine.
Cite mes objectifs et routines par leur nom. Reste concis.`;

  if (mode === 'plan') {
    const end = isoDay(addDays(new Date(), Number(weeks) * 7));
    return `${INTRO}

${ctx}

Construis-moi un plan d'action cohérent pour avancer vers ma vision d'ici le ${end}.
` + planRules(end);
  }
  return `${INTRO}

${ctx}

Ma question : ${question.trim()}`;
}

// ---------- Envoi vers Claude ----------
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  try {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}
async function sendToClaude() {
  if (mode === 'question' && !question.trim()) { $('cQuestion')?.focus(); return toast('Écris ta question'); }
  const text = buildPrompt();
  await copy(text); // filet de sécurité : le texte est aussi dans le presse-papiers
  if (isNative && P.Share) {
    try { await P.Share.share({ text, dialogTitle: 'Choisis Claude' }); return; }
    catch (e) { if (/cancel/i.test(e?.message || '')) return; }
  }
  toast('Demande copiée : colle-la dans Claude');
}
async function copyOnly() {
  if (mode === 'question' && !question.trim()) return toast('Écris ta question');
  toast(await copy(buildPrompt()) ? 'Copié ✓ Colle-le dans Claude' : 'Copie impossible');
}

// ---------- Retour de Claude ----------
function extractJson(text) {
  const tries = [];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence) tries.push(fence[1]);
  const tag = text.match(/<plan>([\s\S]*?)<\/plan>/i); if (tag) tries.push(tag[1]);
  const a = text.indexOf('{'), b = text.lastIndexOf('}'); if (a >= 0 && b > a) tries.push(text.slice(a, b + 1));
  for (const t of tries) { try { const o = JSON.parse(t.trim()); if (o && (o.tasks || o.routines)) return o; } catch {} }
  return null;
}
function parsePlan(data) {
  const byRef = new Map(state.goals.map(g => [ref(g), g.id]));
  const goalOf = (v) => byRef.get(String(v || '').replace(/[\[\]\s]/g, '').toUpperCase()) || null;
  const okDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
  const okTime = (t) => typeof t === 'string' && /^\d{1,2}:\d{2}$/.test(t) ? t.padStart(5, '0') : null;
  return {
    tasks: (data.tasks || []).filter(t => t?.title).slice(0, 50).map(t => ({
      title: String(t.title).slice(0, 200), due: okDate(t.due), priority: [0, 1, 2, 3].includes(t.priority) ? t.priority : 0,
      goalId: goalOf(t.goal), subtasks: Array.isArray(t.subtasks) ? t.subtasks.filter(Boolean).slice(0, 12).map(String) : [], why: t.why ? String(t.why) : '',
    })),
    routines: (data.routines || []).filter(r => r?.title).slice(0, 8).map(r => ({
      title: String(r.title).slice(0, 120), freq: ['daily', 'weekly', 'monthly'].includes(r.freq) ? r.freq : 'daily',
      days: Array.isArray(r.days) && r.days.length ? r.days.map(Number).filter(d => d >= 0 && d <= 6) : [0, 1, 2, 3, 4, 5, 6],
      weekday: Number.isInteger(r.weekday) ? r.weekday : 1, monthDay: Number.isInteger(r.monthDay) ? r.monthDay : 1,
      time: okTime(r.time), goalId: goalOf(r.goal), why: r.why ? String(r.why) : '',
    })),
  };
}
function readPasted() {
  const text = pasted.trim();
  if (!text) return toast('Colle d\'abord la réponse de Claude');
  const data = extractJson(text);
  if (!data) return toast('Aucun plan trouvé. Copie le bloc de code json de Claude.');
  plan = parsePlan(data);
  sel = new Set([...plan.routines.map((_, i) => 'r' + i), ...plan.tasks.map((_, i) => 't' + i)]);
  if (!sel.size) toast('Le plan est vide');
  rerender();
}
function addPlan() {
  let nt = 0, nr = 0; const listId = state.lists[0]?.id || null;
  plan.tasks.forEach((t, i) => {
    if (!sel.has('t' + i)) return;
    state.tasks.push({ id: uid(), title: t.title, notes: t.why, listId, goalId: t.goalId, due: t.due, dueTime: null, priority: t.priority, reminder: null, done: false, createdAt: Date.now() + i, notifId: null, order: null, subtasks: t.subtasks.map(s => ({ id: uid(), title: s, done: false })) });
    nt++;
  });
  plan.routines.forEach((r, i) => {
    if (!sel.has('r' + i)) return;
    state.routines.push({ id: uid(), title: r.title, freq: r.freq, days: r.days, weekday: r.weekday, monthDay: r.monthDay, time: r.time, reminder: !!r.time, goalId: r.goalId, log: {}, createdAt: Date.now() + i });
    nr++;
  });
  save(); vibrate(30);
  plan = null; sel = new Set(); pasted = '';
  toast(`Ajouté : ${nt} tâche${nt > 1 ? 's' : ''}, ${nr} routine${nr > 1 ? 's' : ''} ✓`);
  rerender();
}
function saveAsNote() {
  const text = pasted.trim();
  if (!text) return toast('Colle d\'abord la réponse de Claude');
  const label = { analyse: 'Analyse de Claude', plan: 'Plan de Claude', question: 'Réponse de Claude' }[mode];
  const body = text.replace(/```[\s\S]*?```/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').trim();
  state.notes.push({ id: uid(), title: `${label} — ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`, body, pinned: false, createdAt: Date.now(), updatedAt: Date.now() });
  save(); pasted = ''; toast('Enregistré dans Notes ✓'); rerender();
}
async function pasteFromClipboard() {
  try { const t = await navigator.clipboard.readText(); if (t) { pasted = t; rerender(); return; } } catch {}
  $('cPaste')?.focus(); toast('Appui long dans la zone → Coller');
}

// ---------- Rendu ----------
const MODES = [['analyse', 'Analyse'], ['plan', 'Plan'], ['question', 'Question']];
const DESC = {
  analyse: 'Claude critique ta vision et tes routines : incohérences, objectifs sans moyens, routines inutiles, 3 priorités.',
  plan: 'Claude construit un planning de tâches datées et de routines reliées à tes objectifs. Tu l\'importes ensuite ici.',
  question: 'Pose n\'importe quelle question : Claude reçoit aussi ta vision, tes routines et tes tâches.',
};

export function renderCoach(main) {
  const gs = state.goals.filter(g => !g.done).length;
  let html = `
    <div class="card">
      <div class="step-label">1 · Demander à Claude</div>
      <div class="seg" id="cMode">${MODES.map(([v, n]) => `<button data-c-mode="${v}" class="${mode === v ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="hint">${DESC[mode]}</div>
      ${mode === 'plan' ? `<div class="seg mt" id="cWeeks">${[['2', '2 semaines'], ['4', '1 mois'], ['12', '3 mois']].map(([v, n]) => `<button data-c-weeks="${v}" class="${weeks === v ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}
      ${mode === 'question' ? `<textarea class="input mt" id="cQuestion" rows="2" placeholder="Ex. : Est-ce que je me disperse trop ?">${esc(question)}</textarea>` : ''}
      ${!gs && mode !== 'question' ? `<div class="hint warn">Tu n'as encore aucun objectif dans Vision : l'analyse et le plan seront bien plus utiles avec quelques objectifs.</div>` : ''}
      <div class="toggle-row mt"><div class="hint" style="margin:0">Inclure mes notes</div><button class="switch ${state.settings.coachNotes ? 'on' : ''}" data-c-notes aria-label="Inclure les notes"></button></div>
      <div class="actions"><button class="btn ghost" data-c-copy>Copier</button><button class="btn primary" data-c-send>Envoyer à Claude</button></div>
      <div class="hint">« Envoyer » ouvre le partage Android : choisis l'appli <b>Claude</b>, puis envoie le message.</div>
    </div>
    <div class="card">
      <div class="step-label">2 · Rapporter la réponse</div>
      <div class="hint">${mode === 'plan' ? 'Dans Claude, appuie sur l\'icône copier du bloc de code json, puis reviens ici.' : 'Copie la réponse de Claude si tu veux la garder dans tes notes.'}</div>
      <textarea class="input mt" id="cPaste" rows="3" placeholder="Colle ici la réponse de Claude">${esc(pasted)}</textarea>
      <div class="actions">
        <button class="btn ghost" data-c-paste>Coller</button>
        ${mode === 'plan' ? '<button class="btn primary" data-c-read>Lire le plan</button>' : '<button class="btn primary" data-c-note>Enregistrer en note</button>'}
      </div>
      ${mode === 'plan' ? '<div class="center"><button class="text-btn small" data-c-note>ou enregistrer la réponse en note</button></div>' : ''}
    </div>`;

  if (plan && mode === 'plan') {
    const gname = (id) => state.goals.find(g => g.id === id)?.title;
    const total = plan.tasks.length + plan.routines.length;
    if (plan.routines.length) html += `<div class="section-title">Routines proposées</div>` + plan.routines.map((r, i) => row('r' + i, r.title, [freqLabel(r) + (r.time ? ' à ' + r.time : ''), gname(r.goalId) && '🎯 ' + gname(r.goalId)], r.why)).join('');
    if (plan.tasks.length) html += `<div class="section-title">Tâches proposées</div>` + plan.tasks.map((t, i) => row('t' + i, t.title, [t.due ? new Date(t.due + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) : 'sans date', gname(t.goalId) && '🎯 ' + gname(t.goalId), t.subtasks.length ? `${t.subtasks.length} sous-tâches` : null], t.why)).join('');
    if (total) html += `<div class="actions"><button class="btn ghost" data-c-all>${sel.size === total ? 'Tout décocher' : 'Tout cocher'}</button><button class="btn primary" data-c-add ${sel.size ? '' : 'disabled'}>Ajouter (${sel.size})</button></div>`;
  }
  main.innerHTML = html;
  const q = $('cQuestion'); if (q) { autosize(q); q.oninput = () => { question = q.value; }; }
  const p = $('cPaste'); if (p) { autosize(p); p.oninput = () => { pasted = p.value; }; }
  return 'Avec ton abonnement Claude';
}
function row(id, title, meta, why) {
  const on = sel.has(id);
  return `<div class="plan-row ${on ? 'on' : ''}" data-c-item="${id}">
    <span class="mini-check">${on ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>' : ''}</span>
    <div class="task-body"><div class="task-title">${esc(title)}</div>
      <div class="meta">${meta.filter(Boolean).map(m => `<span>${esc(m)}</span>`).join('')}</div>
      ${why ? `<div class="task-notes">${esc(why)}</div>` : ''}</div></div>`;
}

export function onCoachClick(e) {
  const m = e.target.closest('[data-c-mode]'); if (m) { mode = m.dataset.cMode; rerender(); return true; }
  const w = e.target.closest('[data-c-weeks]'); if (w) { weeks = w.dataset.cWeeks; rerender(); return true; }
  if (e.target.closest('[data-c-notes]')) { state.settings.coachNotes = !state.settings.coachNotes; save(); rerender(); return true; }
  if (e.target.closest('[data-c-send]')) { sendToClaude(); return true; }
  if (e.target.closest('[data-c-copy]')) { copyOnly(); return true; }
  if (e.target.closest('[data-c-paste]')) { pasteFromClipboard(); return true; }
  if (e.target.closest('[data-c-read]')) { readPasted(); return true; }
  if (e.target.closest('[data-c-note]')) { saveAsNote(); return true; }
  const it = e.target.closest('[data-c-item]');
  if (it) { const id = it.dataset.cItem; sel.has(id) ? sel.delete(id) : sel.add(id); rerender(); return true; }
  if (e.target.closest('[data-c-all]')) {
    const all = [...plan.routines.map((_, i) => 'r' + i), ...plan.tasks.map((_, i) => 't' + i)];
    sel = sel.size === all.length ? new Set() : new Set(all); rerender(); return true;
  }
  if (e.target.closest('[data-c-add]')) { addPlan(); return true; }
  return false;
}
export function initCoach(render) { rerender = render; }
export const _test = { buildPrompt: () => buildPrompt(), setMode: (m) => { mode = m; }, setPasted: (t) => { pasted = t; }, ref };
