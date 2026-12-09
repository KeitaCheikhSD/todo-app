// Vue Agenda : semaine / mois, événements Google Agenda + tâches + routines, ajout intelligent et imports
import { state, save, uid, isoDay, parseDay, addDays, todayIso, isLate, routineAppliesOn, routineDone, pad } from './store.js';
import { $, esc, icon, toast, openSheet, closeSheets, segment, switchCtl, vibrate, autosize } from './ui.js';
import * as Cal from './calendar.js';
import { isNative, updateWidget } from './native.js';

let mode = (Cal.calSettings().view) || 'day', sel = todayIso(), events = [], loadedKey = '', loading = false, rerender = () => {}, openTaskFn = () => {}, toggleTaskFn = () => {};

const WD = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const monday = (d) => addDays(d, -((d.getDay() + 6) % 7));
const fmtDay = (iso, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => { const s = parseDay(iso).toLocaleDateString('fr-FR', opts); return s[0].toUpperCase() + s.slice(1); };

function range() {
  const d = parseDay(sel);
  if (mode === 'week' || mode === 'day') { const s = monday(d); return [isoDay(s), isoDay(addDays(s, 6))]; }
  const first = new Date(d.getFullYear(), d.getMonth(), 1), s = monday(first);
  return [isoDay(s), isoDay(addDays(s, 41))];
}

async function load(force) {
  if (!Cal.calSettings().enabled) { events = []; return; }
  const [a, b] = range(), key = a + b;
  if (!force && (key === loadedKey || loading)) return;
  loading = true;
  try { events = await Cal.listEvents(a, b); loadedKey = key; } finally { loading = false; }
  rerender();
}
export async function refreshUpcoming() {
  if (!Cal.calSettings().enabled) { Cal.setUpcoming([]); return; }
  try {
    Cal.setUpcoming(await Cal.listEvents(todayIso(), isoDay(addDays(new Date(), 42))));
  } catch { Cal.setUpcoming([]); }
  updateWidget();
}
export function invalidate() { loadedKey = ''; }

// ---------- Éléments d'une journée ----------
function dayItems(iso) {
  const ev = events.filter(e => e.startDay <= iso && e.endDay >= iso);
  const tasks = state.tasks.filter(t => t.due === iso && (!t.done || iso >= isoDay(addDays(new Date(), -1))));
  const late = iso === todayIso() ? state.tasks.filter(t => isLate(t) && t.due < iso) : [];
  const d = parseDay(iso);
  const routines = state.routines.filter(r => routineAppliesOn(r, d));
  return { ev, tasks, late, routines };
}

const hm = (ms) => new Date(ms).toTimeString().slice(0, 5);
function duration(e) {
  const m = Math.round((e.end - e.start) / 60000);
  if (m <= 0) return '';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
}
function evRow(e, iso) {
  const days = Math.round((parseDay(e.endDay) - parseDay(e.startDay)) / 864e5) + 1;
  const nth = Math.round((parseDay(iso) - parseDay(e.startDay)) / 864e5) + 1;
  const past = !e.allDay && e.end < Date.now();
  const now = !e.allDay && e.start <= Date.now() && e.end > Date.now();
  const time = e.allDay
    ? `<div class="ev-time"><b>${days > 1 ? 'Jour ' + nth : 'Journée'}</b>${days > 1 ? `<small>sur ${days}</small>` : ''}</div>`
    : `<div class="ev-time"><b>${e.startDay === iso ? hm(e.start) : '…'}</b><small>${e.endDay === iso ? hm(e.end) : '…'}</small></div>`;
  return `<div class="ev ${e.allDay ? 'allday' : ''} ${past ? 'past' : ''} ${now ? 'now' : ''}" data-ev="${esc(e.id)}" style="--c:${e.color}">
    ${time}
    <div class="ev-body"><div class="ev-title">${esc(e.title)}</div>
      <div class="ev-loc">${now ? '<span class="live">En cours</span>' : ''}${e.allDay && days > 1 ? `${fmtDay(e.startDay, { day: 'numeric', month: 'short' })} → ${fmtDay(e.endDay, { weekday: 'short', day: 'numeric', month: 'short' })}${e.location ? ' · ' : ''}` : ''}${!e.allDay ? duration(e) : ''}${e.location ? `${!e.allDay ? ' · ' : ''}📍 ${esc(e.location)}` : ''}</div></div>
  </div>`;
}
function taskRow(t) {
  return `<div class="ag-task ${t.done ? 'done' : ''} p${t.priority}" data-ag-task="${t.id}">
    <button class="check" data-ag-check aria-label="Terminer">${icon.check}</button>
    <div class="ev-body" data-ag-open><div class="ev-title">${esc(t.title)}</div>${t.dueTime || isLate(t) ? `<div class="ev-loc">${isLate(t) && t.due < todayIso() ? 'En retard · ' : ''}${t.dueTime || ''}</div>` : ''}</div>
  </div>`;
}
function timedWithNow(list, iso) {
  if (iso !== todayIso() || !list.length) return list.map(e => evRow(e, iso)).join('');
  const idx = list.findIndex(e => e.start > Date.now());
  const rows = list.map(e => evRow(e, iso));
  const line = `<div class="now-line"><span>${hm(Date.now())}</span></div>`;
  if (idx === -1) rows.push(line); else rows.splice(idx, 0, line);
  return rows.join('');
}
function dayBlock(iso, withHeader = true) {
  const { ev, tasks, late, routines } = dayItems(iso);
  const isToday = iso === todayIso();
  const rts = routines.length ? `<div class="ag-routines">${routines.map(r => `<span class="${isToday && routineDone(r) ? 'done' : ''}">🔁 ${esc(r.title)}${r.time ? ' · ' + r.time : ''}</span>`).join('')}</div>` : '';
  const empty = !ev.length && !tasks.length && !late.length;
  return `<section class="ag-day ${isToday ? 'today' : ''}" id="day-${iso}">
    ${withHeader ? `<div class="section-title">${isToday ? "Aujourd'hui · " : ''}${fmtDay(iso)}</div>` : ''}
    ${ev.filter(e => e.allDay).map(e => evRow(e, iso)).join('')}
    ${timedWithNow(ev.filter(e => !e.allDay), iso)}
    ${late.map(taskRow).join('')}${tasks.map(taskRow).join('')}
    ${rts}
    ${empty && !routines.length ? `<div class="ag-empty">Rien de prévu</div>` : ''}
  </section>`;
}

// ---------- Rendu ----------
export function renderAgenda(main) {
  const enabled = Cal.calSettings().enabled;
  const d = parseDay(sel);
  const [a, b] = range();
  let title;
  if (mode === 'day') title = fmtDay(sel, { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
  else if (mode === 'week') {
    const s = parseDay(a), e = parseDay(b);
    title = s.getMonth() === e.getMonth() ? `${s.getDate()} – ${e.getDate()} ${e.toLocaleDateString('fr-FR', { month: 'short', year: e.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })}`
      : `${s.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} – ${e.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`;
  } else title = d.toLocaleDateString('fr-FR', { month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }).replace(/^./, c => c.toUpperCase());

  let html = `
    <div class="ag-bar">
      <button class="icon-btn" data-ag-nav="-1" aria-label="Précédent">‹</button>
      <div class="ag-title">${esc(title)}</div>
      <button class="icon-btn" data-ag-nav="1" aria-label="Suivant">›</button>
      ${sel !== todayIso() ? '<button class="chip sm" data-ag-today>Auj.</button>' : ''}
      <div class="seg mini">${[['day', 'Jour'], ['week', 'Sem.'], ['month', 'Mois']].map(([v, n]) => `<button data-ag-mode="${v}" class="${mode === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    </div>`;
  if (!enabled) html += `
    <div class="card connect">
      <div class="card-title">📅 Connecter Google Agenda</div>
      <div class="hint">L'appli lit et écrit dans le calendrier de ton téléphone, déjà synchronisé avec Google Agenda. Pas de connexion à faire, juste une autorisation.</div>
      <div class="actions"><button class="btn primary" data-ag-connect>Autoriser l'accès</button></div>
    </div>`;

  if (mode === 'day') {
    html += weekStrip(a) + dayGrid(sel);
  } else if (mode === 'week') {
    html += weekStrip(a);
    html += [0, 1, 2, 3, 4, 5, 6].map(i => dayBlock(isoDay(addDays(parseDay(a), i)))).join('');
  } else {
    html += monthGrid(a, d.getMonth());
    html += `<div class="section-title">${fmtDay(sel)}</div>` + dayBlock(sel, false);
  }
  main.innerHTML = html;
  if (mode === 'day') afterDayGrid();
  if (loadedKey !== a + b) load();
  if (mode === 'week' && sel !== todayIso() && scrollPending) { scrollPending = false; requestAnimationFrame(() => $('day-' + sel)?.scrollIntoView({ block: 'start', behavior: 'smooth' })); }
  return enabled ? (loading ? 'Chargement…' : 'Google Agenda · tâches · routines') : 'Tâches et routines';
}
let scrollPending = false;

// ---------- Vue mois : barres continues et titres dans les cases ----------
const LANES = 4;
function monthGrid(a, month) {
  const start = parseDay(a);
  let html = `<div class="month2"><div class="m-head">${WD.map(w => `<span>${w}</span>`).join('')}</div>`;
  for (let w = 0; w < 6; w++) {
    const days = Array.from({ length: 7 }, (_, i) => isoDay(addDays(start, w * 7 + i)));
    const [w0, w6] = [days[0], days[6]];
    // Barres : événements toute la journée ou sur plusieurs jours
    const multi = events.filter(e => (e.allDay || e.startDay !== e.endDay) && e.startDay <= w6 && e.endDay >= w0)
      .map(e => ({ e, c0: Math.max(0, days.indexOf(e.startDay < w0 ? w0 : e.startDay)), c1: days.indexOf(e.endDay > w6 ? w6 : e.endDay), cont0: e.startDay < w0, cont1: e.endDay > w6 }))
      .sort((x, y) => (y.c1 - y.c0) - (x.c1 - x.c0) || x.c0 - y.c0);
    const occ = Array.from({ length: 7 }, () => []);
    const bars = [];
    for (const m of multi) {
      let lane = 0;
      while (occ.slice(m.c0, m.c1 + 1).some(o => o[lane])) lane++;
      for (let c = m.c0; c <= m.c1; c++) occ[c][lane] = true;
      if (lane < LANES - 1) bars.push({ ...m, lane });
      else for (let c = m.c0; c <= m.c1; c++) occ[c].hidden = (occ[c].hidden || 0) + 1;
    }
    // Pastilles : événements ponctuels puis tâches, dans les lignes libres de chaque jour
    const chips = [];
    days.forEach((iso, c) => {
      const singles = events.filter(e => !e.allDay && e.startDay === iso && e.endDay === iso).sort((x, y) => x.start - y.start)
        .map(e => ({ kind: 'ev', color: e.color, label: `${hm(e.start).replace(':00', 'h').replace(':', 'h')} ${e.title}` }));
      const tks = state.tasks.filter(t => !t.done && t.due === iso).sort((x, y) => y.priority - x.priority)
        .map(t => ({ kind: 'task', color: ['var(--muted)', 'var(--p1)', 'var(--p2)', 'var(--p3)'][t.priority], label: t.title }));
      const items = [...singles, ...tks];
      let hidden = occ[c].hidden || 0, lane = 0;
      for (let k = 0; k < items.length; k++) {
        while (occ[c][lane]) lane++;
        const remaining = items.length - k;
        if (lane >= LANES || (lane === LANES - 1 && remaining > 1)) { hidden += remaining; break; }
        occ[c][lane] = true; chips.push({ ...items[k], c, lane });
      }
      if (hidden) chips.push({ kind: 'more', c, lane: LANES - 1, label: `+${hidden}` });
    });
    html += `<div class="m-week">
      ${days.map(iso => { const dd = parseDay(iso);
        return `<button class="m-cell ${dd.getMonth() !== month ? 'out' : ''} ${iso === sel ? 'sel' : ''} ${iso === todayIso() ? 'today' : ''} ${dd.getDay() === 0 || dd.getDay() === 6 ? 'we' : ''}" data-ag-day="${iso}"><b>${dd.getDate()}</b></button>`; }).join('')}
      ${bars.map(m => `<div class="m-bar ${m.cont0 ? 'cont0' : ''} ${m.cont1 ? 'cont1' : ''}" style="--c:${m.e.color};left:calc(${m.c0} * 100% / 7 + 2px);width:calc(${m.c1 - m.c0 + 1} * 100% / 7 - 4px);top:${22 + m.lane * 17}px">${esc(m.e.title.replace(/^🎓 ENI · /, '🎓 '))}</div>`).join('')}
      ${chips.map(ch => ch.kind === 'more'
        ? `<div class="m-more" style="left:calc(${ch.c} * 100% / 7 + 2px);top:${22 + ch.lane * 17}px">${ch.label}</div>`
        : `<div class="m-chip k-${ch.kind}" style="--c:${ch.color};left:calc(${ch.c} * 100% / 7 + 2px);top:${22 + ch.lane * 17}px"><i></i><span>${esc(ch.label)}</span></div>`).join('')}
    </div>`;
  }
  return html + '</div>';
}

// ---------- Vue jour : grille horaire ----------
const HOUR_PX = 56;
let gridScrolled = false;
function weekStrip(a) {
  const s0 = parseDay(a);
  const days = Array.from({ length: 7 }, (_, i) => isoDay(addDays(s0, i)));
  const strip = days.map((iso, i) => {
    const it = dayItems(iso);
    const dots = [...new Set(it.ev.filter(e => !e.allDay && e.startDay === e.endDay).map(e => e.color))].slice(0, 3).map(c => `<i style="background:${c}"></i>`).join('') + (it.tasks.length ? '<i class="t"></i>' : '');
    return `<button class="ws-day ${iso === sel ? 'sel' : ''} ${iso === todayIso() ? 'today' : ''}" data-ag-day="${iso}"><span>${WD[i]}</span><b>${addDays(s0, i).getDate()}</b><em>${dots}</em></button>`;
  }).join('');
  // Barres : événements toute la journée ou sur plusieurs jours, continues d'un jour à l'autre
  const multi = events.filter(e => (e.allDay || e.startDay !== e.endDay) && e.startDay <= days[6] && e.endDay >= days[0])
    .map(e => ({ e, c0: days.indexOf(e.startDay < days[0] ? days[0] : e.startDay), c1: days.indexOf(e.endDay > days[6] ? days[6] : e.endDay), cont0: e.startDay < days[0], cont1: e.endDay > days[6] }))
    .sort((x, y) => (y.c1 - y.c0) - (x.c1 - x.c0) || x.c0 - y.c0);
  const occ = Array.from({ length: 7 }, () => []), bars = [], MAXL = 3;
  let more = 0;
  for (const m of multi) {
    let lane = 0; while (occ.slice(m.c0, m.c1 + 1).some(o => o[lane])) lane++;
    if (lane >= MAXL) { more++; continue; }
    for (let c = m.c0; c <= m.c1; c++) occ[c][lane] = true;
    bars.push({ ...m, lane });
  }
  const lanes = bars.length ? Math.max(...bars.map(b => b.lane)) + 1 : 0;
  const barsHtml = lanes ? `<div class="wk-bars" style="height:${lanes * 20 + 2}px">${bars.map(m => `<div class="wk-bar ${m.cont0 ? 'cont0' : ''} ${m.cont1 ? 'cont1' : ''}" data-ev="${esc(m.e.id)}" style="--c:${m.e.color};left:calc(${m.c0} * 100% / 7 + 2px);width:calc(${m.c1 - m.c0 + 1} * 100% / 7 - 4px);top:${m.lane * 20}px">${m.cont0 ? '◂ ' : ''}${esc(m.e.title)}</div>`).join('')}</div>${more ? `<div class="hint center" style="margin:2px 0 0">+${more} autre(s)</div>` : ''}` : '';
  return `<div class="week-wrap"><div class="week-strip">${strip}</div>${barsHtml}</div>`;
}
// Répartit les éléments qui se chevauchent en colonnes
function layout(items) {
  items.sort((x, y) => x.s - y.s || y.e - x.e);
  let cluster = [], clusterEnd = -1;
  const flush = () => { const cols = Math.max(...cluster.map(i => i.col)) + 1; cluster.forEach(i => { i.cols = cols; }); cluster = []; };
  for (const it of items) {
    if (it.s >= clusterEnd && cluster.length) flush();
    const used = cluster.filter(c => c.e > it.s).map(c => c.col);
    let col = 0; while (used.includes(col)) col++;
    it.col = col; cluster.push(it); clusterEnd = Math.max(clusterEnd, it.e);
  }
  if (cluster.length) flush();
  return items;
}
function dayGrid(iso) {
  const { ev, tasks, late, routines } = dayItems(iso);
  const dayStart = parseDay(iso).getTime();
  const isToday = iso === todayIso();
  const toMin = (ms) => Math.round((ms - dayStart) / 60000);
  const items = [];
  ev.filter(e => !e.allDay).forEach(e => items.push({ kind: 'ev', e, s: Math.max(0, toMin(e.start)), e2: e, e: Math.min(1440, Math.max(toMin(e.end), toMin(e.start) + 15)) }));
  const hmMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  tasks.filter(t => t.dueTime).forEach(t => items.push({ kind: 'task', t, s: hmMin(t.dueTime), e: hmMin(t.dueTime) + 30 }));
  routines.filter(r => r.time).forEach(r => items.push({ kind: 'routine', r, s: hmMin(r.time), e: hmMin(r.time) + 20 }));
  layout(items);

  const allDay = ev.filter(e => e.allDay);
  const untimed = [...late, ...tasks.filter(t => !t.dueTime)];
  const untimedR = routines.filter(r => !r.time);
  let top = '';
  if (allDay.length || untimed.length || untimedR.length) {
    top = `<div class="dg-top">
      ${allDay.map(e => { const days = Math.round((parseDay(e.endDay) - parseDay(e.startDay)) / 864e5) + 1, nth = Math.round((parseDay(iso) - parseDay(e.startDay)) / 864e5) + 1;
        return `<div class="dg-allday" data-ev="${esc(e.id)}" style="--c:${e.color}"><span>${esc(e.title)}</span>${days > 1 ? `<small>jour ${nth} sur ${days} · jusqu'au ${fmtDay(e.endDay, { weekday: 'short', day: 'numeric' }).replace('.', '')}</small>` : ''}</div>`; }).join('')}
      ${untimed.map(taskRow).join('')}
      ${untimedR.length ? `<div class="ag-routines">${untimedR.map(r => `<span class="${isToday && routineDone(r) ? 'done' : ''}">🔁 ${esc(r.title)}</span>`).join('')}</div>` : ''}
    </div>`;
  }
  const hours = Array.from({ length: 24 }, (_, h) => `<div class="dg-hour" style="top:${h * HOUR_PX}px"><span>${h ? pad(h) + ':00' : ''}</span></div>`).join('');
  const blocks = items.map(it => {
    const top = it.s / 60 * HOUR_PX, height = Math.max(20, (it.e - it.s) / 60 * HOUR_PX - 2);
    const left = `calc(${it.col} * (100% / ${it.cols}))`, width = `calc(100% / ${it.cols} - 3px)`;
    const style = `top:${top}px;height:${height}px;left:${left};width:${width}`;
    const small = height < 34;
    if (it.kind === 'ev') {
      const e = it.e2, past = e.end < Date.now();
      return `<div class="dg-ev ${small ? 'small' : ''} ${past ? 'past' : ''}" data-ev="${esc(e.id)}" style="${style};--c:${e.color}">
        <b>${esc(e.title)}</b>${small ? '' : `<small>${hm(e.start)} – ${hm(e.end)}${e.location && height > 52 ? ' · ' + esc(e.location) : ''}</small>`}</div>`;
    }
    if (it.kind === 'task') {
      const t = it.t;
      return `<div class="dg-task p${t.priority} ${t.done ? 'done' : ''}" data-ag-task="${t.id}" style="${style}"><button class="check" data-ag-check aria-label="Terminer">${icon.check}</button><span data-ag-open>${esc(t.title)}</span></div>`;
    }
    const r = it.r;
    return `<div class="dg-routine ${isToday && routineDone(r) ? 'done' : ''}" data-ag-routine="${r.id}" style="${style}">🔁 ${esc(r.title)}</div>`;
  }).join('');
  const nowMin = isToday ? (Date.now() - dayStart) / 60000 : null;
  return `${top}
    <div class="dg-scroll" id="dgScroll">
      <div class="dg" style="height:${24 * HOUR_PX}px">
        ${hours}
        <div class="dg-cols" data-slot>${blocks}</div>
        ${nowMin != null ? `<div class="dg-now" style="top:${nowMin / 60 * HOUR_PX}px"></div>` : ''}
      </div>
    </div>
    <div class="hint center">Touche un créneau vide pour ajouter un événement · glisse ← → pour changer de jour</div>`;
}
function afterDayGrid() {
  const sc = $('dgScroll'); if (!sc) return;
  if (!gridScrolled) {
    const { ev } = dayItems(sel);
    const first = ev.filter(e => !e.allDay).map(e => new Date(e.start)).filter(d => isoDay(d) === sel).sort((a, b) => a - b)[0];
    const h = sel === todayIso() ? Math.max(0, new Date().getHours() - 1.5) : first ? Math.max(0, first.getHours() - 1) : 7.5;
    savedScroll = h * HOUR_PX; gridScrolled = true;
  }
  sc.scrollTop = savedScroll ?? 0;
  requestAnimationFrame(() => { sc.scrollTop = savedScroll ?? 0; });
  sc.onscroll = () => { savedScroll = sc.scrollTop; };
  // Glisser horizontalement pour changer de jour
  let x0 = null, y0 = null;
  sc.ontouchstart = (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; };
  sc.ontouchend = (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 50) { sel = isoDay(addDays(parseDay(sel), dx < 0 ? 1 : -1)); gridScrolled = false; savedScroll = null; rerender(); }
  };
}
let savedScroll = null;

export function onAgendaClick(e) {
  const nav = e.target.closest('[data-ag-nav]');
  if (nav) { const n = Number(nav.dataset.agNav); const d = parseDay(sel); savedScroll = null; sel = isoDay(mode === 'day' ? addDays(d, n) : mode === 'week' ? addDays(d, 7 * n) : new Date(d.getFullYear(), d.getMonth() + n, 1)); gridScrolled = false; rerender(); return true; }
  if (e.target.closest('[data-ag-today]')) { gridScrolled = false; savedScroll = null; sel = todayIso(); rerender(); window.scrollTo({ top: 0 }); return true; }
  const m = e.target.closest('[data-ag-mode]'); if (m) { mode = m.dataset.agMode; Cal.calSettings().view = mode; save(); gridScrolled = false; rerender(); return true; }
  const day = e.target.closest('[data-ag-day]');
  if (day) { sel = day.dataset.agDay; gridScrolled = false; savedScroll = null; if (mode === 'week') { $('day-' + sel)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); document.querySelectorAll('.ws-day').forEach(b => b.classList.toggle('sel', b.dataset.agDay === sel)); } else rerender(); return true; }
  if (e.target.closest('[data-ag-connect]')) { connect(); return true; }
  const rt = e.target.closest('[data-ag-routine]'); if (rt) return true;
  const slot = e.target.closest('[data-slot]');
  if (slot && !e.target.closest('[data-ev],[data-ag-task]')) {
    const rect = slot.getBoundingClientRect();
    const mins = Math.max(0, Math.min(23 * 60 + 30, Math.floor((e.clientY - rect.top) / HOUR_PX * 2) * 30));
    const st = `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`, en = `${pad(Math.floor((mins + 60) / 60) % 24)}:${pad(mins % 60)}`;
    openAdd({ allDay: false, startDay: sel, endDay: sel, startTime: st, endTime: en });
    return true;
  }
  const ev = e.target.closest('[data-ev]'); if (ev) { const x = events.find(z => z.id === ev.dataset.ev); if (x) openEvent(x); return true; }
  const t = e.target.closest('[data-ag-task]');
  if (t) {
    const task = state.tasks.find(x => x.id === t.dataset.agTask); if (!task) return true;
    if (e.target.closest('[data-ag-check]')) { toggleTaskFn(task); rerender(); } else openTaskFn(task);
    return true;
  }
  return false;
}
async function connect() {
  const ok = await Cal.requestAccess();
  if (!ok) return toast('Autorisation refusée. Active « Agenda » dans les autorisations de l\'appli.');
  toast('Agenda connecté ✓'); await Cal.listCalendars(true); loadedKey = ''; rerender(); refreshUpcoming();
}

// ---------- Feuille d'ajout / modification ----------
let editing = null, f = {}, kind = 'event', setKind, quickTimer;
function fillFields() {
  $('eTitle').value = f.title || '';
  $('eAllDay').classList.toggle('on', !!f.allDay);
  $('eStartDay').value = f.startDay || sel; $('eEndDay').value = f.endDay || f.startDay || sel;
  $('eStartTime').value = f.startTime || ''; $('eEndTime').value = f.endTime || '';
  $('eLocation').value = f.location || ''; $('eDesc').value = f.description || '';
  syncFields();
}
function syncFields() {
  const ev = kind === 'event';
  $('eTimes').hidden = ev ? f.allDay : false;
  $('eEndRow').hidden = !ev;
  $('eAllDayRow').hidden = !ev;
  $('eCalField').hidden = !ev || !Cal.calSettings().enabled;
  $('eLocField').hidden = !ev;
  $('eEndTime').parentElement.hidden = !ev || f.allDay;
  $('eStartLabel').textContent = ev ? (f.allDay ? 'Du' : 'Début') : 'Échéance';
  $('saveEventBtn').textContent = editing ? 'Enregistrer' : ev ? 'Ajouter à l\'agenda' : 'Créer la tâche';
}
function readFields() {
  f.title = $('eTitle').value.trim(); f.startDay = $('eStartDay').value; f.endDay = $('eEndDay').value || f.startDay;
  f.startTime = $('eStartTime').value || null; f.endTime = $('eEndTime').value || null;
  f.location = $('eLocation').value.trim(); f.description = $('eDesc').value.trim();
  if (!f.allDay && !f.startTime && kind === 'event') f.allDay = true;
  if (f.endDay < f.startDay) f.endDay = f.startDay;
}

export async function openAdd(preset = {}) {
  editing = null; kind = preset.kind || 'event';
  f = { allDay: true, startDay: sel, ...preset };
  $('eventSheetTitle').textContent = 'Ajout rapide';
  $('eQuickWrap').hidden = false; $('eQuick').value = ''; $('eQuickPreview').innerHTML = '';
  $('eImportRow').hidden = false; $('eKindField').hidden = false; $('eSeriesNote').hidden = true;
  $('deleteEventBtn').hidden = true; $('eOpenCal').hidden = true;
  setKind(kind); fillFields(); await fillCalendars();
  openSheet('eventSheet');
  setTimeout(() => $('eQuick').focus(), 250);
}
let viewing = null;
const linkify = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/\n/g, '<br>');
function openEvent(e) {
  viewing = e;
  const days = Math.round((parseDay(e.endDay) - parseDay(e.startDay)) / 864e5) + 1;
  const full = (iso) => fmtDay(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const when = e.allDay
    ? (days > 1 ? `Du ${fmtDay(e.startDay, { weekday: 'long', day: 'numeric', month: 'long' })}<br>au ${full(e.endDay)}` : full(e.startDay))
    : (e.startDay === e.endDay ? full(e.startDay) : `Du ${full(e.startDay)} ${hm(e.start)}<br>au ${full(e.endDay)}`);
  const timeLine = e.allDay ? (days > 1 ? `${days} jours · toute la journée` : 'Toute la journée') : `${hm(e.start)} – ${hm(e.end)} · ${duration(e)}`;
  const t0 = parseDay(todayIso()).getTime(), d0 = parseDay(e.startDay).getTime();
  const diff = Math.round((d0 - t0) / 864e5);
  let rel = '';
  if (e.end < Date.now()) rel = 'Terminé';
  else if (e.start <= Date.now() || (e.allDay && e.startDay <= todayIso())) rel = e.allDay && days > 1 ? `En cours · jour ${Math.round((t0 - d0) / 864e5) + 1} sur ${days}` : 'En cours';
  else if (diff === 0) { const m = Math.round((e.start - Date.now()) / 60000); rel = m < 60 ? `Dans ${m} min` : `Aujourd'hui, dans ${Math.floor(m / 60)} h`; }
  else rel = diff === 1 ? 'Demain' : diff < 60 ? `Dans ${diff} jours` : `Dans ${Math.round(diff / 30)} mois`;
  const progress = e.allDay && days > 1 && e.startDay <= todayIso() && e.endDay >= todayIso() ? Math.round(((t0 - d0) / 864e5 + 1) / days * 100) : null;
  const maps = e.location ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}` : '';
  const locked = e.series || !e.writable;
  $('evView').innerHTML = `
    <div class="evv-band" style="--c:${e.color}">
      <div class="evv-rel">${esc(rel)}</div>
      <div class="evv-title">${esc(e.title)}</div>
      ${progress != null ? `<div class="evv-progress"><i style="width:${progress}%"></i></div>` : ''}
    </div>
    <div class="evv-rows">
      <div class="evv-row"><span class="evv-ico">🗓️</span><div><div>${when}</div><small>${esc(timeLine)}</small></div></div>
      ${e.location ? `<div class="evv-row"><span class="evv-ico">📍</span><div class="grow1"><div>${esc(e.location)}</div></div><a class="chip sm" href="${maps}" target="_blank" rel="noopener">Itinéraire</a></div>` : ''}
      <div class="evv-row"><span class="evv-ico"><i class="dot" style="background:${e.color};width:12px;height:12px"></i></span><div><div>${esc(e.calendarTitle || 'Agenda')}</div>${e.series ? '<small>⟳ Événement récurrent</small>' : ''}</div></div>
      ${e.description ? `<div class="evv-row"><span class="evv-ico">📝</span><div class="evv-desc">${linkify(e.description)}</div></div>` : ''}
    </div>
    <div class="evv-actions">
      <button class="btn ghost" data-evv="task">✅ Tâche liée</button>
      ${locked ? '' : '<button class="btn ghost" data-evv="edit">✏️ Modifier</button>'}
      ${Cal.hasNativeCalendar ? '<button class="btn ghost" data-evv="open">📅 Ouvrir</button>' : ''}
    </div>
    ${locked ? `<div class="hint center">${e.series ? 'Les événements récurrents se modifient dans Google Agenda.' : 'Agenda en lecture seule.'}</div>` : '<div class="center"><button class="text-btn small danger" data-evv="delete">Supprimer l\'événement</button></div>'}`;
  openSheet('evViewSheet');
}
async function onEventView(e) {
  const b = e.target.closest('[data-evv]'); if (!b || !viewing) return;
  const ev = viewing, act = b.dataset.evv;
  if (act === 'open') return Cal.openInCalendar(ev.start);
  if (act === 'edit') { closeSheets(); setTimeout(() => openEventEdit(ev), 220); return; }
  if (act === 'task') {
    closeSheets();
    setTimeout(() => openAdd({ kind: 'task', title: 'Préparer : ' + ev.title, startDay: ev.startDay, allDay: true }), 220);
    return;
  }
  if (act === 'delete') {
    if (!b.dataset.confirm) { b.dataset.confirm = '1'; b.textContent = 'Confirmer la suppression ?'; return; }
    try { await Cal.deleteEvent(ev.id); closeSheets(); toast('Événement supprimé'); loadedKey = ''; rerender(); refreshUpcoming(); }
    catch (err) { toast('Échec : ' + (err?.message || err)); }
  }
}
function openEventEdit(e) {
  editing = e; kind = 'event';
  f = { title: e.title, allDay: e.allDay, startDay: e.startDay, endDay: e.endDay, startTime: e.allDay ? null : new Date(e.start).toTimeString().slice(0, 5), endTime: e.allDay ? null : new Date(e.end).toTimeString().slice(0, 5), location: e.location, description: e.description };
  $('eventSheetTitle').textContent = e.calendarTitle || 'Événement';
  $('eQuickWrap').hidden = true; $('eImportRow').hidden = true; $('eKindField').hidden = true;
  const locked = e.series || !e.writable;
  $('eSeriesNote').hidden = !locked;
  $('eSeriesNote').textContent = e.series ? 'Événement récurrent : modifie-le dans Google Agenda.' : 'Agenda en lecture seule.';
  $('deleteEventBtn').hidden = locked; $('eOpenCal').hidden = !Cal.hasNativeCalendar;
  setKind('event'); fillFields();
  ['eTitle', 'eStartDay', 'eEndDay', 'eStartTime', 'eEndTime', 'eLocation', 'eDesc'].forEach(id => { $(id).disabled = locked; });
  $('saveEventBtn').hidden = locked; $('eCalField').hidden = true;
  openSheet('eventSheet', () => { ['eTitle', 'eStartDay', 'eEndDay', 'eStartTime', 'eEndTime', 'eLocation', 'eDesc'].forEach(id => { $(id).disabled = false; }); $('saveEventBtn').hidden = false; });
}
async function fillCalendars() {
  if (!Cal.calSettings().enabled) return;
  const cals = (await Cal.listCalendars()).filter(c => c.writable);
  const def = await Cal.defaultCalendarId();
  $('eCalendar').innerHTML = cals.map(c => `<option value="${esc(c.id)}">${esc(c.title)}${c.account && c.account !== c.title ? ' · ' + esc(c.account) : ''}</option>`).join('');
  if (def) $('eCalendar').value = def;
}
function quickPreview() {
  const v = $('eQuick').value;
  const p = v.trim() ? Cal.parseQuick(v) : null;
  if (!p) { $('eQuickPreview').innerHTML = v.trim() ? '<span class="hint">Ajoute une date ou une heure : « demain 14h », « 12/01 10h35 », « du 3 au 7 mars »</span>' : ''; if (v.trim()) { f.title = v.trim(); $('eTitle').value = f.title; } return; }
  Object.assign(f, p, { title: p.title || f.title });
  fillFields();
  const when = p.allDay ? (p.endDay !== p.startDay ? `du ${fmtDay(p.startDay, { day: 'numeric', month: 'short' })} au ${fmtDay(p.endDay, { day: 'numeric', month: 'short' })}` : `${fmtDay(p.startDay, { weekday: 'long', day: 'numeric', month: 'long' })}, toute la journée`)
    : `${fmtDay(p.startDay, { weekday: 'long', day: 'numeric', month: 'long' })} · ${p.startTime}${p.endTime ? ' – ' + p.endTime : ''}`;
  $('eQuickPreview').innerHTML = `<div class="qp">📅 ${esc(when)}${p.location ? ` · 📍 ${esc(p.location)}` : ''}</div>`;
}
async function saveEvent() {
  readFields();
  if (!f.title) return $('eTitle').focus();
  if (kind === 'task') {
    state.tasks.push({ id: uid(), title: f.title, notes: f.description || '', listId: state.lists[0]?.id || null, goalId: null, due: f.startDay, dueTime: f.startTime, priority: 0, reminder: f.startTime ? 0 : null, done: false, createdAt: Date.now(), notifId: null, order: null, subtasks: [] });
    save(); closeSheets(); rerender(); toast('Tâche créée ✓'); return;
  }
  if (!Cal.calSettings().enabled) { const ok = await Cal.requestAccess(); if (!ok) return toast('Autorise l\'accès à l\'agenda'); }
  try {
    if (editing) await Cal.updateEvent(editing.id, f);
    else { const calendarId = $('eCalendar').value || null; await Cal.createEvent({ ...f, calendarId }); }
    closeSheets(); toast(editing ? 'Événement modifié ✓' : 'Ajouté à Google Agenda ✓'); vibrate();
    sel = f.startDay; loadedKey = ''; rerender(); refreshUpcoming();
  } catch (e) { toast('Échec : ' + (e?.message || e)); }
}
async function removeEvent() {
  if (!editing) return;
  if (!$('deleteEventBtn').dataset.confirm) { $('deleteEventBtn').dataset.confirm = '1'; $('deleteEventBtn').textContent = 'Confirmer ?'; return; }
  try { await Cal.deleteEvent(editing.id); closeSheets(); toast('Événement supprimé'); loadedKey = ''; rerender(); refreshUpcoming(); }
  catch (e) { toast('Échec : ' + (e?.message || e)); }
}

// ---------- Imports (.ics et documents via Claude) ----------
let imported = [], importSel = new Set(), claudeText = '';
function renderImport(source) {
  $('importList').innerHTML = imported.length ? imported.map((e, i) => {
    const on = importSel.has(i);
    const when = e.allDay ? (e.endDay !== e.startDay ? `${fmtDay(e.startDay, { day: 'numeric', month: 'short', year: 'numeric' })} → ${fmtDay(e.endDay, { day: 'numeric', month: 'short' })}` : fmtDay(e.startDay, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))
      : `${fmtDay(e.startDay, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${e.startTime}${e.endTime ? '–' + e.endTime : ''}`;
    return `<div class="plan-row ${on ? 'on' : ''}" data-imp="${i}"><span class="mini-check">${on ? icon.check : ''}</span>
      <div class="task-body"><div class="task-title">${esc(e.title)}</div><div class="meta"><span>${esc(when)}</span>${e.location ? `<span>📍 ${esc(e.location.slice(0, 40))}</span>` : ''}${e.recurring ? '<span>⟳ 1re occurrence</span>' : ''}</div></div></div>`;
  }).join('') : '';
  $('importCount').textContent = imported.length ? `${importSel.size}/${imported.length} sélectionnés` : '';
  $('importAdd').hidden = !imported.length;
  $('importAdd').textContent = `Ajouter à l'agenda (${importSel.size})`;
  $('importAll').hidden = imported.length < 2;
}
async function openImport(source) {
  imported = []; importSel = new Set();
  $('importClaude').hidden = source !== 'claude';
  $('importSheetTitle').textContent = source === 'claude' ? 'Depuis un document' : 'Importer un fichier .ics';
  $('importPaste').value = claudeText = '';
  renderImport();
  await fillImportCalendars();
  closeSheets(); setTimeout(() => openSheet('importSheet'), 220);
}
async function fillImportCalendars() {
  if (!Cal.calSettings().enabled) { $('importCalField').hidden = true; return; }
  const cals = (await Cal.listCalendars()).filter(c => c.writable);
  $('importCalField').hidden = !cals.length;
  $('importCalendar').innerHTML = cals.map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('');
  const def = await Cal.defaultCalendarId(); if (def) $('importCalendar').value = def;
}
async function importIcsFile(file) {
  try {
    const list = Cal.parseIcs(await file.text());
    if (!list.length) return toast('Aucun événement dans ce fichier');
    await openImport('ics');
    imported = list; importSel = new Set(list.map((_, i) => i)); renderImport();
  } catch { toast('Fichier .ics illisible'); }
}
async function addImported() {
  if (!Cal.calSettings().enabled) { const ok = await Cal.requestAccess(); if (!ok) return toast('Autorise l\'accès à l\'agenda'); await fillImportCalendars(); }
  const calendarId = $('importCalendar').value || null;
  let n = 0, fail = 0;
  $('importAdd').disabled = true;
  for (const i of [...importSel].sort((a, b) => a - b)) {
    try { await Cal.createEvent({ ...imported[i], calendarId }); n++; } catch { fail++; }
  }
  $('importAdd').disabled = false;
  closeSheets(); toast(`${n} événement${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''} ✓${fail ? ` (${fail} échec${fail > 1 ? 's' : ''})` : ''}`); vibrate(30);
  if (imported[0]) sel = imported[[...importSel][0] ?? 0]?.startDay || sel;
  loadedKey = ''; rerender(); refreshUpcoming();
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }

export function initAgenda(render, openTask, toggleTask) {
  rerender = render; openTaskFn = openTask; toggleTaskFn = (t) => { t.done = !t.done; t.doneAt = t.done ? Date.now() : null; save(); vibrate(); };
  setKind = segment($('eKind'), 'event', (v) => { kind = v; readFields(); syncFields(); });
  switchCtl($('eAllDay'), false, (v) => { f.allDay = v; syncFields(); });
  $('eQuick').addEventListener('input', () => { clearTimeout(quickTimer); quickTimer = setTimeout(quickPreview, 180); });
  $('eQuick').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); quickPreview(); saveEvent(); } });
  $('eStartDay').onchange = () => { if ($('eEndDay').value < $('eStartDay').value) $('eEndDay').value = $('eStartDay').value; };
  $('saveEventBtn').onclick = saveEvent;
  $('deleteEventBtn').onclick = removeEvent;
  $('eOpenCal').onclick = () => editing && Cal.openInCalendar(editing.start);
  $('eIcsBtn').onclick = () => $('eIcsFile').click();
  $('eIcsFile').onchange = () => { const file = $('eIcsFile').files[0]; $('eIcsFile').value = ''; if (file) importIcsFile(file); };
  $('eDocBtn').onclick = () => openImport('claude');
  $('evView').onclick = onEventView;
  $('importList').onclick = (e) => { const r = e.target.closest('[data-imp]'); if (!r) return; const i = +r.dataset.imp; importSel.has(i) ? importSel.delete(i) : importSel.add(i); renderImport(); };
  $('importAll').onclick = () => { importSel = importSel.size === imported.length ? new Set() : new Set(imported.map((_, i) => i)); renderImport(); };
  $('importAdd').onclick = addImported;
  $('impSend').onclick = async () => {
    await copyText(Cal.EVENTS_PROMPT);
    const P = window.Capacitor?.Plugins;
    if (isNative && P?.Share) { try { await P.Share.share({ text: Cal.EVENTS_PROMPT, dialogTitle: 'Choisis Claude' }); return; } catch {} }
    toast('Consigne copiée : colle-la dans Claude avec ton document');
  };
  $('impCopy').onclick = async () => toast(await copyText(Cal.EVENTS_PROMPT) ? 'Consigne copiée ✓' : 'Copie impossible');
  $('impPasteBtn').onclick = async () => { try { const t = await navigator.clipboard.readText(); if (t) $('importPaste').value = t; } catch { $('importPaste').focus(); toast('Appui long dans la zone → Coller'); } };
  $('impRead').onclick = () => {
    const list = Cal.parseClaudeEvents($('importPaste').value || '');
    if (!list) return toast('Aucun événement trouvé. Copie le bloc de code json de Claude.');
    imported = list; importSel = new Set(list.map((_, i) => i)); renderImport();
    if (!list.length) toast('Claude n\'a trouvé aucun événement');
  };
  autosize($('eDesc'));
  // Agenda déjà autorisé : précharge les événements à venir (widget, coach)
  if (Cal.calSettings().enabled) refreshUpcoming();
}

// Réglages : choix des agendas affichés et de l'agenda par défaut
export async function renderCalendarSettings(el) {
  const s = Cal.calSettings();
  if (!s.enabled) { el.innerHTML = `<div class="hint">Non connecté. Ouvre l'Agenda pour autoriser l'accès.</div>`; return; }
  const cals = await Cal.listCalendars(true);
  const def = await Cal.defaultCalendarId();
  el.innerHTML = cals.length ? cals.map(c => `
    <div class="cal-row"><span class="dot" style="background:${c.color}"></span><div class="cal-name">${esc(c.title)}<small>${esc(c.account || '')}${c.id === def ? ' · par défaut' : ''}</small></div>
      ${c.writable ? `<button class="text-btn small" data-cal-def="${esc(c.id)}">${c.id === def ? '★' : '☆'}</button>` : ''}
      <button class="switch ${s.hidden.includes(c.id) ? '' : 'on'}" data-cal-toggle="${esc(c.id)}" aria-label="Afficher"></button></div>`).join('')
    + '<div class="hint">★ = agenda utilisé pour les nouveaux événements.</div>'
    : '<div class="hint">Aucun agenda trouvé sur le téléphone. Vérifie la synchronisation de ton compte Google.</div>';
  el.onclick = (e) => {
    const t = e.target.closest('[data-cal-toggle]');
    if (t) { const id = t.dataset.calToggle; s.hidden = s.hidden.includes(id) ? s.hidden.filter(x => x !== id) : [...s.hidden, id]; save(); loadedKey = ''; renderCalendarSettings(el); refreshUpcoming(); }
    const d = e.target.closest('[data-cal-def]');
    if (d) { s.defaultId = d.dataset.calDef; save(); renderCalendarSettings(el); }
  };
}
