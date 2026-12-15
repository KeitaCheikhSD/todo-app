// Section Coran : Lire (verset par verset, arabe + français, audio Al-Husary), Mémoriser, Réviser, Progrès
import { state, save, todayIso, isoDay, addDays, parseDay } from './store.js';
import { $, esc, toast, vibrate, openSheet, closeSheets } from './ui.js';
import * as Q from './qdata.js';
import * as A from './qplayer.js';

let tab = 'read', rerender = () => {}, viewPage = null, session = null, filter = 'all', search = '', setupSel = null, dlFr = null, dlAudio = {}, dlTf = null;
const AR_DIGITS = (n) => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const ready = () => !!Q.meta();

// ---------- Lecteur audio (moteur dans qplayer.js) ----------
export const stopAudio = () => A.stop();
function highlight() {
  document.querySelectorAll('.qv.playing').forEach(el => el.classList.remove('playing'));
  const c = A.current(); renderPlayer(); if (!c) return;
  for (const [s, a] of (c.phase === 'pause' ? [] : [[c.s, c.a]])) {
    const el = document.querySelector(`.qv[data-v="${s}:${a}"]`);
    if (el) { el.classList.add('playing'); if (document.visibilityState === 'visible') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
}
let lastPageFollow = null;
A.onChange(() => {
  const c = A.current();
  // En lecture continue, la page suit la récitation
  if (c && tab === 'read' && !session && Q.meta() && document.visibilityState === 'visible') {
    const p = Q.pageOf(c.s, c.a);
    if (p !== viewPage && lastPageFollow !== p) { lastPageFollow = p; viewPage = p; rerender(); return; }
  }
  highlight();
});
A.onFail(() => toast('Audio indisponible : vérifie ta connexion'));
function renderPlayer() {
  const bar = $('qPlayer'); if (!bar) return;
  const c = A.current();
  bar.hidden = !c; if (!c) return;
  const reps = c.reps !== 1 ? ` · ${c.rep}/${c.reps || '∞'}` : '';
  const rng = c.rangeReps !== 1 ? ` · tour ${c.rangeRep}/${c.rangeReps || '∞'}` : '';
  bar.querySelector('[data-qp-label]').textContent = c.phase === 'pause' ? '🗣️ À toi de répéter…' : `${Q.surah(c.s).tr} · ${c.a}${c.group.length > 1 ? ' (chaîne)' : ''}${reps}${rng}`;
  bar.querySelector('[data-qp-sub]').textContent = [c.label, c.sleepAt ? `⏾ ${Math.max(0, Math.ceil((c.sleepAt - Date.now()) / 60000))} min` : c.sleepSurah ? '⏾ fin de sourate' : ''].filter(Boolean).join(' · ');
  bar.querySelector('[data-qp-toggle]').textContent = A.isPlaying() ? '⏸' : '▶';
}
setInterval(() => { if (A.current()?.sleepAt) renderPlayer(); }, 30000);

// Feuille « Écoute » : plage, répétitions, pause, chaînage, vitesse, minuteur
let aud = null; // { mode: 'range'|'known'|'due', s, a1, a2 }
function openAudioSheet(init) {
  if (init) aud = { mode: 'range', ...init };
  aud ||= { mode: 'range', s: 1, a1: 1, a2: 7 };
  const c = A.cfg(), S = Q.surah(aud.s);
  const known = Object.values(Q.qs().mem).filter(m => m.status === 'known').length, due = Q.dueRevisions().filter(x => x.isDue).length;
  const chips = (key, opts) => opts.map(([v, l]) => `<button class="chip sm ${c[key] === v ? 'active' : ''}" data-qa="${key}" data-val='${JSON.stringify(v)}'>${l}</button>`).join('');
  const vopts = (sel) => Array.from({ length: S.v }, (_, i) => `<option value="${i + 1}" ${sel === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('');
  $('qAudioBody').innerHTML = `
    <div class="sheet-title">🎧 Écoute</div>
    <div class="seg qa-mode">${[['range', 'Sourate'], ['known', `Connues (${known})`], ['due', `À réviser (${due})`]].map(([k, l]) => `<button data-qa-mode="${k}" class="${aud.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${aud.mode === 'range' ? `
      <div class="field"><select class="input" id="qaSurah">${Q.meta().surahs.map(x => `<option value="${x.n}" ${x.n === aud.s ? 'selected' : ''}>${x.n}. ${esc(x.tr)} (${x.v})</option>`).join('')}</select></div>
      <div class="qa-range"><label>Du verset</label><select class="input" id="qaA1">${vopts(aud.a1)}</select><label>au</label><select class="input" id="qaA2">${vopts(aud.a2)}</select><button class="chip sm" data-qa-all>Toute</button></div>`
    : `<div class="hint">${aud.mode === 'known' ? 'Toutes tes sourates mémorisées, l\'une après l\'autre.' : due ? 'Les sourates prévues en révision aujourd\'hui.' : 'Aucune révision prévue aujourd\'hui.'}</div>`}
    <div class="qa-label">Répéter chaque verset</div><div class="qa-chips">${chips('verseReps', [[1, '1×'], [2, '2×'], [3, '3×'], [5, '5×'], [10, '10×'], [0, '∞']])}</div>
    <div class="qa-label">Répéter ${aud.mode === 'range' ? 'la plage' : 'la liste'}</div><div class="qa-chips">${chips('rangeReps', [[1, '1×'], [2, '2×'], [3, '3×'], [5, '5×'], [0, '∞']])}</div>
    <div class="qa-label">Pause entre les versets</div><div class="qa-chips">${chips('pause', [['none', 'Aucune'], ['2', '2 s'], ['5', '5 s'], ['10', '10 s'], ['same', 'Durée du verset']])}</div>
    <div class="qa-row"><div><b>Chaînage</b><small>v1, v2, v1+v2, v3, v2+v3…</small></div><button class="switch ${c.chain ? 'on' : ''}" data-qa-chain aria-label="Chaînage"></button></div>
    <div class="qa-label">Vitesse</div><div class="qa-chips">${chips('speed', [[0.75, '0,75×'], [0.9, '0,9×'], [1, '1×'], [1.1, '1,1×'], [1.25, '1,25×']])}</div>
    <div class="qa-label">Arrêt automatique</div><div class="qa-chips">${chips('sleep', [[0, 'Non'], [15, '15 min'], [30, '30 min'], [60, '1 h'], ['surah', 'Fin de sourate']])}</div>
    <div class="actions"><button class="btn primary wide" data-qa-go>▶ Lancer</button></div>
    ${A.active() ? '<div class="hint center">Les réglages s\'appliquent tout de suite à la lecture en cours.</div>' : ''}`;
  const sel = $('qaSurah');
  if (sel) {
    sel.onchange = () => { aud.s = +sel.value; aud.a1 = 1; aud.a2 = Q.surah(aud.s).v; openAudioSheet(); };
    $('qaA1').onchange = () => { aud.a1 = +$('qaA1').value; if (aud.a2 < aud.a1) aud.a2 = aud.a1; openAudioSheet(); };
    $('qaA2').onchange = () => { aud.a2 = +$('qaA2').value; if (aud.a1 > aud.a2) aud.a1 = aud.a2; openAudioSheet(); };
  }
  if (!$('qAudioSheet').classList.contains('open')) openSheet('qAudioSheet');
}
function launchAudio() {
  let src;
  if (aud.mode === 'range') src = { verses: A.rangeVerses(aud.s, aud.a1, aud.a2), label: aud.a1 === 1 && aud.a2 === Q.surah(aud.s).v ? Q.surah(aud.s).tr : `${Q.surah(aud.s).tr} ${aud.a1}-${aud.a2}` };
  else src = { verses: A.playlistVerses(aud.mode), label: aud.mode === 'known' ? 'Mes sourates connues' : 'Révisions du jour' };
  if (!src.verses.length) return toast('Rien à écouter pour l\'instant');
  closeSheets(); A.start(src);
}
function onAudioSheetClick(e) {
  const m = e.target.closest('[data-qa-mode]'); if (m) { aud.mode = m.dataset.qaMode; return openAudioSheet(); }
  const ch = e.target.closest('[data-qa]'); if (ch) { A.cfg()[ch.dataset.qa] = JSON.parse(ch.dataset.val); A.settingsChanged(); vibrate(8); return openAudioSheet(); }
  if (e.target.closest('[data-qa-chain]')) { const c = A.cfg(); c.chain = !c.chain; A.settingsChanged(); return openAudioSheet(); }
  if (e.target.closest('[data-qa-all]')) { aud.a1 = 1; aud.a2 = Q.surah(aud.s).v; return openAudioSheet(); }
  if (e.target.closest('[data-qa-go]')) return launchAudio();
}
// Lecture rapide depuis un verset : jusqu'à la fin de la sourate, avec tes réglages
function quickPlay(s, a) { A.start({ verses: A.rangeVerses(s, a, Q.surah(s).v), label: Q.surah(s).tr }); }

// ---------- Rendu ----------
export async function renderCoran(main) {
  if (!ready() || !Q.arabicLoaded()) {
    main.innerHTML = '<div class="empty">Chargement du Coran…</div>';
    await Promise.all([Q.loadMeta(), Q.loadArabic()]); rerender(); return 'Coran';
  }
  if (Q.qs().prefs.showTr) await Q.loadTranslit().catch(() => {});
  const q = Q.qs();
  if (!q.setup) return renderSetup(main);
  if (session) return renderSession(main);
  const tabs = `<div class="seg q-tabs">${[['read', '📖 Lire'], ['mem', '🧠 Mémoriser'], ['rev', '🔁 Réviser'], ['stats', '📈 Progrès']].map(([k, n]) => `<button data-q-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'read') body = await renderRead();
  if (tab === 'mem') body = renderMem();
  if (tab === 'rev') body = renderRev();
  if (tab === 'stats') body = await renderStats();
  main.innerHTML = tabs + body + playerHtml();
  renderPlayer(); highlight();
  const s = $('qSearch'); if (s) { s.oninput = () => { search = s.value; rerender(); }; if (search) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
  const go = $('qGoPage'); if (go) go.onchange = () => { const p = Math.max(1, Math.min(604, Number(go.value) || 1)); viewPage = p; rerender(); window.scrollTo({ top: 0 }); };
  const gs = $('qGoSurah'); if (gs) gs.onchange = () => { if (gs.value) { viewPage = Q.firstPageOfSurah(+gs.value); rerender(); window.scrollTo({ top: 0 }); } };
  return { read: `Page ${viewPage} sur 604`, mem: `${Q.knownCount()} sourates mémorisées`, rev: `${Q.dueRevisions().filter(x => x.isDue).length} à réviser aujourd'hui`, stats: 'Ta progression' }[tab];
}
const playerHtml = () => `<div class="q-player" id="qPlayer" hidden><button data-qp-prev aria-label="Précédent">⏮</button><button class="qp-main" data-qp-toggle aria-label="Lecture">⏸</button><button data-qp-next aria-label="Suivant">⏭</button><div class="qp-text" data-qp-settings><span data-qp-label></span><small data-qp-sub></small></div><button data-qp-settings aria-label="Réglages">⚙</button><button data-qp-stop aria-label="Arrêter">✕</button></div>`;

function verseHtml(s, a, fr, { mask = false, tf = null } = {}) {
  const hard = Q.qs().hard[`${s}:${a}`];
  const t = fr?.find(x => x.a === a), x = tf?.find(r => r.a === a);
  return `<div class="qv ${hard ? 'hard' : ''}" data-v="${s}:${a}">
    <div class="qv-ar ${mask ? 'masked' : ''}" style="font-size:${Q.qs().prefs.size}px">${esc(Q.arabic(s, a))} <span class="qv-num">﴿${AR_DIGITS(a)}﴾</span></div>
    ${Q.qs().prefs.showTr && Q.translit(s, a) && !mask ? `<div class="qv-tr">${esc(Q.translit(s, a))}</div>` : ''}
    ${Q.qs().prefs.showFr && t ? `<div class="qv-fr">${esc(t.t)}</div>${t.f ? `<details class="qv-notes"><summary>Notes</summary>${esc(t.f).replace(/\n/g, '<br>')}</details>` : ''}` : ''}
    ${x && !mask ? tfBox(x) : ''}
    <div class="qv-tools"><span class="qv-ref">${s}:${a}</span><button data-q-tf="${s}:${a}" aria-label="Tafsir">📘</button><button data-q-play="${s}:${a}" aria-label="Écouter">▶</button><button data-q-hard="${s}:${a}" class="${hard ? 'on' : ''}" aria-label="Verset difficile">⚑</button></div>
  </div>`;
}
// Bloc d'explication (Résumé de l'Exégèse) sous un verset
const tfText = (x) => esc(x.t).replace(/\n/g, '<br>') + (x.f ? `<div class="tf-notes">${esc(x.f).replace(/\n/g, '<br>')}</div>` : '');
const tfBox = (x, title = '📘 Tafsir') => `<div class="tf-box"><div class="tf-h">${title} <small>Résumé de l'Exégèse · QuranEnc</small></div><div class="tf-t">${tfText(x)}</div></div>`;
const TF_OFFLINE = '<div class="hint">📘 Tafsir indisponible hors connexion : il se télécharge au premier usage (ou dans Progrès › Sources).</div>';
function surahHeader(n) {
  const s = Q.surah(n);
  return `<div class="q-surah"><div class="q-surah-ar">${esc(s.ar)}</div><div class="q-surah-fr">${n}. ${esc(s.tr)} · ${esc(s.fr)}</div><div class="hint" style="margin:2px 0 0">${s.v} versets · ${s.type === 'M' ? 'mecquoise' : 'médinoise'}</div></div>
    ${n !== 1 && n !== 9 ? `<div class="q-basmala">${esc(Q.BASMALA())}</div>` : ''}`;
}

async function renderRead() {
  const q = Q.qs();
  viewPage ||= q.read.page;
  const verses = Q.versesOfPage(viewPage);
  const surahs = [...new Set(verses.map(v => v[0]))];
  const frs = {}; for (const n of surahs) frs[n] = await Q.frSurah(n);
  const frMissing = surahs.some(n => !frs[n]);
  const tfs = {}; if (q.prefs.showTf) for (const n of surahs) tfs[n] = await Q.tafsirSurah(n).catch(() => null);
  const tfMissing = q.prefs.showTf && surahs.some(n => !tfs[n]);
  const [s0, a0] = verses[0];
  let html = `
    <div class="q-nav">
      <button class="icon-btn" data-q-page="1" aria-label="Page suivante">‹</button>
      <div class="q-nav-mid"><b>Page ${viewPage}</b><small>Juz ${Q.juzOf(s0, a0)} · ${surahs.map(n => esc(Q.surah(n).tr)).join(', ')}</small></div>
      <button class="icon-btn" data-q-page="-1" aria-label="Page précédente">›</button>
    </div>
    <div class="q-go"><select class="input" id="qGoSurah"><option value="">Aller à une sourate…</option>${Q.meta().surahs.map(s => `<option value="${s.n}">${s.n}. ${esc(s.tr)}</option>`).join('')}</select>
      <input class="input" id="qGoPage" type="number" min="1" max="604" placeholder="Page" inputmode="numeric">
      <button class="chip sm ${q.prefs.showTr ? 'active' : ''}" data-q-tr>Phon.</button><button class="chip sm ${q.prefs.showFr ? 'active' : ''}" data-q-fr>FR</button><button class="chip sm ${q.prefs.showTf ? 'active' : ''}" data-q-tfmode>Tafsir</button></div>
    ${frMissing ? frBanner() : ''}${tfMissing ? TF_OFFLINE : ''}
    <button class="btn ghost wide q-listen" data-q-listen>🎧 Écouter…</button>`;
  for (const [s, a] of verses) { if (a === 1) html += surahHeader(s); html += verseHtml(s, a, frs[s], { tf: tfs[s] }); }
  html += viewPage === q.read.page
    ? `<div class="actions"><button class="btn primary" data-q-readdone>✓ J'ai lu cette page</button></div>`
    : `<div class="actions"><button class="btn ghost" data-q-resume>↩ Revenir à ma page (${q.read.page})</button>${viewPage > q.read.page ? `<button class="btn ghost" data-q-setpos>📌 Reprendre ici</button>` : ''}</div>`;
  html += `<div class="hint center">Ta lecture : page ${q.read.page} / 604 · aujourd'hui ${Q.readingStats().today} page(s)</div>`;
  return html;
}
function frBanner() {
  if (dlFr) return `<div class="card q-dl"><b>Téléchargement de la traduction…</b><div class="bar"><i style="width:${Math.round(dlFr.done / dlFr.total * 100)}%"></i></div><div class="hint">${dlFr.done} / ${dlFr.total} sourates</div></div>`;
  return `<div class="card q-dl"><b>Traduction française (Hamidullah)</b><div class="hint">À télécharger une fois depuis QuranEnc.com (environ 2,5 Mo), puis disponible sans connexion.</div><div class="actions"><button class="btn primary" data-q-dlfr>Télécharger</button></div></div>`;
}

function memRow(s) {
  const m = Q.memOf(s.n);
  const st = { known: ['✓', 'mémorisée'], learning: ['…', `en cours ${m.learned || 0}/${s.v}`], todo: ['', 'à apprendre'] }[m.status];
  return `<button class="q-row ${m.status}" data-q-surah="${s.n}"><span class="q-n">${s.n}</span><span class="q-names"><b>${esc(s.tr)}</b><small>${esc(s.fr)} · ${s.v} versets</small></span><span class="q-ar">${esc(s.ar)}</span><span class="q-st">${st[1]}</span></button>`;
}
function renderMem() {
  const known = Q.knownCount(), g = state.goals.find(x => !x.done && x.metric && /sourate/i.test((x.metric.unit || '') + x.title));
  const target = g?.metric?.target || 20;
  const lr = Q.learning(), next = Q.nextToLearn();
  let list = Q.meta().surahs.slice().reverse();
  if (filter !== 'all') list = list.filter(s => Q.memOf(s.n).status === filter);
  const qq = search.trim().toLowerCase();
  if (qq) list = list.filter(s => (s.tr + ' ' + s.fr + ' ' + s.n).toLowerCase().includes(qq) || s.ar.includes(qq));
  return `
    <div class="card q-summary"><div class="pc-row"><span>Sourates mémorisées</span><b>${known} / ${target}</b></div><div class="bar"><i style="width:${Math.min(100, known / target * 100)}%"></i></div>
      <div class="hint">${known >= target ? '🎉 Palier atteint : pense à relever ta cible dans Vision' : `Encore ${target - known} pour ton palier`}</div></div>
    ${lr.map(l => `<div class="card q-learning"><div><b>🧠 ${esc(Q.surah(l.n).tr)}</b><small>versets appris : ${l.learned || 0} / ${Q.surah(l.n).v}</small><div class="bar"><i style="width:${(l.learned || 0) / Q.surah(l.n).v * 100}%"></i></div></div><button class="btn primary" data-q-learn="${l.n}">▶ Continuer</button></div>`).join('')}
    ${!lr.length && next ? `<div class="card q-learning"><div><b>Prochaine : ${esc(Q.surah(next).tr)}</b><small>${esc(Q.surah(next).fr)} · ${Q.surah(next).v} versets</small></div><button class="btn primary" data-q-start="${next}">Commencer</button></div>` : ''}
    ${known ? '<button class="btn ghost wide q-listen" data-q-plist="known">🎧 Écouter mes sourates connues</button>' : ''}
    <div class="q-filters">${[['all', 'Toutes'], ['known', 'Mémorisées'], ['learning', 'En cours'], ['todo', 'À apprendre']].map(([k, n]) => `<button class="chip sm ${filter === k ? 'active' : ''}" data-q-filter="${k}">${n}</button>`).join('')}</div>
    <input class="input" id="qSearch" placeholder="Rechercher une sourate" value="${esc(search)}">
    <div class="q-list">${list.map(memRow).join('') || '<div class="hint center">Aucune sourate</div>'}</div>`;
}
function renderRev() {
  const all = Q.dueRevisions(), due = all.filter(x => x.isDue), later = all.filter(x => !x.isDue);
  const hard = Object.keys(Q.qs().hard);
  const dLabel = (iso) => { const n = Math.round((parseDay(iso) - parseDay(todayIso())) / 864e5); return n <= 0 ? "aujourd'hui" : n === 1 ? 'demain' : `dans ${n} j`; };
  const last = (m) => m.history?.length ? { easy: '😊', hesit: '😐', hard: '😣' }[m.history[m.history.length - 1].q] : '';
  return `
    ${!all.length ? '<div class="empty"><div class="big">🔁</div>Marque des sourates comme mémorisées pour les réviser ici.</div>' : ''}
    ${due.length ? `<div class="section-title">À réviser aujourd'hui (${due.length})</div>` + due.map(x => `<div class="card q-rev"><div><b>${esc(Q.surah(x.n).tr)}</b><small>${Q.surah(x.n).v} versets · ${x.last ? 'dernière révision ' + new Date(x.last + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : 'jamais révisée'} ${last(x)}</small></div><button class="btn primary" data-q-revise="${x.n}">▶ Réviser</button></div>`).join('')
      : all.length ? '<div class="card"><b>✓ Rien à réviser aujourd\'hui</b><div class="hint">Tu peux quand même réviser une sourate ci-dessous.</div></div>' : ''}
    ${due.length ? '<button class="btn ghost wide q-listen" data-q-plist="due">🎧 Écouter les révisions du jour</button>' : ''}
    ${hard.length ? `<div class="section-title">⚑ Versets difficiles (${hard.length})</div><div class="q-hardlist">${hard.slice(0, 30).map(k => { const [s, a] = k.split(':').map(Number); return `<button class="chip sm" data-q-hardgo="${k}">${esc(Q.surah(s).tr)} ${a}</button>`; }).join('')}</div>` : ''}
    ${later.length ? `<div class="section-title">Prochaines révisions</div>` + later.map(x => `<button class="q-row known" data-q-revise="${x.n}"><span class="q-names"><b>${esc(Q.surah(x.n).tr)}</b><small>${dLabel(x.due)} ${last(x)}</small></span><span class="q-ar">${esc(Q.surah(x.n).ar)}</span></button>`).join('') : ''}
    <div class="hint center">Après chaque révision, note-la : plus c'est facile, plus la prochaine révision est espacée.</div>`;
}
async function renderStats() {
  const r = Q.readingStats(), info = await Q.frInfo(), frN = await Q.frCount(), q = Q.qs(), tfN = await Q.tafsirCount(), tfInfo = await Q.tafsirInfo();
  const days = Array.from({ length: 28 }, (_, i) => { const d = isoDay(addDays(new Date(), i - 27)); const n = q.readLog[d] || 0; return `<i class="${n >= 4 ? 'l3' : n >= 2 ? 'l2' : n ? 'l1' : ''}" title="${d}"></i>`; }).join('');
  const learnedVerses = Object.entries(q.mem).reduce((a, [n, m]) => a + (m.status === 'known' ? Q.surah(+n).v : m.learned || 0), 0);
  return `
    <div class="card"><div class="card-title">📖 Ta khatma</div>
      <div class="pc-row"><span>Page ${r.page} / 604</span><b>${r.pct} %</b></div><div class="bar"><i style="width:${r.pct}%"></i></div>
      <div class="stats mt"><div class="stat"><b>${r.perDay ? r.perDay.toFixed(1).replace('.', ',') : '–'}</b><span>pages / jour (14 j)</span></div><div class="stat"><b>🔥 ${r.streak}</b><span>jours d'affilée</span></div><div class="stat"><b>${r.khatmas}</b><span>khatma terminée${r.khatmas > 1 ? 's' : ''}</span></div></div>
      <div class="hint">${r.eta ? `À ce rythme, fin estimée le ${r.eta.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Lis quelques pages pour estimer ta date de fin.'}</div>
      <div class="q-heat">${days}</div><div class="hint">4 dernières semaines</div></div>
    <div class="card"><div class="card-title">🧠 Mémorisation</div>
      <div class="stats"><div class="stat"><b>${Q.knownCount()}</b><span>sourates</span></div><div class="stat"><b>${learnedVerses}</b><span>versets</span></div><div class="stat"><b>${Q.revisedThisWeek()}</b><span>révisions (7 j)</span></div></div></div>
    <div class="card"><div class="card-title">Réglages</div>
      <div class="field"><label>Taille du texte arabe</label><div class="stepper"><button data-q-size="-2">−</button><b>${q.prefs.size}</b><button data-q-size="2">+</button></div></div>
      <div class="field"><label>Répétitions par verset (mémorisation)</label><div class="stepper"><button data-q-loop="-1">−</button><b>${q.prefs.loop}×</b><button data-q-loop="1">+</button></div></div>
      <button class="btn ghost wide" data-q-resetup>Modifier mes sourates connues</button></div>
    <div class="card q-sources"><div class="card-title">Sources</div>
      <p>Texte arabe : texte uthmani de QuranEnc.com (Complexe du Roi Fahd), via le paquet quran-json (CC BY 4.0). Texte non modifié.</p>
      <p>Traduction : Muhammad Hamidullah, publiée par <a href="https://quranenc.com/fr/browse/french_hameedullah" target="_blank" rel="noopener">QuranEnc.com</a>${info?.version ? `, version ${esc(info.version)}` : ''}. ${frN === 114 ? 'Téléchargée.' : `${frN}/114 sourates téléchargées.`}</p>
      <p>Tafsir : « Résumé de l'Exégèse du noble Coran » (Al-Mukhtasar fi Tafsir al-Quran), traduction française publiée par <a href="https://quranenc.com/fr/browse/french_mokhtasar" target="_blank" rel="noopener">QuranEnc.com</a>, texte non modifié. ${tfN === 114 ? 'Téléchargé' : `${tfN}/114 sourates sur le téléphone`}${tfInfo?.at ? ` (le ${new Date(tfInfo.at).toLocaleDateString('fr-FR')})` : ''}.</p>
      <p>Récitation : Mahmoud Khalil Al-Husary (Islamic Network, EveryAyah).</p>
      <p>Phonétique : Tanzil.net (translittération anglaise), via quran-json.</p>
      <p>Police : Amiri Quran (SIL Open Font License 1.1). Pagination : Mushaf de Médine, 604 pages (quran-meta).</p>
      <div class="actions"><button class="btn ghost" data-q-frcheck>Vérifier la traduction</button>${frN < 114 ? '<button class="btn primary" data-q-dlfr>Télécharger</button>' : ''}</div>
      ${tfN < 114 ? `<div class="actions"><button class="btn ghost" data-q-dltf ${dlTf ? 'disabled' : ''}>${dlTf ? `📘 ${dlTf.done} / 114…` : '📘 Tout télécharger le tafsir'}</button></div>` : ''}</div>`;
}

// ---------- Configuration : sourates déjà connues ----------
function renderSetup(main) {
  const q = Q.qs();
  setupSel ||= new Set(Object.entries(q.mem).filter(([, m]) => m.status === 'known').map(([n]) => +n));
  const list = Q.meta().surahs.slice().reverse();
  main.innerHTML = `
    <div class="card"><div class="card-title">📖 Bienvenue dans ta section Coran</div>
      <div class="hint">Coche les sourates que tu connais déjà par cœur. Elles alimenteront tes révisions et ton compteur de mémorisation.</div></div>
    <div class="q-setup-count">${setupSel.size} sélectionnée${setupSel.size > 1 ? 's' : ''}</div>
    <div class="q-list">${list.map(s => `<button class="q-row ${setupSel.has(s.n) ? 'known' : ''}" data-q-pick="${s.n}"><span class="mini-check">${setupSel.has(s.n) ? '✓' : ''}</span><span class="q-names"><b>${s.n}. ${esc(s.tr)}</b><small>${esc(s.fr)} · ${s.v} versets</small></span><span class="q-ar">${esc(s.ar)}</span></button>`).join('')}</div>
    <div class="q-setup-bar"><button class="btn primary" data-q-setupok>Valider (${setupSel.size})</button></div>`;
  return 'Coran';
}

// ---------- Session de mémorisation / révision ----------
export function inSession() { return !!session; }
export function closeSession() { session = null; stopAudio(); rerender(); }
async function renderSession(main) {
  const S = Q.surah(session.n), fr = await Q.frSurah(session.n), q = Q.qs();
  const tf = session.tf ? await Q.tafsirSurah(session.n).catch(() => null) : null, hidden = session.mask && !session.revealed;
  const a = session.a, learn = session.kind === 'learn';
  const m = Q.memOf(session.n);
  const done = session.finished;
  main.innerHTML = `
    <div class="qs-head"><button class="icon-btn" data-qs-close aria-label="Fermer">✕</button><div><b>${learn ? '🧠 Mémoriser' : '🔁 Réviser'} ${esc(S.tr)}</b><small>Verset ${a} / ${S.v}${learn ? ` · appris ${m.learned || 0}` : ''}</small></div></div>
    <div class="bar"><i style="width:${a / S.v * 100}%"></i></div>
    ${done ? (learn
      ? `<div class="card center qs-end"><div class="big">🎉</div><b>Tu as parcouru toute la sourate</b><div class="hint">Si tu peux la réciter en entier, marque-la comme mémorisée : ton compteur avancera.</div><div class="actions"><button class="btn ghost" data-qs-restart>Recommencer</button><button class="btn primary" data-qs-known>✓ Mémorisée</button></div></div>`
      : `<div class="card center qs-end"><b>Comment s'est passée la révision ?</b><div class="hint">La prochaine révision s'adapte à ta réponse.</div><div class="qs-rate"><button class="btn ghost" data-qs-rate="easy">😊 Facile</button><button class="btn ghost" data-qs-rate="hesit">😐 Hésitations</button><button class="btn ghost" data-qs-rate="hard">😣 À retravailler</button></div></div>`)
    : `
    ${a === 1 && session.n !== 1 && session.n !== 9 ? `<div class="q-basmala">${esc(Q.BASMALA())}</div>` : ''}
    <div class="qs-verse" data-qs-reveal>${verseHtml(session.n, a, fr, { mask: session.mask && !session.revealed })}</div>
    ${session.mask && !session.revealed ? '<div class="hint center">Récite de mémoire, puis touche le verset pour vérifier</div>' : ''}
    ${session.tf && !hidden ? (tf?.find(r => r.a === a) ? tfBox(tf.find(r => r.a === a), '📘 Ce que tu apprends') : TF_OFFLINE) : ''}
    <div class="qs-ctrl">
      <button class="btn ghost" data-qs-prev ${a <= 1 ? 'disabled' : ''}>⏮</button>
      <button class="btn primary" data-qs-listen>▶ Écouter ${q.prefs.loop}×</button>
      <button class="btn ghost" data-qs-next>⏭</button>
    </div>
    <div class="qs-ctrl">
      <button class="btn ghost ${session.mask ? 'on' : ''}" data-qs-mask>${session.mask ? '👁 Afficher' : '🙈 Masquer'}</button>
      <button class="btn ghost ${q.prefs.showTr ? 'on' : ''}" data-q-tr>Phon.</button>
      <button class="btn ghost ${session.tf ? 'on' : ''}" data-qs-tf>📘 Comprendre</button>
      <button class="btn ghost" data-qs-loopm>${q.prefs.loop}× ⟳</button>
      ${learn ? '<button class="btn primary" data-qs-ok>✓ Je le connais</button>' : '<button class="btn ghost" data-qs-flag>⚑</button>'}
    </div>`}
    ${playerHtml()}`;
  renderPlayer();
  return learn ? 'Mémorisation' : 'Révision';
}
function openSession(n, kind, a) {
  const m = Q.memOf(n);
  if (kind === 'learn' && m.status !== 'learning') Q.setStatus(n, 'learning');
  session = { n, kind, a: a || (kind === 'learn' ? Math.min(Q.surah(n).v, (m.learned || 0) + 1) : 1), mask: kind === 'revise', revealed: false, finished: false, tf: !!Q.qs().prefs.sessionTf };
  closeSheets(); stopAudio(); rerender(); window.scrollTo({ top: 0 });
}
function sessionGo(d) {
  const S = Q.surah(session.n);
  stopAudio();
  if (session.a + d > S.v) { session.finished = true; }
  else session.a = Math.max(1, session.a + d);
  session.revealed = false; rerender(); window.scrollTo({ top: 0 });
}

// ---------- Feuille sourate ----------
let sheetN = null;
async function openSurahSheet(n) {
  sheetN = n;
  const s = Q.surah(n), m = Q.memOf(n), dl = await Q.surahAudioDownloaded(n);
  $('qSurahBody').innerHTML = `
    <div class="q-surah sheet"><div class="q-surah-ar">${esc(s.ar)}</div><div class="q-surah-fr">${n}. ${esc(s.tr)} · ${esc(s.fr)}</div><div class="hint" style="margin:2px 0 0">${s.v} versets · page ${Q.firstPageOfSurah(n)} · ${s.type === 'M' ? 'mecquoise' : 'médinoise'}</div></div>
    <div class="seg" id="qStatus">${[['todo', 'À apprendre'], ['learning', 'En cours'], ['known', 'Mémorisée']].map(([k, l]) => `<button data-qst="${k}" class="${m.status === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="q-sheet-actions">
      <button class="btn primary" data-qs-act="learn">🧠 ${m.status === 'learning' ? 'Continuer' : 'Mémoriser'}</button>
      ${m.status === 'known' ? '<button class="btn ghost" data-qs-act="revise">🔁 Réviser</button>' : ''}
      <button class="btn ghost" data-qs-act="read">📖 Lire</button>
      <button class="btn ghost" data-qs-act="listen">▶ Écouter</button>
    </div>
    <div class="q-dlrow"><span>🔊 Audio hors connexion : ${dlAudio[n] ? `${dlAudio[n].done}/${dlAudio[n].total}…` : dl.have === dl.total ? 'téléchargé ✓' : dl.have ? `${dl.have}/${dl.total}` : 'non'}</span>
      ${dl.have === dl.total ? '<button class="text-btn small danger" data-qs-act="deldl">Supprimer</button>' : `<button class="text-btn small" data-qs-act="dl">Télécharger</button>`}</div>
    <a class="btn ghost wide" href="https://quran.com/${n}" target="_blank" rel="noopener">🔗 Ouvrir sur Quran.com</a>`;
  openSheet('qSurahSheet');
}
async function onSheetClick(e) {
  const n = sheetN; if (!n) return;
  const st = e.target.closest('[data-qst]');
  if (st) { Q.setStatus(n, st.dataset.qst); vibrate(); openSurahSheet(n); rerender(); if (st.dataset.qst === 'known') toast(`${Q.surah(n).tr} mémorisée ✓ (${Q.knownCount()})`); return; }
  const b = e.target.closest('[data-qs-act]'); if (!b) return;
  const act = b.dataset.qsAct;
  if (act === 'learn') openSession(n, 'learn');
  if (act === 'revise') openSession(n, 'revise');
  if (act === 'read') { closeSheets(); tab = 'read'; viewPage = Q.firstPageOfSurah(n); rerender(); window.scrollTo({ top: 0 }); }
  if (act === 'listen') { closeSheets(); setTimeout(() => openAudioSheet({ s: n, a1: 1, a2: Q.surah(n).v }), 250); }
  if (act === 'dl') {
    dlAudio[n] = { done: 0, total: Q.surah(n).v }; openSurahSheet(n);
    try { await Q.downloadSurahAudio(n, (d, t) => { dlAudio[n] = { done: d, total: t }; if (sheetN === n && $('qSurahSheet').classList.contains('open')) { const el = $('qSurahBody').querySelector('.q-dlrow span'); if (el) el.textContent = `🔊 Audio hors connexion : ${d}/${t}…`; } }); toast('Audio téléchargé ✓'); }
    catch { toast('Téléchargement interrompu : vérifie ta connexion'); }
    delete dlAudio[n]; if (sheetN === n) openSurahSheet(n);
  }
  if (act === 'deldl') { await Q.deleteSurahAudio(n); toast('Audio supprimé'); openSurahSheet(n); }
}

// ---------- Fiche du tafsir (bouton 📘 d'un verset) ----------
let tfAt = null;
export async function openTafsir(s, a) {
  tfAt = [s, a];
  const fr = (await Q.frSurah(s))?.find(x => x.a === a);
  const head = `<div class="tf-top"><b>📘 Tafsir · ${esc(Q.surah(s).tr)} ${s}:${a}</b><button class="chip" data-tf-nav="-1" ${s === 1 && a === 1 ? 'disabled' : ''} aria-label="Verset précédent">‹</button><button class="chip" data-tf-nav="1" ${s === 114 && a === Q.surah(114).v ? 'disabled' : ''} aria-label="Verset suivant">›</button></div>
    <div class="qv-ar" style="font-size:24px">${esc(Q.arabic(s, a))} <span class="qv-num">﴿${AR_DIGITS(a)}﴾</span></div>${fr ? `<div class="qv-fr">${esc(fr.t)}</div>` : ''}`;
  $('tfBody').innerHTML = head + '<div class="tf-sec">Explication</div><div class="hint">Chargement…</div>';
  $('tfBody').onclick = onTfSheetClick;
  if (!$('tfSheet').classList.contains('open')) openSheet('tfSheet', () => { tfAt = null; });
  const x = await Q.tafsirOf(s, a).catch(() => undefined);
  if (!tfAt || tfAt[0] !== s || tfAt[1] !== a) return; // l'utilisateur a changé de verset entre-temps
  $('tfBody').innerHTML = head + '<div class="tf-sec">Explication</div>' + (x ? `<div class="tf-t">${tfText(x)}</div>` : x === null ? '<div class="hint">Pas d\'explication pour ce verset.</div>' : TF_OFFLINE)
    + '<div class="d-meta">Résumé de l\'Exégèse du noble Coran (Al-Mukhtasar) · QuranEnc.com</div>';
}
function onTfSheetClick(e) {
  const nav = e.target.closest('[data-tf-nav]'); if (!nav || !tfAt) return;
  let [s, a] = tfAt; a += Number(nav.dataset.tfNav);
  if (a < 1) { s--; a = Q.surah(s).v; } else if (a > Q.surah(s).v) { s++; a = 1; }
  if (s >= 1 && s <= 114) { openTafsir(s, a); $('tfSheet').scrollTop = 0; }
}
async function startTfDownload() {
  if (dlTf) return;
  dlTf = { done: await Q.tafsirCount() }; rerender();
  try { await Q.downloadAllTafsir((d) => { dlTf = { done: d }; const b = document.querySelector('[data-q-dltf]'); if (b) b.textContent = `📘 ${d} / 114…`; }); toast('Tafsir téléchargé ✓'); }
  catch { toast('Téléchargement interrompu : réessaie avec une connexion'); }
  dlTf = null; rerender();
}

// ---------- Événements ----------
async function startFrDownload() {
  if (dlFr) return;
  dlFr = { done: await Q.frCount(), total: 114 }; rerender();
  try { await Q.downloadFr((d, t) => { dlFr = { done: d, total: t }; const bar = document.querySelector('.q-dl .bar i'); if (bar) bar.style.width = Math.round(d / t * 100) + '%'; const h = document.querySelector('.q-dl .hint'); if (h) h.textContent = `${d} / ${t} sourates`; }); toast('Traduction téléchargée ✓'); }
  catch (e) { toast('Téléchargement interrompu : réessaie avec une connexion'); }
  dlFr = null; rerender();
}

export function onCoranClick(e) {
  const q = Q.qs();
  const t = e.target.closest('[data-q-tab]'); if (t) { tab = t.dataset.qTab; rerender(); window.scrollTo({ top: 0 }); return true; }
  // Configuration
  const pk = e.target.closest('[data-q-pick]'); if (pk) { const n = +pk.dataset.qPick; setupSel.has(n) ? setupSel.delete(n) : setupSel.add(n); vibrate(8); rerender(); return true; }
  if (e.target.closest('[data-q-setupok]')) {
    for (const s of Q.meta().surahs) { const m = Q.memOf(s.n); if (setupSel.has(s.n) && m.status !== 'known') Q.setStatus(s.n, 'known'); if (!setupSel.has(s.n) && m.status === 'known') Q.setStatus(s.n, 'todo'); }
    q.setup = true; setupSel = null; Q.syncMemGoal(); save(); tab = 'mem'; rerender(); toast(`${Q.knownCount()} sourates enregistrées ✓`); return true;
  }
  if (e.target.closest('[data-q-resetup]')) { q.setup = false; setupSel = null; rerender(); return true; }
  // Lecteur
  if (e.target.closest('[data-qp-toggle]')) { A.toggle(); return true; }
  if (e.target.closest('[data-qp-next]')) { A.next(); return true; }
  if (e.target.closest('[data-qp-prev]')) { A.prev(); return true; }
  if (e.target.closest('[data-qp-stop]')) { A.stop(); return true; }
  if (e.target.closest('[data-qp-settings]')) { openAudioSheet(); return true; }
  const plst = e.target.closest('[data-q-plist]'); if (plst) { openAudioSheet({ mode: plst.dataset.qPlist, s: 1, a1: 1, a2: 7 }); return true; }
  // Lire
  const pg = e.target.closest('[data-q-page]'); if (pg) { viewPage = Math.max(1, Math.min(604, viewPage + Number(pg.dataset.qPage))); rerender(); window.scrollTo({ top: 0 }); return true; }
  if (e.target.closest('[data-q-tr]')) { q.prefs.showTr = !q.prefs.showTr; save(); rerender(); return true; }
  if (e.target.closest('[data-q-fr]')) { q.prefs.showFr = !q.prefs.showFr; save(); rerender(); return true; }
  if (e.target.closest('[data-q-dlfr]')) { startFrDownload(); return true; }
  if (e.target.closest('[data-q-dltf]')) { startTfDownload(); return true; }
  if (e.target.closest('[data-q-tfmode]')) { q.prefs.showTf = !q.prefs.showTf; save(); rerender(); return true; }
  const tfb = e.target.closest('[data-q-tf]'); if (tfb) { const [s, a] = tfb.dataset.qTf.split(':').map(Number); openTafsir(s, a); return true; }
  if (e.target.closest('[data-q-listen]')) { const [s, a] = Q.versesOfPage(viewPage)[0]; openAudioSheet({ s, a1: a, a2: Q.surah(s).v }); return true; }
  const pl = e.target.closest('[data-q-play]'); if (pl) { const [s, a] = pl.dataset.qPlay.split(':').map(Number); if (session) A.start({ verses: [[s, a]], label: 'Mémorisation' }, { verseReps: q.prefs.loop, rangeReps: 1, chain: false, sleep: 0 }); else quickPlay(s, a); return true; }
  const hd = e.target.closest('[data-q-hard]'); if (hd) { const k = hd.dataset.qHard; if (q.hard[k]) delete q.hard[k]; else q.hard[k] = true; save(); vibrate(); rerender(); return true; }
  if (e.target.closest('[data-q-readdone]')) {
    const fin = Q.markPageRead(viewPage); vibrate(20);
    toast(fin ? '🎉 Khatma terminée ! Qu\'Allah l\'accepte' : `Page ${viewPage} lue ✓`);
    viewPage = Q.qs().read.page; rerender(); window.scrollTo({ top: 0 }); return true;
  }
  if (e.target.closest('[data-q-resume]')) { viewPage = q.read.page; rerender(); window.scrollTo({ top: 0 }); return true; }
  if (e.target.closest('[data-q-setpos]')) { q.read.page = viewPage; save(); toast(`Ta lecture reprendra page ${viewPage}`); rerender(); return true; }
  // Mémoriser / réviser
  const f = e.target.closest('[data-q-filter]'); if (f) { filter = f.dataset.qFilter; rerender(); return true; }
  const sr = e.target.closest('[data-q-surah]'); if (sr) { openSurahSheet(+sr.dataset.qSurah); return true; }
  const lr = e.target.closest('[data-q-learn]'); if (lr) { openSession(+lr.dataset.qLearn, 'learn'); return true; }
  const st = e.target.closest('[data-q-start]'); if (st) { openSession(+st.dataset.qStart, 'learn'); return true; }
  const rv = e.target.closest('[data-q-revise]'); if (rv) { openSession(+rv.dataset.qRevise, 'revise'); return true; }
  const hg = e.target.closest('[data-q-hardgo]'); if (hg) { const [s, a] = hg.dataset.qHardgo.split(':').map(Number); openSession(s, Q.memOf(s).status === 'known' ? 'revise' : 'learn', a); return true; }
  const sz = e.target.closest('[data-q-size]'); if (sz) { q.prefs.size = Math.max(18, Math.min(44, q.prefs.size + Number(sz.dataset.qSize))); save(); rerender(); return true; }
  const lp = e.target.closest('[data-q-loop]'); if (lp) { q.prefs.loop = Math.max(1, Math.min(10, q.prefs.loop + Number(lp.dataset.qLoop))); save(); rerender(); return true; }
  if (e.target.closest('[data-q-frcheck]')) { Q.checkFrUpdate().then(v => { if (v) { toast(`Nouvelle version ${v} disponible`, 'Mettre à jour', () => { Q.downloadFr(null, true).then(() => toast('Traduction mise à jour ✓')).catch(() => toast('Échec de la mise à jour')); }); } else toast('Ta traduction est à jour'); }); return true; }
  // Session
  if (session) {
    if (e.target.closest('[data-qs-close]')) { closeSession(); return true; }
    if (e.target.closest('[data-qs-prev]')) { sessionGo(-1); return true; }
    if (e.target.closest('[data-qs-next]')) { sessionGo(1); return true; }
    if (e.target.closest('[data-qs-listen]')) { A.start({ verses: [[session.n, session.a]], label: 'Mémorisation' }, { verseReps: q.prefs.loop, rangeReps: 1, chain: false, sleep: 0 }); return true; }
    if (e.target.closest('[data-qs-tf]')) { session.tf = !session.tf; q.prefs.sessionTf = session.tf; save(); rerender(); return true; }
    if (e.target.closest('[data-qs-mask]')) { session.mask = !session.mask; session.revealed = false; rerender(); return true; }
    if (e.target.closest('[data-qs-loopm]')) { q.prefs.loop = q.prefs.loop >= 10 ? 1 : q.prefs.loop === 1 ? 3 : q.prefs.loop === 3 ? 5 : 10; save(); rerender(); return true; }
    if (e.target.closest('[data-qs-flag]')) { const k = `${session.n}:${session.a}`; if (q.hard[k]) delete q.hard[k]; else q.hard[k] = true; save(); vibrate(); rerender(); return true; }
    if (e.target.closest('[data-qs-ok]')) { const m = q.mem[session.n] ||= { status: 'learning', learned: 0 }; m.learned = Math.max(m.learned || 0, session.a); save(); vibrate(); sessionGo(1); return true; }
    if (e.target.closest('[data-qs-restart]')) { session.a = 1; session.finished = false; rerender(); return true; }
    if (e.target.closest('[data-qs-known]')) { const n = session.n; Q.setStatus(n, 'known'); session = null; tab = 'mem'; rerender(); vibrate(40); toast(`🎉 ${Q.surah(n).tr} mémorisée ! (${Q.knownCount()} sourates)`); return true; }
    const rt = e.target.closest('[data-qs-rate]'); if (rt) { Q.rateRevision(session.n, rt.dataset.qsRate); session = null; tab = 'rev'; rerender(); toast('Révision notée ✓'); return true; }
    if (e.target.closest('[data-qs-reveal]') && session.mask && !session.revealed && !e.target.closest('button')) { session.revealed = true; rerender(); return true; }
  }
  return false;
}

export function initCoran(render) {
  rerender = render;
  $('qSurahBody').onclick = onSheetClick;
  $('qAudioBody').onclick = onAudioSheetClick;
  Q.loadMeta().catch(() => {});
}
// Ouvrir la lecture à la page en cours (depuis le rituel)
export function openReading() { tab = 'read'; session = null; viewPage = Q.qs().read.page; }
