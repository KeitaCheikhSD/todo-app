// Section Alphabet arabe : parcours en leçons (lettres, voyelles, signes, cas particuliers) avec quiz, et tableau des 28 lettres.
// Les mots exemples viennent du texte du Coran embarqué ; l'audio est celui d'Al-Husary (verset entier).
import { state, save } from './store.js';
import { $, esc, toast, vibrate, openSheet } from './ui.js';
import * as Q from './qdata.js';
import * as P from './qplayer.js';

let DATA = null, tab = 'path', lesson = null, quiz = null, readIdx = 0, rerender = () => {};
export function initAlphabetUI(render) { rerender = render; }
export async function loadAlphabet() { if (!DATA) DATA = await (await fetch('alphabet/alphabet.json')).json(); return DATA; }
export const astate = () => { const a = (state.alpha ||= {}); a.done ||= {}; a.best ||= {}; return a; };
export const inLesson = () => !!lesson;
export function back() { if (quiz) quiz = null; else lesson = null; rerender(); }
const readCount = () => astate().read || 0;

// ---------- Outils ----------
const H = { fatha: 'َ', kasra: 'ِ', damma: 'ُ', sukun: 'ْ', shadda: 'ّ', an: 'ً', in: 'ٍ', un: 'ٌ' };
const L = (c) => DATA.letters.find(l => l.c === c);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const word = ({ s, a, w }) => Q.arabic(s, a).split(' ')[w] || '';
const ar = (t, cls = '') => `<span class="al-ar ${cls}">${esc(t)}</span>`;
const playBtn = (s, a, label) => `<button class="chip" data-a-play="${s}:${a}">▶ ${esc(label)}</button>`;
const FORMS = [['iso', 'Seule'], ['ini', 'Début'], ['med', 'Milieu'], ['fin', 'Fin']];
// Lettres utilisables pour les syllabes (sans alif, qui ne porte pas de voyelle seul)
const SYL = () => DATA.letters.filter(l => l.c !== 'ا');

// ---------- Audio ----------
const au = new Audio(); au.preload = 'auto';
async function play(s, a) {
  if (P.active()) P.stop();
  const urls = await Q.audioSrc(s, a);
  let i = 0;
  const next = () => {
    if (i >= urls.length) { toast('Audio indisponible (pas de connexion ?)'); return; }
    au.src = urls[i++]; au.play().catch(() => {});
  };
  au.onerror = next; next();
}

// ---------- Page ----------
export async function renderAlphabet(main) {
  if (!DATA) { main.innerHTML = '<div class="empty">Chargement…</div>'; await Promise.all([loadAlphabet(), Q.loadMeta(), Q.loadArabic()]); }
  const st = astate(), n = DATA.lessons.filter(x => st.done[x.id]).length;
  if (lesson) {
    const ls = DATA.lessons.find(x => x.id === lesson);
    if (ls.kind === 'read') await Q.loadTranslit().catch(() => {});
    main.innerHTML = `<button class="chip" data-a-back="${quiz ? 'lesson' : 'path'}">‹ ${quiz ? 'Leçon' : 'Parcours'}</button>` + (quiz ? quizHtml(ls) : lessonHtml(ls));
    return ls.title;
  }
  const tabs = `<div class="seg q-tabs">${[['path', '🧭 Parcours'], ['table', '🔤 Tableau']].map(([k, t]) => `<button data-a-tab="${k}" class="${tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  main.innerHTML = tabs + (tab === 'path' ? pathHtml() : tableHtml());
  return `${n} / ${DATA.lessons.length} leçons`;
}

function pathHtml() {
  const st = astate(), next = DATA.lessons.find(x => !st.done[x.id]);
  return `<div class="hint" style="margin:0 2px 8px">L'arabe se lit de droite à gauche. Fais les leçons dans l'ordre : chacune se termine par un petit quiz.</div>
    <div class="q-list">${DATA.lessons.map((x, i) => `<button class="q-row ${st.done[x.id] ? 'known' : ''}" data-a-lesson="${x.id}">
      <span class="al-num">${i + 1}</span>
      <span class="q-names"><b>${esc(x.title)}</b>${x.kind === 'letters' ? `<small class="al-ar sm">${esc(x.letters.join(' '))}</small>` : ''}${x === next ? '<small>👉 Prochaine leçon</small>' : ''}</span>
      <span class="q-st">${st.done[x.id] ? '✓' : st.best[x.id] != null ? `${st.best[x.id]} %` : ''}</span></button>`).join('')}</div>`;
}

function tableHtml() {
  return `<div class="hint" style="margin:0 2px 8px">Les 4 formes de chaque lettre selon sa place dans le mot. Touche une lettre pour l'écouter.</div>
    <table class="al-table"><thead><tr><th>Lettre</th>${FORMS.map(([, t]) => `<th>${t}</th>`).join('')}</tr></thead><tbody>
    ${DATA.letters.map(l => `<tr data-a-letter="${l.c}"><td><b>${esc(l.name)}</b>${l.nc ? '<small>⛓ non liante</small>' : ''}</td>${FORMS.map(([k]) => `<td>${ar(l.forms[k])}</td>`).join('')}</tr>`).join('')}
    </tbody></table>
    <div class="hint">⛓ Les 6 lettres « non liantes » (ا د ذ ر ز و) ne s'attachent jamais à la lettre qui suit : elles n'ont donc que 2 formes.</div>`;
}

// ---------- Fiche d'une lettre ----------
function letterCard(l) {
  const ex = word(l.ex), m = l.muq;
  return `<div class="card al-letter">
    <div class="al-head"><span class="al-big">${esc(l.c)}</span><div><b>${esc(l.name)}</b><div class="hint" style="margin:2px 0 0">${esc(l.tip)}</div></div></div>
    <div class="al-forms">${FORMS.map(([k, t]) => `<div><span class="al-ar md">${esc(l.forms[k])}</span><small>${t}</small></div>`).join('')}</div>
    ${l.nc ? '<div class="d-meta">⛓ Ne s\'attache pas à la lettre suivante.</div>' : ''}
    <div class="al-ex"><span class="al-ar md">${esc(ex)}</span><small>Exemple : ${Q.surah(l.ex.s).tr} ${l.ex.s}:${l.ex.a}</small></div>
    <div class="al-btns">${playBtn(l.ex.s, l.ex.a, 'Le verset')}${m ? playBtn(m.s, m.a, `Lettre seule (${m.tr})`) : ''}</div>
    ${m ? `<div class="d-meta">Al-Husary récite ${esc(m.tr)} (${m.s}:${m.a}) : ${esc(l.name)} est la ${m.pos === 1 ? '1re' : m.pos + 'e'} lettre.</div>` : ''}
  </div>`;
}
function openLetter(c) {
  $('alphaBody').innerHTML = letterCard(L(c));
  openSheet('alphaSheet');
}

// ---------- Leçons ----------
const sign = (h, name, say) => `<div class="al-sign"><span class="al-ar md">ب${h}</span><div><b>${name}</b><small>${say}</small></div></div>`;
const syl = (c, h, extra = '') => c + h + extra;
function lessonHtml(ls) {
  const done = astate().done[ls.id], quizBtn = `<button class="btn primary wide" data-a-quiz>${done ? 'Refaire le quiz' : 'Passer au quiz'}</button>`;
  const ex = L('ب');
  switch (ls.kind) {
    case 'letters': return ls.letters.map(c => letterCard(L(c))).join('') + quizBtn;
    case 'lookalike': return `<div class="card"><b>Les points font la différence</b><div class="hint">Même forme, mais le nombre de points et leur place (dessus ou dessous) changent la lettre.</div></div>
      ${DATA.look.map(f => `<div class="card al-family">${f.map(c => `<button data-a-letter="${c}"><span class="al-ar md">${esc(c)}</span><small>${esc(L(c).name)}</small></button>`).join('')}</div>`).join('')}
      <div class="hint">Astuce : ب un point dessous, ت deux dessus, ث trois dessus, ن un dessus (plus creux), ي deux dessous.</div>` + quizBtn;
    case 'short': return `<div class="card"><b>Trois petites voyelles</b><div class="hint">Elles s'écrivent au-dessus ou au-dessous de la lettre et se prononcent juste après elle.</div>
      ${sign(H.fatha, 'Fatḥa (trait dessus)', '« a »')}${sign(H.kasra, 'Kasra (trait dessous)', '« i »')}${sign(H.damma, 'Ḍamma (petit wâw dessus)', '« ou » bref, noté « u »')}</div>
      <div class="card"><b>Exemples</b><div class="al-syls">${['b', 't', 'k', 'm'].map(t => DATA.letters.find(l => l.lat === t)).map(l => [[H.fatha, 'a'], [H.kasra, 'i'], [H.damma, 'u']].map(([h, v]) => `<div>${ar(syl(l.c, h), 'md')}<small>${l.lat}${v}</small></div>`).join('')).join('')}</div></div>` + quizBtn;
    case 'long': return `<div class="card"><b>Les voyelles longues</b><div class="hint">Une petite voyelle suivie de la lettre qui lui correspond se prolonge (2 temps).</div>
      ${[[H.fatha + 'ا', 'Fatḥa + alif', '« â » long'], [H.kasra + 'ي', 'Kasra + yâ', '« î » long'], [H.damma + 'و', 'Ḍamma + wâw', '« û » long (ou)']].map(([h, n, s]) => `<div class="al-sign"><span class="al-ar md">${ex.c}${h}</span><div><b>${n}</b><small>${s}</small></div></div>`).join('')}</div>
      <div class="card"><b>Dans le Mushaf</b><div class="hint">Le petit alif au-dessus d'une lettre (${ar('ـٰ')}, alif suscrit) se lit aussi « â ». Le signe de prolongation ${ar('ـٓ')} (madda) demande d'allonger plus (4 à 6 temps). Exemple : ${ar(word({ s: 1, a: 3, w: 0 }))} ar-raḥmâni.</div><div class="al-btns">${playBtn(1, 3, 'Écouter 1:3')}</div></div>` + quizBtn;
    case 'signs': return `<div class="card"><b>Les autres signes</b>
      ${sign(H.sukun, 'Sukûn', 'pas de voyelle : la lettre est « fermée » (ex. ' + ar('بَلْ') + ' bal)')}
      <div class="hint">Dans le Mushaf, le sukûn a la forme ${ar('بۡ')} (petite tête de khâ).</div>
      ${sign(H.shadda, 'Shadda', 'la lettre est doublée (ex. ' + ar('بَّ') + ' bba)')}
      ${sign(H.an, 'Tanwîn fatḥa', '« an » (souvent suivi d\'un alif)')}${sign(H.in, 'Tanwîn kasra', '« in »')}${sign(H.un, 'Tanwîn ḍamma', '« un »')}
      <div class="hint">Le tanwîn ajoute un « n » à la fin du mot. Dans le Mushaf, les deux traits sont parfois décalés (${ar('ب\u08F0 ب\u08F1 ب\u08F2')}) : c'est un repère de tajwîd, ça se lit pareil.</div></div>` + quizBtn;
    case 'special': return `<div class="card"><b>Hamza ء</b><div class="hint">Un petit coup de glotte (comme entre « a » et « a » dans « Ha-ha »). Elle se pose seule ou sur un support : أ إ ؤ ئ.</div></div>
      <div class="card"><b>Tâ marbûṭa ة</b><div class="hint">Toujours en fin de mot. Se lit « t » quand on enchaîne, et « h » (souvent presque muet) quand on s'arrête.</div></div>
      <div class="card"><b>Alif maqṣûra ى</b><div class="hint">Comme un yâ sans points, en fin de mot : se lit « â ».</div></div>
      <div class="card"><b>Lâm-alif لا</b><div class="hint">Lâm suivi d'alif s'écrit avec ce trait spécial : « lâ ».</div></div>
      <div class="card"><b>Alif waṣla ٱ</b><div class="hint">L'alif avec une petite tête (ٱ) ne se prononce pas quand on enchaîne avec le mot d'avant. Exemple : ${ar(word({ s: 1, a: 1, w: 0 }) + ' ' + word({ s: 1, a: 1, w: 1 }))} « bismi-llâhi » et non « bismi allâhi ».</div><div class="al-btns">${playBtn(1, 1, 'Écouter 1:1')}</div></div>` + quizBtn;
    case 'sunmoon': return `<div class="card"><b>Le « al- » (ال) devant une lettre</b><div class="hint">Devant une <b>lettre solaire</b>, le lâm ne se prononce pas et la lettre suivante est doublée (elle porte une shadda). Devant une <b>lettre lunaire</b>, on prononce bien « al- ».</div>
      <div class="al-ex"><span class="al-ar md">${esc(word(DATA.sunmoon.sun))}</span><small>☀️ wash-shamsi (le lâm est muet)</small></div><div class="al-btns">${playBtn(91, 1, 'Écouter 91:1')}</div>
      <div class="al-ex"><span class="al-ar md">${esc(word(DATA.sunmoon.moon))}</span><small>🌙 wal-qamari (on entend le lâm)</small></div><div class="al-btns">${playBtn(91, 2, 'Écouter 91:2')}</div></div>
      <div class="card"><b>☀️ Les 14 lettres solaires</b><div class="al-ar md" style="text-align:center">${DATA.sun.join(' ')}</div><div class="hint">🌙 Toutes les autres sont lunaires :</div><div class="al-ar md" style="text-align:center">${DATA.letters.filter(l => !DATA.sun.includes(l.c)).map(l => l.c).join(' ')}</div></div>` + quizBtn;
    case 'read': return readHtml();
  }
  return '';
}

// ---------- Lire tes sourates (sans phonétique, puis vérifier) ----------
function readVerses() {
  const mem = Q.qs().mem, known = Object.keys(mem).filter(n => mem[n].status === 'known').map(Number);
  const surahs = known.length ? known : [1, 112, 113, 114];
  return surahs.sort((a, b) => b - a).flatMap(s => Array.from({ length: Q.surah(s).v }, (_, i) => [s, i + 1])).filter(([s, a]) => Q.arabic(s, a).split(' ').length <= 8);
}
function readHtml() {
  const vs = readVerses(), [s, a] = vs[readIdx % vs.length], st = astate();
  const count = readCount();
  return `<div class="hint" style="margin:6px 2px">Lis le verset à voix haute <b>sans regarder la phonétique</b>, puis vérifie. Versets tirés de ${Object.values(Q.qs().mem).some(m => m.status === 'known') ? 'tes sourates connues' : 'Al-Fâtiḥa et des dernières sourates'}.</div>
    <div class="card"><div class="qv-ar al-read">${esc(Q.arabic(s, a))}</div><div class="d-meta">${Q.surah(s).tr} ${s}:${a}</div>
    <details class="d-check al-check"><summary>Vérifier</summary><div class="qv-tr d-tr">${esc(Q.translit(s, a) || '')}</div>${playBtn(s, a, 'Écouter Al-Husary')}</details></div>
    <div class="flex" style="display:flex;gap:8px"><button class="btn ghost" data-a-read="again">À retravailler</button><button class="btn primary" data-a-read="ok">Je l'ai bien lu ✓</button></div>
    <div class="hint center">${count} / 5 versets bien lus${st.done.r1 ? ' · leçon validée ✓' : ''}</div>`;
}

// ---------- Quiz ----------
function makeQuestions(ls) {
  const qs = [], N = 8;
  const opts = (right, pool, k = 4) => shuffle([right, ...shuffle([...new Set(pool)].filter(x => x !== right)).slice(0, k - 1)]);
  const famOf = (c) => DATA.look.find(f => f.includes(c)) || [];
  for (let i = 0; i < N; i++) {
    if (ls.kind === 'letters' || ls.kind === 'lookalike') {
      const pool = ls.kind === 'letters' ? ls.letters : DATA.look.flat();
      const l = L(pick(pool)), near = [...famOf(l.c), ...pool, ...DATA.letters.map(x => x.c)];
      const t = ls.kind === 'lookalike' ? 0 : i % 3;
      if (t === 0) { const f = pick(l.nc ? ['iso', 'fin'] : ['iso', 'ini', 'med', 'fin']); qs.push({ q: `Quelle est cette lettre ?<div class="al-big q">${esc(l.forms[f])}</div>`, choices: opts(l.c, near).map(c => ({ v: c, t: L(c).name })), a: l.c }); }
      else if (t === 1) qs.push({ q: `Où est le <b>${esc(l.name)}</b> ?`, choices: opts(l.c, near).map(c => ({ v: c, t: ar(c, 'md') })), a: l.c });
      else { const ok = l.nc ? pick(['iso', 'fin']) : pick(['ini', 'med', 'fin']); const ks = l.nc ? ['iso', 'fin'] : ['iso', 'ini', 'med', 'fin'];
        qs.push({ q: `Où est la forme <b>${FORMS.find(f => f[0] === ok)[1].toLowerCase()}</b> du ${esc(l.name)} ?`, choices: shuffle(ks).map(k => ({ v: k, t: ar(l.forms[k], 'md') })), a: ok }); }
    } else if (ls.kind === 'short' || ls.kind === 'long' || ls.kind === 'signs') {
      const l = pick(SYL()), c = l.c, x = l.lat;
      const all = { [x + 'a']: c + H.fatha, [x + 'i']: c + H.kasra, [x + 'u']: c + H.damma };
      if (ls.kind !== 'short') Object.assign(all, { [x + 'â']: c + H.fatha + 'ا', [x + 'î']: c + H.kasra + 'ي', [x + 'û']: c + H.damma + 'و' });
      if (ls.kind === 'signs') Object.assign(all, { [x + x + 'a']: c + H.shadda + H.fatha, [x + 'an']: c + H.an + 'ا', [x + 'in']: c + H.in, [x + 'un']: c + H.un, [x + ' (sans voyelle)']: c + H.sukun });
      const keys = Object.keys(all), target = ls.kind === 'short' ? keys : ls.kind === 'long' ? keys.filter(k => /[âîû]$/.test(k)) : [x + x + 'a', x + 'an', x + 'in', x + 'un', x + ' (sans voyelle)'];
      const k = pick(target);
      if (i % 2 === 0) qs.push({ q: `Comment se lit :<div class="al-big q">${esc(all[k])}</div>`, choices: opts(k, keys).map(v => ({ v, t: esc(v) })), a: k });
      else qs.push({ q: `Où est <b>« ${esc(k)} »</b> ?`, choices: opts(k, keys).map(v => ({ v, t: ar(all[v], 'md') })), a: k });
    } else if (ls.kind === 'special') {
      const bank = [
        ['Comment se lit ة quand on s\'arrête sur le mot ?', 'h, presque muet', ['t', 'â', 'î']],
        ['Comment se lit ة quand on enchaîne avec le mot suivant ?', 't', ['h, presque muet', 'â', 'û']],
        ['Comment se lit ى en fin de mot ?', 'â', ['î', 'y', 'n']],
        ['Que se passe-t-il avec ٱ (alif waṣla) quand on enchaîne ?', 'On ne le prononce pas', ['On dit « a »', 'On dit « i »', 'On s\'arrête']],
        ['Comment se lit لا ?', 'lâ', ['al', 'li', 'lam']],
        ['Le petit alif au-dessus d\'une lettre (ـٰ) se lit…', 'â', ['î', 'û', 'on ne le lit pas']],
        ['Sur quoi la hamza peut-elle se poser ?', 'Sur alif, wâw ou yâ (أ ؤ ئ)', ['Seulement sur alif', 'Jamais sur une lettre', 'Sur toutes les lettres']],
      ];
      const [q, a, wrong] = bank[i % bank.length];
      qs.push({ q: esc(q), choices: shuffle([a, ...wrong]).map(v => ({ v, t: esc(v) })), a });
    } else if (ls.kind === 'sunmoon') {
      const l = pick(DATA.letters.filter(x => x.c !== 'ا')), sun = DATA.sun.includes(l.c);
      qs.push({ q: `${esc(l.name)} est une lettre…<div class="al-big q">${esc(l.c)}</div>`, choices: [{ v: 'sun', t: '☀️ Solaire' }, { v: 'moon', t: '🌙 Lunaire' }], a: sun ? 'sun' : 'moon' });
    }
  }
  return qs;
}
function quizHtml() {
  const { qs, i, score, answered } = quiz;
  if (i >= qs.length) {
    const pct = Math.round(100 * score / qs.length), passed = pct >= 75;
    return `<div class="card center al-result"><div class="big">${passed ? '🎉' : '💪'}</div><b>${score} / ${qs.length}</b><div class="hint">${passed ? 'Leçon validée !' : 'Il faut 6 bonnes réponses sur 8 pour valider. Relis la leçon et réessaie.'}</div></div>
      <div style="display:flex;gap:8px"><button class="btn ghost" data-a-back="lesson">Revoir la leçon</button><button class="btn primary" data-a-quiz>Recommencer</button></div>`;
  }
  const q = qs[i];
  return `<div class="hint center">Question ${i + 1} / ${qs.length}</div><div class="card al-q">${q.q}</div>
    <div class="al-choices">${q.choices.map(c => `<button class="al-choice ${answered != null ? (c.v === q.a ? 'right' : c.v === answered ? 'wrong' : '') : ''}" data-a-ans="${esc(c.v)}" ${answered != null ? 'disabled' : ''}>${c.t}</button>`).join('')}</div>
    ${answered != null ? `<button class="btn primary wide" data-a-next>${i + 1 < qs.length ? 'Suivante' : 'Voir le résultat'}</button>` : ''}`;
}
function finishQuiz() {
  const st = astate(), pct = Math.round(100 * quiz.score / quiz.qs.length);
  st.best[lesson] = Math.max(st.best[lesson] || 0, pct);
  if (pct >= 75 && !st.done[lesson]) { st.done[lesson] = true; toast('Leçon validée ✓'); }
  save();
}

// ---------- Clics ----------
export function onAlphabetClick(e) {
  const t = e.target.closest('[data-a-tab],[data-a-lesson],[data-a-back],[data-a-letter],[data-a-play],[data-a-quiz],[data-a-ans],[data-a-next],[data-a-read]');
  if (!t) return;
  const d = t.dataset;
  if (d.aTab) { tab = d.aTab; return rerender(); }
  if (d.aLesson) { lesson = d.aLesson; quiz = null; readIdx = 0; window.scrollTo(0, 0); return rerender(); }
  if ('aBack' in d) { if (d.aBack !== 'lesson') lesson = null; quiz = null; window.scrollTo(0, 0); return rerender(); }
  if (d.aLetter) return openLetter(d.aLetter);
  if (d.aPlay) { const [s, a] = d.aPlay.split(':').map(Number); return play(s, a); }
  if ('aQuiz' in d) { quiz = { qs: makeQuestions(DATA.lessons.find(x => x.id === lesson)), i: 0, score: 0, answered: null }; window.scrollTo(0, 0); return rerender(); }
  if ('aAns' in d && quiz && quiz.answered == null) {
    const q = quiz.qs[quiz.i]; quiz.answered = d.aAns;
    if (d.aAns === q.a) quiz.score++; else vibrate(40);
    return rerender();
  }
  if ('aNext' in d && quiz) { quiz.i++; quiz.answered = null; if (quiz.i >= quiz.qs.length) finishQuiz(); return rerender(); }
  if (d.aRead) {
    const st = astate();
    if (d.aRead === 'ok') { st.read = readCount() + 1; if (st.read >= 5 && !st.done.r1) { st.done.r1 = true; toast('Leçon validée ✓'); } save(); }
    readIdx++; return rerender();
  }
}
// Pour les tests
export const _makeQuestions = makeQuestions;
export const _answer = () => quiz?.qs[quiz.i]?.a;
