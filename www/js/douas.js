// Section Douas : Thèmes (fiche de chaque doua), Adhkar du matin et du soir (compteur), Apprendre (doua de la semaine + révision)
import { todayIso, parseDay, save } from './store.js';
import { $, esc, toast, vibrate, openSheet, closeSheets } from './ui.js';
import * as D from './ddata.js';
import * as Q from './qdata.js';

let tab = 'themes', theme = null, when = null, mask = false, rerender = () => {}, openId = null;
const AR_DIGITS = (n) => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
export function initDouasUI(render) { rerender = render; }

// Les douas du Coran ont besoin du texte, de la phonétique et de la traduction de Hamidullah
async function ensureQuran() {
  await Promise.all([Q.loadMeta(), Q.loadArabic()]);
  if (D.dstate().prefs.showTr) await Q.loadTranslit().catch(() => {});
}
const versesOf = (d) => (d.quran || []).flatMap(r => Array.from({ length: r.b - r.a + 1 }, (_, i) => [r.s, r.a + i]));
async function quranHtml(d, { masked = false, withFr = true } = {}) {
  const p = D.dstate().prefs, fr = {};
  if (withFr && p.showFr) for (const s of new Set((d.quran || []).map(r => r.s))) fr[s] = await Q.frSurah(s).catch(() => null);
  const missing = withFr && p.showFr && Object.values(fr).some(x => !x);
  return versesOf(d).map(([s, a]) => {
    const t = fr[s]?.find(x => x.a === a);
    return `<div class="qv-ar ${masked ? 'masked' : ''}">${esc(Q.arabic(s, a))} <span class="qv-num">﴿${AR_DIGITS(a)}﴾</span></div>
      ${p.showTr && !masked && Q.translit(s, a) ? `<div class="qv-tr d-tr">${esc(Q.translit(s, a))}</div>` : ''}
      ${withFr && p.showFr && t && !masked ? `<div class="qv-fr d-fr">${esc(t.t)}</div>` : ''}`;
  }).join('') + (missing && !masked ? '<div class="hint">Traduction indisponible hors connexion : elle se télécharge depuis la section Coran.</div>' : '')
    + (withFr && p.showFr && !missing && !masked ? '<div class="d-meta">Traduction : Hamidullah · QuranEnc</div>' : '');
}
function sunnaHtml(d, { masked = false } = {}) {
  const p = D.dstate().prefs;
  return `<div class="qv-ar d-ar ${masked ? 'masked' : ''}">${esc(d.ar)}</div>
    ${p.showTr && !masked ? `<div class="qv-tr d-tr">${esc(d.tr)}</div>` : ''}
    ${p.showFr && !masked ? `<div class="qv-fr d-fr">${esc(d.fr)}</div><div class="d-warn">⚠ Traduction à vérifier</div>` : ''}`;
}
const textHtml = (d, o) => d.quran ? quranHtml(d, o) : sunnaHtml(d, o);
// Le soir, certaines formules changent (Asbahnâ → Amsaynâ) : la version du soir est affichée en premier
const soirHtml = (d) => `<div class="d-soir"><b>🌙 Le soir, on dit :</b><div class="qv-ar">${esc(d.soir.ar)}</div>${D.dstate().prefs.showTr ? `<div class="qv-tr d-tr">${esc(d.soir.tr)}</div>` : ''}<div class="d-meta">Formule du matin ci-dessous, pour la suite :</div></div>`;

// ---------- Page ----------
export async function renderDouas(main) {
  if (!D.data()) { main.innerHTML = '<div class="empty">Chargement des douas…</div>'; await D.loadDuas(); }
  if (tab !== 'themes' || theme) await ensureQuran();
  const tabs = `<div class="seg q-tabs">${[['themes', '🌿 Thèmes'], ['adhkar', '📿 Adhkar'], ['learn', '🧠 Apprendre']].map(([k, n]) => `<button data-d-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'themes') body = renderThemes();
  if (tab === 'adhkar') body = await renderAdhkar();
  if (tab === 'learn') body = await renderLearn();
  main.innerHTML = tabs + body;
  if (tab === 'adhkar') return `${when === 'soir' ? 'Soir' : 'Matin'} · ${D.adhkar(when).filter(d => D.dhikrCount(d.id, when).done).length} / ${D.adhkar(when).length}`;
  if (tab === 'learn') { const n = D.dueDuas().filter(x => x.isDue).length; return n ? `${n} à réviser aujourd'hui` : `${D.known().length} douas apprises`; }
  return theme ? D.themes().find(t => t.id === theme)?.name : 'Par thème';
}

function renderThemes() {
  if (!theme) return `<div class="q-list">${D.themes().map(t => `<button class="q-row" data-d-theme="${t.id}"><span class="d-emoji">${t.emoji}</span><span class="q-names"><b>${esc(t.name)}</b></span><span class="q-st">${D.byTheme(t.id).length}</span></button>`).join('')}</div>`;
  const mem = D.dstate().mem;
  return `<button class="chip" data-d-back>‹ Thèmes</button>
    <div class="q-list">${D.byTheme(theme).map(d => `<button class="q-row ${mem[d.id]?.status === 'known' ? 'known' : ''}" data-d-open="${d.id}"><span class="q-names"><b>${esc(d.title)}</b><small>${d.reward ? '⭐ ' : ''}${esc(d.src)}</small></span>${mem[d.id] ? `<span class="q-st">${mem[d.id].status === 'known' ? '✓' : '🧠'}</span>` : ''}</button>`).join('')}</div>`;
}

const defaultWhen = () => (new Date().getHours() >= 14 ? 'soir' : 'matin');
async function renderAdhkar() {
  when ||= defaultWhen();
  const list = D.adhkar(when), done = list.filter(d => D.dhikrCount(d.id, when).done).length;
  const cards = [];
  for (const d of list) {
    const c = D.dhikrCount(d.id, when);
    if (c.done) { cards.push(`<button class="dk done" data-dk="${d.id}"><span class="dk-title">✓ ${esc(d.title)}</span><span class="dk-count">${c.n} / ${c.count}</span></button>`); continue; }
    cards.push(`<div class="dk" data-dk="${d.id}" role="button"><div class="dk-head"><span class="dk-title">${esc(d.title)}</span><span class="dk-count">${c.n} / ${c.count}</span></div>
      ${when === 'soir' && d.soir ? soirHtml(d) : ''}
      ${await textHtml(d, { withFr: false })}
      <div class="dk-foot">${d.reward ? `<span>⭐ ${esc(d.reward)}</span>` : '<span></span>'}<button class="chip sm" data-d-open="${d.id}">Fiche</button></div></div>`);
  }
  return `<div class="seg mini d-when">${[['matin', '🌅 Matin'], ['soir', '🌙 Soir']].map(([k, n]) => `<button data-d-when="${k}" class="${when === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="hint center">${done === list.length ? `Adhkar du ${when} terminés ✓` : `Touche une carte à chaque répétition · ${done} / ${list.length}`}</div>
    ${cards.join('')}`;
}

async function renderLearn() {
  const st = D.dstate(), w = st.week && D.duaById(st.week.id);
  let html = '<div class="section-title">Doua de la semaine</div>';
  html += w ? `<div class="qv d-week"><div class="dk-head"><span class="dk-title">${esc(w.title)}</span></div>${await textHtml(w, { masked: mask })}
      <div class="actions d-actions"><button class="btn" data-d-mask>${mask ? 'Afficher' : 'Masquer'}</button><button class="btn primary" data-d-known>Je la connais ✓</button></div>
      <button class="chip sm" data-d-clear>Changer de doua</button></div>`
    : '<div class="hint">Choisis une doua dans <b>Thèmes</b>, puis touche « Apprendre cette doua ». Tu en apprends une à la fois.</div>';
  const due = D.dueDuas(), today = due.filter(x => x.isDue), later = due.filter(x => !x.isDue);
  if (today.length) {
    html += '<div class="section-title">À réviser aujourd\'hui</div>';
    for (const x of today) {
      const d = D.duaById(x.id); if (!d) continue;
      html += `<div class="qv"><div class="dk-head"><span class="dk-title">${esc(d.title)}</span></div><div class="hint">Récite-la de mémoire, puis vérifie et note-toi.</div>
        <details class="d-check"><summary>Vérifier le texte</summary>${await textHtml(d)}</details>
        <div class="d-rate"><button class="chip sm" data-d-rate="${d.id}:easy">Facile</button><button class="chip sm" data-d-rate="${d.id}:hesit">Hésitations</button><button class="chip sm" data-d-rate="${d.id}:hard">À retravailler</button></div></div>`;
    }
  }
  if (later.length) html += '<div class="section-title">Douas apprises</div><div class="q-list">' + later.map(x => {
    const d = D.duaById(x.id); if (!d) return '';
    return `<button class="q-row known" data-d-open="${d.id}"><span class="q-names"><b>${esc(d.title)}</b><small>Prochaine révision : ${parseDay(x.due).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</small></span></button>`;
  }).join('') + '</div>';
  return html;
}

// ---------- Fiche d'une doua ----------
export async function openDua(id) {
  const d = D.duaById(id); if (!d) return;
  openId = id;
  if (d.quran) await ensureQuran();
  const p = D.dstate().prefs, m = D.dstate().mem[id];
  const learnBtn = m?.status === 'known' ? '<div class="hint center">✓ Tu connais cette doua (elle est dans tes révisions).</div>'
    : m?.status === 'learning' ? '<div class="hint center">🧠 C\'est ta doua de la semaine.</div>'
    : '<button class="btn primary wide" data-d-learn>🧠 Apprendre cette doua</button>';
  $('duaBody').innerHTML = `
    <div class="sheet-title">${esc(d.title)}</div>
    <div class="d-prefs"><button class="chip sm ${p.showTr ? 'active' : ''}" data-d-pref="showTr">Phon.</button><button class="chip sm ${p.showFr ? 'active' : ''}" data-d-pref="showFr">Fr</button>${d.adhkar ? `<span class="d-meta">Adhkar du ${d.adhkar.when === 'both' ? 'matin et du soir' : d.adhkar.when} · ${d.adhkar.count}×</span>` : ''}</div>
    <div class="qv">${await textHtml(d)}</div>
    ${d.soir ? `<div class="qv">${soirHtml(d).replace('Formule du matin ci-dessous, pour la suite :', 'Le reste de la formule est identique.')}</div>` : ''}
    ${d.quran ? '<details class="d-check" data-d-tf><summary>📘 Tafsir de ce passage</summary><div class="d-tf hint">Chargement…</div></details>' : ''}
    ${d.note ? `<div class="d-note">${esc(d.note)}</div>` : ''}
    ${d.reward ? `<div class="d-reward"><b>Récompense :</b> ${esc(d.reward)}</div>` : ''}
    <div class="d-src">Source : ${esc(d.src)}</div>
    ${d.srcAr ? `<details class="qv-notes"><summary>Texte de la source (Citadelle du musulman)</summary><div class="d-srcar">${esc(d.srcAr)}</div></details>` : ''}
    <div class="actions">${learnBtn}</div>`;
  $('duaBody').onclick = onSheetClick;
  // Tafsir (Résumé de l'Exégèse, QuranEnc) chargé à l'ouverture du bloc
  const det = $('duaBody').querySelector('[data-d-tf]');
  if (det) det.ontoggle = async () => {
    if (!det.open || det.dataset.loaded) return;
    const box = det.querySelector('.d-tf');
    try {
      const rows = await Promise.all(versesOf(d).map(async ([s, a]) => ({ s, a, x: await Q.tafsirOf(s, a) })));
      box.className = 'd-tf';
      box.innerHTML = rows.map(r => `<div class="tf-box"><div class="tf-h">${r.s}:${r.a}</div><div class="tf-t">${esc(r.x?.t || '')}</div></div>`).join('') + '<div class="d-meta">Résumé de l\'Exégèse du noble Coran (Al-Mukhtasar) · QuranEnc.com</div>';
      det.dataset.loaded = '1';
    } catch { box.textContent = 'Tafsir indisponible hors connexion : il se télécharge au premier usage.'; }
  };
  if (!$('duaSheet').classList.contains('open')) openSheet('duaSheet', () => { openId = null; });
}
function onSheetClick(e) {
  const pref = e.target.closest('[data-d-pref]');
  if (pref) { const p = D.dstate().prefs; p[pref.dataset.dPref] = !p[pref.dataset.dPref]; save(); openDua(openId); rerender(); return; }
  if (e.target.closest('[data-d-learn]')) {
    const st = D.dstate();
    if (st.week && st.week.id !== openId) toast(`« ${D.duaById(st.week.id)?.title} » remplacée par celle-ci`);
    if (st.week && st.week.id !== openId) D.clearWeek();
    D.setWeek(openId); vibrate(); toast('Ajoutée à Apprendre 🧠'); openDua(openId); rerender();
  }
}

export function onDouasClick(e) {
  const t = e.target.closest('[data-d-tab]'); if (t) { tab = t.dataset.dTab; theme = null; rerender(); window.scrollTo({ top: 0 }); return true; }
  const th = e.target.closest('[data-d-theme]'); if (th) { theme = th.dataset.dTheme; rerender(); window.scrollTo({ top: 0 }); return true; }
  if (e.target.closest('[data-d-back]')) { theme = null; rerender(); return true; }
  const op = e.target.closest('[data-d-open]'); if (op) { openDua(op.dataset.dOpen); return true; }
  const w = e.target.closest('[data-d-when]'); if (w) { when = w.dataset.dWhen; rerender(); return true; }
  const dk = e.target.closest('[data-dk]');
  if (dk) {
    const c = D.dhikrCount(dk.dataset.dk, when);
    if (!c.done) { D.countDhikr(dk.dataset.dk, when); vibrate(D.dhikrCount(dk.dataset.dk, when).done ? 30 : 10); if (D.listDone(when)) toast(`Adhkar du ${when} terminés ✓`); }
    rerender(); return true;
  }
  if (e.target.closest('[data-d-mask]')) { mask = !mask; rerender(); return true; }
  if (e.target.closest('[data-d-known]')) { const id = D.dstate().week?.id; if (id) { D.markLearned(id); mask = false; toast('Bravo ! Elle passe en révision 🎉'); } rerender(); return true; }
  if (e.target.closest('[data-d-clear]')) { D.clearWeek(); mask = false; rerender(); return true; }
  const r = e.target.closest('[data-d-rate]');
  if (r) { const [id, q] = r.dataset.dRate.split(':'); D.rateDua(id, q); vibrate(); toast('Révision notée ✓'); rerender(); return true; }
  return false;
}
export const resetView = () => { theme = null; };
