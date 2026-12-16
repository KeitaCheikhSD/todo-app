// Tout ce qui touche à Android : notifications, widget, partage de fichiers
import { getUpcoming } from './calendar.js';
import { dstate, morningTime, duaOfDay, loadDuas } from './ddata.js';
import { detectType } from './ritual.js';
import { state, save, nextId, parseDay, addDays, isoDay, todayIso, routineAppliesOn, periodKey, HORIZONS } from './store.js';

const P = window.Capacitor?.Plugins || {};
export const isNative = !!window.Capacitor?.isNativePlatform?.();
const LN = isNative ? P.LocalNotifications : null;

const DIGEST_BASE = 900000;     // rappel quotidien : 900000..900013
const ROUTINE_BASE = 2000000;   // routines : 2000000 + nid*20 + jour
const DAYS_AHEAD = 14;

// ---------- Permissions ----------
let permAsked = false, permOk = null;
async function ensurePermission() {
  if (!LN) return false;
  if (permOk) return true;
  try {
    let p = await LN.checkPermissions();
    if (p.display !== 'granted' && !permAsked) { permAsked = true; p = await LN.requestPermissions(); }
    permOk = p.display === 'granted';
  } catch { permOk = false; }
  return permOk;
}

// ---------- Calcul de toutes les notifications à programmer ----------
const at = (iso, hm) => { const d = parseDay(iso); const [h, m] = (hm || '09:00').split(':').map(Number); d.setHours(h, m, 0, 0); return d; };

export function taskReminderDate(t) {
  if (t.reminder == null || !t.due) return null;
  return new Date(at(t.due, t.dueTime).getTime() - t.reminder * 60000);
}
export function goalReminderDate(g) {
  if (g.reminder == null || !g.due) return null;
  return new Date(at(g.due, '09:00').getTime() - g.reminder * 864e5);
}

export function buildNotifications() {
  const now = new Date();
  const out = [];
  const listName = (id) => state.lists.find(l => l.id === id)?.name;

  for (const t of state.tasks) {
    if (t.done) continue;
    let when = t.snoozeUntil && t.snoozeUntil > now.getTime() ? new Date(t.snoozeUntil) : taskReminderDate(t);
    if (!when || when <= now) continue;
    if (!t.notifId) t.notifId = nextId();
    out.push({
      id: t.notifId, title: t.title,
      body: [listName(t.listId), t.dueTime ? 'Échéance à ' + t.dueTime : null, t.subtasks?.length ? `${t.subtasks.filter(s => s.done).length}/${t.subtasks.length} sous-tâches` : null].filter(Boolean).join(' · ') || 'Rappel',
      schedule: { at: when, allowWhileIdle: true },
      actionTypeId: 'TASK', extra: { kind: 'task', id: t.id }, smallIcon: 'ic_stat_notify',
    });
  }

  for (const g of state.goals) {
    if (g.done) continue;
    const when = goalReminderDate(g);
    const hz = HORIZONS.find(h => h.id === g.horizon)?.name || 'Objectif';
    if (when && when > now) {
      if (!g.notifId) g.notifId = nextId();
      out.push({ id: g.notifId, title: '🎯 ' + g.title, body: `${hz} · échéance le ${parseDay(g.due).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`, schedule: { at: when, allowWhileIdle: true }, extra: { kind: 'goal', id: g.id }, smallIcon: 'ic_stat_notify' });
    }
    if (g.review) {
      if (!g.reviewId) g.reviewId = nextId();
      const on = g.review === 'weekly' ? { weekday: 2, hour: 9, minute: 0 } : { day: 1, hour: 9, minute: 0 };
      out.push({ id: g.reviewId, title: '🎯 Point sur ton objectif', body: `${g.title} — où en es-tu ?`, schedule: { on, allowWhileIdle: true }, extra: { kind: 'goal', id: g.id }, smallIcon: 'ic_stat_notify' });
    }
  }

  const today = parseDay(todayIso());
  for (const r of state.routines) {
    if (!r.reminder || !r.time) continue;
    if (!r.nid) r.nid = nextId();
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const d = addDays(today, i);
      if (!routineAppliesOn(r, d)) continue;
      if (r.log[periodKey(r, d)]) continue;
      if (state.tasks.some(t => t.routineId === r.id && t.plan?.day === isoDay(d))) continue; // déjà prévu via le rituel
      // Adhkar du matin : l'heure dépend du type de journée choisi la veille dans le rituel
      // (seulement tant que l'utilisateur n'a pas changé l'heure de la routine)
      const auto = r.id === dstate().routines.matin && r.time === '07:30';
      const when = at(isoDay(d), auto ? morningTime(isoDay(d), detectType(isoDay(d))) : r.time);
      if (when <= now) continue;
      out.push({ id: ROUTINE_BASE + r.nid * 20 + i, title: '🔁 ' + r.title, body: 'Routine du jour', schedule: { at: when, allowWhileIdle: true }, actionTypeId: 'ROUTINE', extra: { kind: 'routine', id: r.id, period: periodKey(r, d) }, smallIcon: 'ic_stat_notify' });
    }
  }

  // Début des blocs planifiés
  const ps = state.settings.planner;
  if (!ps || ps.notifyBlocks !== false) {
    for (const t of state.tasks) {
      if (t.done || !t.plan || t.plan.day < todayIso()) continue;
      const when = at(t.plan.day, t.plan.start);
      if (when <= now) continue;
      if (!t.blockNotifId) t.blockNotifId = nextId();
      const d = t.duration || 30;
      out.push({ id: t.blockNotifId, title: `⏱ ${t.title}`, body: `C'est le moment · ${d < 60 ? d + ' min' : d / 60 + ' h'}${t.deep ? ' · concentration' : ''}`, schedule: { at: when, allowWhileIdle: true }, actionTypeId: 'BLOCK', extra: { kind: 'block', id: t.id }, smallIcon: 'ic_stat_notify' });
    }
  }

  // Rituel du soir « Préparer demain »
  const rt = state.settings.ritual;
  if (rt?.on) {
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const d = addDays(today, i), next = isoDay(addDays(d, 1));
      if (state.ritualLog?.[next]?.done) continue;
      const when = at(isoDay(d), rt.time || '22:00');
      if (when <= now) continue;
      const tomorrowName = addDays(d, 1).toLocaleDateString('fr-FR', { weekday: 'long' });
      out.push({ id: 970000 + i, title: '🌙 Préparer demain', body: rt.setup ? `2 minutes pour ${tomorrowName} : ta préparation et ce que tu veux avancer.` : 'Configure ton rituel du soir (2 min).', schedule: { at: when, allowWhileIdle: true }, extra: { kind: 'ritual' }, smallIcon: 'ic_stat_notify' });
    }
  }

  const fc = state.focus;
  if (fc?.running && fc.endsAt > now.getTime()) {
    out.push({ id: 960000, title: fc.phase === 'work' ? '🍅 Session terminée' : '⏱ Pause terminée', body: fc.phase === 'work' ? 'Bravo ! Prends ta pause.' : 'On reprend ?', schedule: { at: new Date(fc.endsAt), allowWhileIdle: true }, extra: { kind: 'focus' }, smallIcon: 'ic_stat_notify' });
  }

  const gr = state.gym?.rest;
  if (gr && gr.endsAt > now.getTime()) {
    out.push({ id: 965000, title: '⏱ Repos terminé', body: gr.label ? `Série suivante : ${gr.label}` : 'Série suivante !', schedule: { at: new Date(gr.endsAt), allowWhileIdle: true }, extra: { kind: 'gym' }, smallIcon: 'ic_stat_notify' });
  }

  const rv = state.settings.review || { on: true, weekday: 0, time: '19:00' };
  if (rv.on) {
    const [h, m] = (rv.time || '19:00').split(':').map(Number);
    out.push({ id: 950000, title: '🗓️ Revue de la semaine', body: 'Fais le point en 5 minutes et prépare ta semaine prochaine.', schedule: { on: { weekday: (rv.weekday ?? 0) + 1, hour: h, minute: m }, allowWhileIdle: true }, extra: { kind: 'review' }, smallIcon: 'ic_stat_notify' });
  }

  const daily = state.settings.daily;
  if (daily.on) {
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const d = addDays(today, i), iso = isoDay(d);
      const when = at(iso, daily.time);
      if (when <= now) continue;
      const due = state.tasks.filter(t => !t.done && t.due && t.due <= iso);
      const late = due.filter(t => t.due < iso).length;
      const routines = state.routines.filter(r => (r.freq === 'daily' ? r.days.includes(d.getDay()) : routineAppliesOn(r, d)) && !r.log[periodKey(r, d)]);
      const parts = [];
      if (due.length) parts.push(`${due.length} tâche${due.length > 1 ? 's' : ''}${late ? ` (dont ${late} en retard)` : ''}`);
      if (routines.length) parts.push(`${routines.length} routine${routines.length > 1 ? 's' : ''}`);
      const names = due.sort((a, b) => b.priority - a.priority).slice(0, 3).map(t => t.title).join(', ');
      const planned = state.tasks.filter(t => !t.done && t.plan?.day === iso).sort((a, b) => a.plan.start.localeCompare(b.plan.start));
      const evs = getUpcoming().filter(e => !e.allDay && e.startDay === iso).length;
      const body = planned.length
        ? `Ton plan : ${planned.length} bloc${planned.length > 1 ? 's' : ''}${evs ? ` et ${evs} événement${evs > 1 ? 's' : ''}` : ''} · premier à ${planned[0].plan.start} — ${planned[0].title}`
        : parts.length ? parts.join(' · ') + (names ? ' — ' + names : '') + ' · Touche pour planifier ta journée' : 'Rien de prévu aujourd\'hui. Profite !';
      out.push({
        id: DIGEST_BASE + i, title: '☀️ Ta journée',
        body,
        schedule: { at: when, allowWhileIdle: true }, extra: { kind: 'digest' }, smallIcon: 'ic_stat_notify',
      });
    }
  }
  return out;
}

// Re-synchronise toutes les notifications (appelé après chaque changement)
let syncTimer, syncing = false;
export function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 600); }
export async function syncNow() {
  updateWidget();
  if (!LN || syncing) return;
  syncing = true;
  try {
    const before = state.nextNotifId;
    const list = buildNotifications();
    if (state.nextNotifId !== before) save();
    const pending = await LN.getPending();
    if (pending.notifications?.length) await LN.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });
    if (list.length && await ensurePermission()) await LN.schedule({ notifications: list });
  } catch (e) { console.error('sync notifications', e); }
  finally { syncing = false; }
}

// ---------- Actions depuis la notification ----------
export async function initNotifications(handlers) {
  if (!LN) return;
  try {
    await LN.registerActionTypes({ types: [
      { id: 'TASK', actions: [{ id: 'done', title: '✓ Fait' }, { id: 'snooze', title: 'Dans 1 h' }] },
      { id: 'ROUTINE', actions: [{ id: 'done', title: '✓ Fait' }] },
      { id: 'BLOCK', actions: [{ id: 'focus', title: '▶ Focus' }, { id: 'done', title: '✓ Fait' }] },
    ] });
  } catch {}
  LN.addListener('localNotificationActionPerformed', (ev) => {
    const ex = ev.notification?.extra || {};
    handlers[ex.kind]?.(ev.actionId, ex);
  });
  try { await LN.createChannel?.({ id: 'default', name: 'Rappels', importance: 4, vibration: true }); } catch {}
}

// ---------- Widget d'écran d'accueil ----------
// Le widget natif lit ces données dans les préférences partagées (CapacitorStorage)
export function updateWidget() {
  if (!P.Preferences) return;
  const tasks = state.tasks.filter(t => !t.done && (t.due || t.plan)).map(t => t.plan && t.plan.day >= todayIso()
    ? { t: t.title, d: t.plan.day, h: t.plan.start, p: t.priority }
    : { t: t.title, d: t.due, h: t.dueTime || '', p: t.priority }).filter(x => x.d);
  const routines = state.routines.map(r => ({ t: r.title, f: r.freq, days: r.days, w: r.weekday ?? 1, m: r.monthDay || 1, done: Object.keys(r.log).slice(-40) }));
  const events = getUpcoming().slice(0, 80).map(e => ({ t: e.title, d: e.startDay, e: e.endDay, h: e.allDay ? '' : new Date(e.start).toTimeString().slice(0, 5) }));
  const dd = duaOfDay();
  if (!dd) loadDuas().then(() => duaOfDay() && updateWidget()).catch(() => {});
  const dua = dd ? { t: dd.title, l: dd.fr ? (dd.fr.length > 50 ? dd.fr.slice(0, 49).trimEnd() + '…' : dd.fr) + ' (⚠ trad. à vérifier)' : dd.src } : null;
  P.Preferences.set({ key: 'widget_data', value: JSON.stringify({ tasks, routines, events, dua }) }).catch(() => {});
}

// ---------- Export / import ----------
export async function exportBackup() {
  const json = JSON.stringify({ app: 'mes-taches', exportedAt: new Date().toISOString(), data: state }, null, 1);
  const name = `mes-taches-${todayIso()}.json`;
  if (isNative && P.Filesystem && P.Share) {
    const res = await P.Filesystem.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' });
    await P.Share.share({ title: 'Sauvegarde Mes tâches', text: 'Sauvegarde de mes tâches', files: [res.uri], dialogTitle: 'Enregistrer la sauvegarde' });
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  state.settings.lastExport = Date.now();
  save();
}

export function parseBackup(text) {
  const obj = JSON.parse(text);
  const data = obj?.app === 'mes-taches' ? obj.data : obj;
  if (!data || !Array.isArray(data.tasks)) throw new Error('Fichier non reconnu');
  return data;
}
