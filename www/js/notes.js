// Notes : prise de notes simple avec épinglage et recherche
import { state, save, uid } from './store.js';
import { $, esc, icon, toast, openSheet, closeSheets, autosize } from './ui.js';
import { toTrash, restore } from './trash.js';

let query = '', rerender = () => {}, editing = null, pinned = false;

function fmt(ts) {
  const d = new Date(ts), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toTimeString().slice(0, 5);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}

export function renderNotes(main) {
  const q = query.trim().toLowerCase();
  const notes = state.notes
    .filter(n => !q || (n.title + ' ' + n.body).toLowerCase().includes(q))
    .sort((a, b) => (b.pinned - a.pinned) || b.updatedAt - a.updatedAt);
  const searchHtml = state.notes.length > 3 || q ? `<div class="search"><input class="input" id="noteSearch" placeholder="Rechercher dans les notes" value="${esc(query)}"></div>` : '';
  let html = searchHtml;
  if (!state.notes.length) html += `<div class="empty"><div class="big">📝</div>Aucune note.<br>Idées, comptes rendus, listes… tout ce qui te passe par la tête.</div>`;
  else if (!notes.length) html += `<div class="empty">Aucune note ne correspond.</div>`;
  html += `<div class="notes-grid">${notes.map(n => `
    <div class="note-card" data-note="${n.id}">
      ${n.pinned ? `<span class="pin">${icon.pin}</span>` : ''}
      ${n.title ? `<div class="note-title">${esc(n.title)}</div>` : ''}
      <div class="note-body">${esc(n.body.slice(0, 280))}</div>
      <div class="note-date">${fmt(n.updatedAt)}</div>
    </div>`).join('')}</div>`;
  const hadFocus = document.activeElement?.id === 'noteSearch';
  main.innerHTML = html;
  const s = $('noteSearch');
  if (s) {
    s.oninput = () => { query = s.value; rerender(); };
    if (hadFocus) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }
  return state.notes.length ? `${state.notes.length} note${state.notes.length > 1 ? 's' : ''}` : '';
}

export function onNotesClick(e) {
  const c = e.target.closest('[data-note]'); if (!c) return false;
  const n = state.notes.find(x => x.id === c.dataset.note); if (n) openNote(n);
  return true;
}

export function initNotes(render) {
  rerender = render;
  autosize($('nBody'));
  $('nPin').onclick = () => { pinned = !pinned; $('nPin').classList.toggle('on', pinned); };
  $('nDelete').onclick = () => {
    if (!editing) { editing = 'discard'; closeSheets(); return; }
    const n = editing;
    state.notes = state.notes.filter(x => x !== n); editing = 'discard';
    const entry = toTrash('note', n); save(); closeSheets(); rerender();
    toast('Note mise à la corbeille', 'Annuler', () => { restore(entry, true); rerender(); });
  };
  $('nDone').onclick = () => closeSheets();
}

export function openNote(n) {
  editing = n || null; pinned = !!n?.pinned;
  $('nTitle').value = n?.title || '';
  $('nBody').value = n?.body || '';
  $('nPin').classList.toggle('on', pinned);
  $('nMeta').textContent = n ? 'Modifiée ' + fmt(n.updatedAt) : '';
  openSheet('noteSheet', commit);
  requestAnimationFrame(() => $('nBody').dispatchEvent(new Event('input')));
  if (!n) setTimeout(() => $('nBody').focus(), 250);
}

// Enregistrement automatique à la fermeture
function commit() {
  if (editing === 'discard') { editing = null; return; }
  const title = $('nTitle').value.trim(), body = $('nBody').value.replace(/\s+$/, '');
  if (!editing) {
    if (title || body) state.notes.push({ id: uid(), title, body, pinned, createdAt: Date.now(), updatedAt: Date.now() });
  } else if (!title && !body) {
    state.notes = state.notes.filter(x => x !== editing);
  } else if (editing.title !== title || editing.body !== body || editing.pinned !== pinned) {
    Object.assign(editing, { title, body, pinned, updatedAt: editing.title !== title || editing.body !== body ? Date.now() : editing.updatedAt });
  }
  editing = null;
  save(); rerender();
}
