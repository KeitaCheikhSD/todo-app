// Accès au calendrier du téléphone (Google Agenda synchronisé), saisie rapide en français, import .ics
import { state, save, uid, isoDay, parseDay, addDays, pad } from './store.js';

const CAL = window.Capacitor?.Plugins?.CapacitorCalendar;
export const hasNativeCalendar = !!(window.Capacitor?.isNativePlatform?.() && CAL);
const DAY = 864e5;

// ---------- Paramètres ----------
export const calSettings = () => (state.settings.calendar ||= { enabled: false, hidden: [], defaultId: null });

// ---------- Backend : natif ou local (navigateur / tests) ----------
let calendarsCache = null;
export async function requestAccess() {
  if (!hasNativeCalendar) { calSettings().enabled = true; save(); return true; }
  try {
    const r = await CAL.requestFullCalendarAccess();
    const ok = r?.result === 'granted';
    if (ok) { calSettings().enabled = true; save(); }
    return ok;
  } catch { return false; }
}

export async function listCalendars(force) {
  if (calendarsCache && !force) return calendarsCache;
  if (!hasNativeCalendar) {
    calendarsCache = [{ id: 'local', title: 'Mon agenda (test)', color: '#4a7fb5', writable: true, account: 'local' }];
    return calendarsCache;
  }
  try {
    const { calendars } = await CAL.listCalendars();
    calendarsCache = (calendars || []).map((c, i) => ({
      id: String(c.id), title: c.title || c.internalTitle || 'Agenda', color: usableColor(c.color) || FALLBACK[i % FALLBACK.length],
      writable: c.allowsContentModifications !== false && !c.isImmutable, account: c.accountName || '',
    }));
  } catch { calendarsCache = []; }
  return calendarsCache;
}

// Couleur utilisable : le module natif renvoie #00000000 (transparent) quand l'événement suit la couleur de son agenda
const FALLBACK = ['#4a7fb5', '#2f6f5e', '#8e5bd6', '#d1495b', '#e09f3e', '#3aa3a3'];
export function usableColor(c) {
  if (!c || typeof c !== 'string') return null;
  const m = c.trim().match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (!m) return null;
  if (m[2] && parseInt(m[2], 16) < 0x80) return null; // transparent ou presque
  return '#' + m[1];
}
const utcIso = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

// Normalise un événement : { id, title, calendarId, color, allDay, start (ms), end (ms), startDay, endDay (inclus), location, description, series }
function normalize(e, cals) {
  const cal = cals.find(c => c.id === String(e.calendarId));
  const allDay = !!e.isAllDay;
  const startDay = allDay ? utcIso(e.startDate + 12 * 3600e3) : isoDay(new Date(e.startDate));
  let endDay = allDay ? utcIso((e.endDate || e.startDate + DAY) - 12 * 3600e3) : isoDay(new Date((e.endDate || e.startDate) - 1));
  if (endDay < startDay) endDay = startDay;
  return {
    id: String(e.id), title: e.title || '(sans titre)', calendarId: String(e.calendarId ?? ''), color: usableColor(e.color) || cal?.color || '#4a7fb5',
    calendarTitle: cal?.title || '', allDay, start: e.startDate, end: e.endDate || e.startDate, startDay, endDay,
    location: e.location || '', description: e.description || '', series: !!e.isPartOfSeries, writable: cal ? cal.writable : true,
  };
}

let eventsCache = { from: 0, to: 0, list: [] };
export const cachedEvents = () => eventsCache.list;
// Événements à venir (6 semaines) : utilisés par le widget et le coach
let upcomingEvents = [];
export const getUpcoming = () => upcomingEvents;
export const setUpcoming = (l) => { upcomingEvents = l; };

export async function listEvents(fromDay, toDay) {
  const from = parseDay(fromDay).getTime() - DAY, to = parseDay(toDay).getTime() + 2 * DAY;
  const cals = await listCalendars();
  const hidden = new Set(calSettings().hidden);
  let raw = [];
  if (!hasNativeCalendar) raw = (state.localEvents || []).filter(e => e.endDate >= from && e.startDate <= to);
  else {
    try {
      const ids = cals.filter(c => !hidden.has(c.id)).map(c => c.id);
      if (!ids.length) return [];
      raw = (await CAL.listEventsInRange({ from, to, calendarIds: ids })).result || [];
    } catch (e) { console.error(e); raw = []; }
  }
  const list = raw.map(e => normalize(e, cals))
    .filter(e => !hidden.has(e.calendarId) && e.endDay >= fromDay && e.startDay <= toDay)
    .sort((a, b) => (a.startDay.localeCompare(b.startDay)) || (b.allDay - a.allDay) || a.start - b.start);
  eventsCache = { from, to, list };
  return list;
}

// ev : { title, allDay, startDay, endDay, startTime, endTime, location, description, calendarId }
function toPlugin(ev) {
  let startDate, endDate;
  if (ev.allDay) { startDate = parseDay(ev.startDay).getTime() + 12 * 3600e3; endDate = parseDay(ev.endDay || ev.startDay).getTime() + 12 * 3600e3; }
  else {
    const [sh, sm] = (ev.startTime || '09:00').split(':').map(Number);
    const s = parseDay(ev.startDay); s.setHours(sh, sm, 0, 0);
    let e;
    if (ev.endTime) { const [eh, em] = ev.endTime.split(':').map(Number); e = parseDay(ev.endDay || ev.startDay); e.setHours(eh, em, 0, 0); }
    if (!e || e <= s) e = new Date(s.getTime() + 3600e3);
    startDate = s.getTime(); endDate = e.getTime();
  }
  return { title: ev.title, isAllDay: !!ev.allDay, startDate, endDate, location: ev.location || undefined, description: ev.description || undefined };
}

export async function defaultCalendarId() {
  const cals = await listCalendars();
  const s = calSettings();
  if (s.defaultId && cals.some(c => c.id === s.defaultId && c.writable)) return s.defaultId;
  const google = cals.find(c => c.writable && /@gmail|google/i.test(c.account) && c.title === c.account);
  return (google || cals.find(c => c.writable))?.id || null;
}

export async function createEvent(ev) {
  const data = toPlugin(ev);
  const calendarId = ev.calendarId || await defaultCalendarId();
  if (!hasNativeCalendar) {
    (state.localEvents ||= []).push({ id: uid(), calendarId: 'local', ...data, endDate: data.isAllDay ? data.endDate + DAY / 2 : data.endDate });
    save(); return true;
  }
  const r = await CAL.createEvent({ ...data, calendarId: calendarId || undefined, alerts: data.isAllDay ? undefined : [-30] });
  return !!r?.id;
}
export async function updateEvent(id, ev) {
  const data = toPlugin(ev);
  if (!hasNativeCalendar) {
    const e = (state.localEvents || []).find(x => x.id === id);
    if (e) Object.assign(e, data, { endDate: data.isAllDay ? data.endDate + DAY / 2 : data.endDate });
    save(); return;
  }
  await CAL.modifyEvent({ id, ...data });
}
export async function deleteEvent(id) {
  if (!hasNativeCalendar) { state.localEvents = (state.localEvents || []).filter(x => x.id !== id); save(); return; }
  await CAL.deleteEvent({ id });
}
export async function openInCalendar(ms) {
  try { await CAL?.openCalendar({ date: ms }); } catch {}
}

// ---------- Saisie rapide en français ----------
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const MONTHS_SHORT = { janv: 0, jan: 0, fev: 1, fevr: 1, mar: 2, avr: 3, mai: 4, juin: 5, juil: 6, aou: 7, sept: 8, sep: 8, oct: 9, nov: 10, dec: 11 };
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Retourne { title, startDay, endDay, startTime, endTime, allDay, location, matched } ; null si aucune date trouvée
export function parseQuick(input, now = new Date()) {
  let text = ' ' + input.trim() + ' ';
  const low = () => strip(text);
  const cut = (re, ok = () => true) => { const m = low().match(re); if (!m || !ok(m)) return null; const i = m.index; text = text.slice(0, i) + ' ' + text.slice(i + m[0].length); return m; };
  const today = parseDay(isoDay(now));
  let day = null, endDay = null, startTime = null, endTime = null, location = '';

  // Lieu : « @ lieu » ou « lieu : … »
  let m = text.match(/\s@\s?([^@]+?)\s*$/) || text.match(/\s(?:lieu|à l'adresse)\s*:\s*(.+?)\s*$/i);
  if (m) { location = m[1].trim(); text = text.slice(0, m.index) + ' '; }

  // Plage de dates : « du 12 au 15 janvier », « du 12/01 au 15/01 »
  const dm = (s) => {
    let x = s.match(/(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?/);
    if (x) { let y = x[3] ? Number(x[3].length === 2 ? '20' + x[3] : x[3]) : null; return { d: +x[1], mo: +x[2] - 1, y }; }
    x = s.match(/(\d{1,2})(?:er)?\s+([a-z]+)\.?(?:\s+(\d{4}))?/);
    if (x) { const k = MONTHS.findIndex(n => n === x[2]); const mo = k >= 0 ? k : MONTHS_SHORT[x[2]] ?? MONTHS_SHORT[x[2].slice(0, 4)] ?? MONTHS_SHORT[x[2].slice(0, 3)]; if (mo !== undefined) return { d: +x[1], mo, y: x[3] ? +x[3] : null }; }
    return null;
  };
  const resolve = (o, ref = today) => {
    let y = o.y ?? ref.getFullYear();
    let d = new Date(y, o.mo, o.d);
    if (o.y == null && d < addDays(ref, -1)) d = new Date(y + 1, o.mo, o.d);
    return d;
  };
  const DATE = String.raw`(\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?|\d{1,2}(?:er)?\s+[a-z]+\.?(?:\s+\d{4})?)`;
  m = cut(new RegExp(String.raw`\sdu\s+(\d{1,2}(?:er)?)(?:\s+([a-z]+))?\s+au\s+` + DATE + String.raw`(?=\s)`), (x) => !!dm(x[3]));
  if (m) {
    const e = dm(m[3]);
    if (e) {
      const endD = resolve(e);
      const s = m[2] ? dm(m[1] + ' ' + m[2]) : { d: parseInt(m[1]), mo: endD.getMonth(), y: endD.getFullYear() };
      const startD = s ? new Date(s.y ?? endD.getFullYear(), s.mo, s.d) : endD;
      day = startD > endD ? new Date(startD.getFullYear() - 1, startD.getMonth(), startD.getDate()) : startD; endDay = endD;
    }
  }
  if (!day) {
    m = cut(new RegExp(String.raw`\s(?:le\s+)?` + DATE + String.raw`(?=\s)`), (x) => !!dm(x[1]));
    if (m) day = resolve(dm(m[1]));
  }
  if (!day) {
    if (cut(/\s(?:apres-demain|apres demain)(?=\s)/)) day = addDays(today, 2);
    else if (cut(/\sdemain(?=\s)/)) day = addDays(today, 1);
    else if (cut(/\s(?:aujourd'hui|aujourdhui|ce soir|ce matin|cet apres-midi)(?=\s)/)) day = today;
    else {
      m = cut(new RegExp(String.raw`\s(?:ce\s+|le\s+)?(${WEEKDAYS.join('|')})(\s+prochain)?(?=\s)`));
      if (m) { const w = WEEKDAYS.indexOf(m[1]); let n = (w - today.getDay() + 7) % 7; if (n === 0 || m[2]) n = n === 0 ? 7 : n; day = addDays(today, n); }
      else {
        m = cut(/\s(?:dans|d'ici)\s+(\d+)\s+(jours?|semaines?)(?=\s)/);
        if (m) day = addDays(today, +m[1] * (m[2].startsWith('sem') ? 7 : 1));
      }
    }
  }
  // Heures : « 14h-16h », « de 14h à 16h30 », « 10h35 », « 10:35 », « à 9h »
  const T = String.raw`(\d{1,2})(?:h|:)(\d{2})?`;
  m = cut(new RegExp(String.raw`\s(?:de\s+|entre\s+)?` + T + String.raw`\s*(?:-|à|a|et|jusqu'a)\s*` + T + String.raw`(?=\s)`));
  if (m) { startTime = `${pad(+m[1])}:${m[2] || '00'}`; endTime = `${pad(+m[3])}:${m[4] || '00'}`; }
  else {
    m = cut(new RegExp(String.raw`\s(?:a\s+|vers\s+|des\s+)?` + T + String.raw`(?=\s)`));
    if (m && +m[1] < 24) startTime = `${pad(+m[1])}:${m[2] || '00'}`;
  }
  // Durée : « pendant 2h », « 1h30 de … » (après une heure de début)
  if (startTime && !endTime) {
    m = cut(/\s(?:pendant|duree)\s+(\d{1,2})h(\d{2})?(?=\s)|\s(?:pendant|duree)\s+(\d{1,3})\s*min(?=\s)/);
    if (m) {
      const mins = m[3] ? +m[3] : (+m[1] * 60 + (+m[2] || 0));
      const [h, mi] = startTime.split(':').map(Number); const t = h * 60 + mi + mins;
      endTime = `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`;
    }
  }
  if (!day && !startTime) return null;
  if (!day) day = today;
  const title = text.replace(/\s+/g, ' ').replace(/^\s*[-–,:]\s*|\s*[-–,:]\s*$/g, '').trim();
  return {
    title: title ? title[0].toUpperCase() + title.slice(1) : '', startDay: isoDay(day), endDay: isoDay(endDay || day),
    startTime, endTime, allDay: !startTime, location,
  };
}

// ---------- Import .ics ----------
export function parseIcs(text) {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const out = []; let cur = null;
  const unesc = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  const parseDt = (val, params) => {
    if (/VALUE=DATE(?!-)/.test(params) || /^\d{8}$/.test(val)) return { day: `${val.slice(0, 4)}-${val.slice(4, 6)}-${val.slice(6, 8)}`, allDay: true };
    const m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
    if (!m) return null;
    let d;
    if (m[7]) d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
    else d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); // heure locale (TZID supposé = fuseau du téléphone)
    return { day: isoDay(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, allDay: false };
  };
  for (const l of lines) {
    if (l === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (l === 'END:VEVENT') { if (cur?.start) out.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = l.indexOf(':'); if (i < 0) continue;
    const head = l.slice(0, i), val = l.slice(i + 1);
    const [name, ...params] = head.split(';'); const p = params.join(';');
    if (name === 'SUMMARY') cur.title = unesc(val);
    else if (name === 'LOCATION') cur.location = unesc(val);
    else if (name === 'DESCRIPTION') cur.description = unesc(val).slice(0, 2000);
    else if (name === 'DTSTART') cur.start = parseDt(val, p);
    else if (name === 'DTEND') cur.end = parseDt(val, p);
    else if (name === 'RRULE') cur.recurring = true;
  }
  return out.map(e => {
    const allDay = e.start.allDay;
    let endDay = e.end?.day || e.start.day;
    if (allDay && e.end) endDay = isoDay(addDays(parseDay(e.end.day), -1)); // DTEND exclusif
    if (endDay < e.start.day) endDay = e.start.day;
    return { title: e.title || '(sans titre)', allDay, startDay: e.start.day, endDay, startTime: e.start.time || null, endTime: e.end?.time || null, location: e.location || '', description: e.description || '', recurring: !!e.recurring };
  });
}

// ---------- Événements extraits par Claude (JSON) ----------
export function parseClaudeEvents(text) {
  const tries = [];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence) tries.push(fence[1]);
  const a = text.indexOf('{'), b = text.lastIndexOf('}'); if (a >= 0 && b > a) tries.push(text.slice(a, b + 1));
  for (const t of tries) {
    try {
      const o = JSON.parse(t.trim());
      if (!Array.isArray(o.events)) continue;
      return o.events.filter(e => e?.title && e?.start).map(e => {
        const s = String(e.start), en = String(e.end || e.start);
        const allDay = e.allDay === true || /^\d{4}-\d{2}-\d{2}$/.test(s);
        return {
          title: String(e.title).slice(0, 200), allDay,
          startDay: s.slice(0, 10), endDay: en.slice(0, 10) < s.slice(0, 10) ? s.slice(0, 10) : en.slice(0, 10),
          startTime: allDay ? null : (s.slice(11, 16) || null), endTime: allDay ? null : (en.length > 10 ? en.slice(11, 16) : null),
          location: e.location ? String(e.location) : '', description: e.description ? String(e.description) : '',
        };
      }).filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e.startDay));
    } catch {}
  }
  return null;
}

export const EVENTS_PROMPT = `Extrais tous les événements datés du document joint (billet d'avion ou de train, réservation, convocation, planning de cours, programme…) pour les ajouter à mon agenda.
Règles :
- Un événement par vol, trajet, rendez-vous ou session. Pour un vol : titre du type « ✈️ Vol AF123 Paris CDG → Dakar DSS », heure de départ et d'arrivée en heure locale de départ, et dans la description : numéro de réservation, terminal, siège, bagages si présents.
- Pour une période sur plusieurs jours sans horaire (cours, stage, séjour) : un seul événement « toute la journée » avec date de début et de fin incluses.
- N'invente rien : si une information manque, laisse-la vide.
Réponds uniquement avec UN bloc de code json dans ce format exact (je vais le copier dans mon appli) :
\`\`\`json
{"events":[{"title":"...","start":"AAAA-MM-JJTHH:MM","end":"AAAA-MM-JJTHH:MM","allDay":false,"location":"...","description":"..."},
{"title":"...","start":"AAAA-MM-JJ","end":"AAAA-MM-JJ","allDay":true,"location":"","description":""}]}
\`\`\``;
