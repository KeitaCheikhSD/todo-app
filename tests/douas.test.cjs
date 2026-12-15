// Tests de la section Douas
const { test, open, mods, state, eq, ok, run } = require('./helpers.cjs');

const OLD = { version: 2, lists: [{ id: 'perso', name: 'Perso', color: '#4a7fb5' }], tasks: [{ id: 't1', title: 'Ancienne tâche', done: false, subtasks: [] }], routines: [], goals: [], notes: [], settings: { daily: { on: false, time: '08:00' } }, nextNotifId: 5 };
const adhkarRoutines = (s) => s.routines.filter(r => /Adhkar du (matin|soir)/.test(r.title));

// ---------- Tâche 2 : logique ----------
test('migration_etat_ancien', async () => {
  const p = await open({ storage: OLD });
  const s = await state(p);
  ok(s.duas?.seeded === true, 'state.duas.seeded');
  const m = s.routines.find(r => r.title === '🌅 Adhkar du matin'), e = s.routines.find(r => r.title === '🌙 Adhkar du soir');
  ok(m && m.reminder === true, 'routine du matin avec rappel');
  ok(e && e.reminder === false && e.ritual?.on && e.ritual.time === '22:20' && e.ritual.minutes === 10, 'routine du soir dans le rituel');
  eq(e.ritual.types.slice().sort(), ['eni', 'free', 'weekend', 'work']);
  ok(s.tasks.some(t => t.id === 't1'), 'la tâche existante est conservée');
  await p.context().close();
});

test('migration_idempotente', async () => {
  const p = await open({ storage: OLD });
  await p.reload(); await p.waitForTimeout(300); await p.reload(); await p.waitForTimeout(300);
  eq(adhkarRoutines(await state(p)).length, 2, 'routines d\'adhkar');
  await p.context().close();
});

test('routine_supprimee_reste_supprimee', async () => {
  const p = await open({ storage: OLD });
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.state.routines = S.state.routines.filter(r => r.title !== '🌙 Adhkar du soir'); S.save(); });
  await p.reload(); await p.waitForTimeout(300);
  eq(adhkarRoutines(await state(p)).map(r => r.title), ['🌅 Adhkar du matin']);
  await p.context().close();
});

test('srs_identique', async () => {
  const p = await open();
  const r = await mods(p, async () => {
    const { rate } = await import('./js/srs.js');
    const out = {};
    for (const q of ['easy', 'hesit', 'hard']) { const m = { interval: 3, ease: 2.2 }; rate(m, q); out[q] = { ease: Math.round(m.ease * 100) / 100, interval: Math.round(m.interval * 100) / 100, hist: m.history.length }; }
    return out;
  });
  eq(r.easy, { ease: 2.3, interval: 6.9, hist: 1 }, 'easy');
  eq(r.hesit, { ease: 2.1, interval: 3.6, hist: 1 }, 'hesit');
  eq(r.hard, { ease: 1.9, interval: 1, hist: 1 }, 'hard');
  await p.context().close();
});

test('morning_time', async () => {
  const p = await open();
  const r = await mods(p, async () => {
    const S = await import('./js/store.js'); const D = await import('./js/ddata.js');
    S.state.ritualLog = { '2027-01-04': { type: 'work' }, '2027-01-05': { type: 'eni' }, '2027-01-09': { type: 'weekend' }, '2027-01-10': { type: 'free' } };
    return ['2027-01-04', '2027-01-05', '2027-01-09', '2027-01-10', '2027-01-06'].map(D.morningTime);
  });
  eq(r, ['06:40', '07:30', '09:00', '09:00', '07:30']);
  await p.context().close();
});

test('compteur_par_jour', async () => {
  const p = await open({ now: '2027-01-04T08:00:00' });
  const r = await mods(p, async () => {
    const D = await import('./js/ddata.js'); await D.loadDuas();
    const out = [];
    for (let i = 0; i < 3; i++) out.push(D.countDhikr('bismillah-la-yadurru', 'matin'));
    out.push(D.countDhikr('bismillah-la-yadurru', 'matin', '2027-01-05'));
    return out;
  });
  eq(r[2], { n: 3, count: 3, done: true }, '3e appui');
  eq(r[3], { n: 1, count: 3, done: false }, 'le lendemain repart de zéro');
  await p.context().close();
});

test('liste_finie_coche_routine', async () => {
  const p = await open({ now: '2027-01-04T08:00:00' });
  const r = await mods(p, async () => {
    const D = await import('./js/ddata.js'); const S = await import('./js/store.js'); await D.loadDuas();
    const list = D.adhkar('matin');
    for (const d of list) for (let i = 0; i < d.adhkar.count; i++) D.countDhikr(d.id, 'matin');
    const rt = S.state.routines.find(x => x.id === D.dstate().routines.matin);
    return { done: D.listDone('matin'), log: !!rt.log['2027-01-04'], soir: D.listDone('soir') };
  });
  eq(r, { done: true, log: true, soir: false });
  await p.context().close();
});

test('dua_du_jour', async () => {
  const p = await open();
  const r = await mods(p, async () => {
    const D = await import('./js/ddata.js'); await D.loadDuas();
    const a = D.duaOfDay('2027-01-04').id, b = D.duaOfDay('2027-01-04').id;
    const daily = D.duaOfDay('2027-01-04').themes.some(t => ['repas', 'maison', 'sommeil'].includes(t));
    D.setWeek('sayyid-istighfar');
    return { same: a === b, daily, week: D.duaOfDay('2027-01-04').id, status: D.dstate().mem['sayyid-istighfar'].status };
  });
  eq(r, { same: true, daily: true, week: 'sayyid-istighfar', status: 'learning' });
  await p.context().close();
});

test('apprendre_puis_reviser', async () => {
  const p = await open({ now: '2027-01-04T08:00:00' });
  const r = await mods(p, async () => {
    const D = await import('./js/ddata.js'); await D.loadDuas();
    D.setWeek('la-hawla'); D.markLearned('la-hawla');
    const m = { ...D.dstate().mem['la-hawla'] };
    const due = D.dueDuas()[0];
    D.rateDua('la-hawla', 'easy');
    return { status: m.status, interval: m.interval, week: D.dstate().week, due: due.due, after: Math.round(D.dstate().mem['la-hawla'].interval * 10) / 10 };
  });
  eq(r, { status: 'known', interval: 3, week: null, due: '2027-01-07', after: 6.9 });
  await p.context().close();
});

if (require.main === module) run();
module.exports = { OLD };
