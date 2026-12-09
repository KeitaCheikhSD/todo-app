// Corbeille : tout élément supprimé reste récupérable 30 jours
import { state, save, uid } from './store.js';
import { $, esc, toast } from './ui.js';

const DAYS = 30;
const LABEL = { task: 'Tâche', note: 'Note', goal: 'Objectif', routine: 'Routine', list: 'Liste' };

export function purgeTrash() {
  state.trash ||= [];
  const limit = Date.now() - DAYS * 864e5;
  const before = state.trash.length;
  state.trash = state.trash.filter(e => e.at > limit);
  if (state.trash.length !== before) save();
}

// Met un élément à la corbeille (l'appelant l'a déjà retiré de sa collection). Renvoie l'entrée.
export function toTrash(type, item, extra = {}) {
  state.trash ||= [];
  const entry = { id: uid(), type, item, extra, at: Date.now() };
  state.trash.unshift(entry);
  return entry;
}

export function restore(entry, silent) {
  const { type, item, extra } = entry;
  state.trash = (state.trash || []).filter(e => e !== entry);
  if (type === 'task') state.tasks.push(item);
  if (type === 'note') state.notes.push(item);
  if (type === 'routine') state.routines.push(item);
  if (type === 'goal') {
    state.goals.push(item);
    (extra.tasks || []).forEach(id => { const t = state.tasks.find(x => x.id === id); if (t) t.goalId = item.id; });
    (extra.routines || []).forEach(id => { const r = state.routines.find(x => x.id === id); if (r) r.goalId = item.id; });
    (extra.children || []).forEach(id => { const c = state.goals.find(x => x.id === id); if (c) c.parentId = item.id; });
  }
  if (type === 'list') { state.lists.push(item); (extra.tasks || []).forEach(t => state.tasks.push(t)); }
  save();
  if (!silent) toast(`${LABEL[type]} restauré${type === 'note' || type === 'tâche' || type === 'task' || type === 'routine' || type === 'list' ? 'e' : ''} ✓`);
}

const title = (e) => e.item.title || e.item.name || (e.item.body || '').slice(0, 60) || '(sans titre)';
const ago = (ts) => { const d = Math.floor((Date.now() - ts) / 864e5); return d === 0 ? "aujourd'hui" : d === 1 ? 'hier' : `il y a ${d} j`; };

export function renderTrash(main) {
  purgeTrash();
  const list = state.trash;
  main.innerHTML = list.length ? `
    <div class="hint" style="margin:0 6px 10px">Les éléments sont supprimés définitivement après ${DAYS} jours.</div>
    ${list.map(e => `<div class="trash-row" data-trash="${e.id}">
      <div class="task-body"><div class="task-title">${esc(title(e))}</div>
      <div class="meta"><span>${LABEL[e.type]}</span><span>supprimé ${ago(e.at)}</span><span>encore ${Math.max(0, DAYS - Math.floor((Date.now() - e.at) / 864e5))} j</span></div></div>
      <button class="text-btn small" data-trash-restore>Restaurer</button>
    </div>`).join('')}
    <div class="actions"><button class="btn ghost danger-text" data-trash-empty>Vider la corbeille</button></div>`
    : `<div class="empty"><div class="big">🗑️</div>La corbeille est vide.</div>`;
  return list.length ? `${list.length} élément${list.length > 1 ? 's' : ''}` : '';
}

let confirmEmpty = false;
export function onTrashClick(e, rerender) {
  const row = e.target.closest('[data-trash]');
  if (row && e.target.closest('[data-trash-restore]')) {
    const entry = state.trash.find(x => x.id === row.dataset.trash);
    if (entry) { restore(entry); rerender(); }
    return true;
  }
  if (e.target.closest('[data-trash-empty]')) {
    if (!confirmEmpty) { confirmEmpty = true; e.target.closest('[data-trash-empty]').textContent = 'Confirmer : tout supprimer définitivement'; setTimeout(() => { confirmEmpty = false; }, 4000); return true; }
    confirmEmpty = false; state.trash = []; save(); toast('Corbeille vidée'); rerender(); return true;
  }
  return false;
}
