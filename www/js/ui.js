// Petits utilitaires d'interface : sélection, échappement, toasts, feuilles
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const vibrate = (ms = 12) => { try { navigator.vibrate?.(ms); } catch {} };

export const icon = {
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>',
  cal: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  bell: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  sub: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg>',
  target: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
  x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  trash: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  done: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>',
  pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z"/></svg>',
  fire: '🔥',
};

// ---------- Toast ----------
let toastTimer;
export function toast(msg, actionLabel, action) {
  $('toastMsg').textContent = msg;
  const b = $('toastAction');
  b.hidden = !actionLabel; b.textContent = actionLabel || '';
  b.onclick = () => { $('toast').classList.remove('show'); action?.(); };
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), actionLabel ? 4500 : 3000);
}

// ---------- Feuilles (bottom sheets) ----------
const onCloseHandlers = new Map();
export function openSheet(id, onClose) {
  $('toast').classList.remove('show');
  $('backdrop').classList.add('open');
  $(id).classList.add('open');
  $(id).scrollTop = 0;
  if (onClose) onCloseHandlers.set(id, onClose);
}
export function closeSheets() {
  document.activeElement?.blur?.();
  $('backdrop').classList.remove('open');
  document.querySelectorAll('.sheet.open').forEach(s => {
    s.classList.remove('open');
    const fn = onCloseHandlers.get(s.id); onCloseHandlers.delete(s.id); fn?.();
  });
}
export const anySheetOpen = () => !!document.querySelector('.sheet.open');

// Contrôle segmenté générique
export function segment(el, value, onChange) {
  const set = (v) => { el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === String(v))); };
  set(value);
  el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; set(b.dataset.v); onChange(b.dataset.v); };
  return set;
}
export function switchCtl(el, value, onChange) {
  el.classList.toggle('on', !!value);
  el.onclick = () => { const v = !el.classList.contains('on'); el.classList.toggle('on', v); onChange(v); };
}

// Zone de texte qui grandit avec le contenu
export function autosize(ta) {
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  ta.addEventListener('input', fit); requestAnimationFrame(fit);
}
