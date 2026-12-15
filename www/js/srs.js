// Révision espacée, partagée par les sourates (qdata.js) et les douas (ddata.js)
import { todayIso, isoDay, addDays, parseDay } from './store.js';

export function dueDate(m) { return m.last ? isoDay(addDays(parseDay(m.last), Math.round(m.interval || 3))) : todayIso(); }

// Note après révision : 'easy' | 'hesit' | 'hard'
export function rate(m, q) {
  m.ease = Math.max(1.3, Math.min(3, (m.ease || 2.2) + (q === 'easy' ? 0.1 : q === 'hesit' ? -0.1 : -0.3)));
  m.interval = q === 'hard' ? 1 : q === 'hesit' ? Math.max(2, (m.interval || 3) * 1.2) : Math.max(3, (m.interval || 3) * m.ease);
  m.last = todayIso();
  (m.history ||= []).push({ d: todayIso(), q }); m.history = m.history.slice(-30);
  return m;
}
