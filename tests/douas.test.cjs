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
    return ['2027-01-04', '2027-01-05', '2027-01-09', '2027-01-10', '2027-01-06'].map(iso => D.morningTime(iso));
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

// ---------- Tâche 3 : page Douas ----------
async function goDouas(p) {
  await p.evaluate(() => document.querySelector('[data-go="douas"]') || null);
  await p.click('#menuBtn').catch(() => {});
  await p.click('[data-go="douas"]');
  await p.waitForSelector('[data-d-tab]');
}
test('menu_et_onglets', async () => {
  const p = await open();
  await p.click('#menuBtn');
  const items = await p.$$eval('#drawerNav [data-go]', els => els.map(e => e.dataset.go));
  eq(items[items.indexOf('coran') + 1], 'douas', 'Douas juste après Coran');
  await p.click('[data-go="douas"]'); await p.waitForSelector('[data-d-tab]');
  eq(await p.$$eval('[data-d-tab]', els => els.map(e => e.textContent.trim())), ['🌿 Thèmes', '📿 Adhkar', '🧠 Apprendre']);
  eq(await p.$$eval('[data-d-theme]', els => els.length), 11, 'thèmes');
  ok((await p.textContent('[data-d-theme="paradis"]')).match(/\d+/), 'nombre de douas affiché');
  ok(!p.errors.length, p.errors.join(' | '));
  await p.context().close();
});
test('fiche_sunna', async () => {
  const p = await open(); await goDouas(p);
  await p.click('[data-d-theme="paradis"]'); await p.click('[data-d-open="sayyid-istighfar"]');
  await p.waitForSelector('#duaSheet.open .d-ar');
  const t = await p.textContent('#duaSheet');
  ok(t.includes('اللهم أنت ربي'), 'arabe'); ok(t.includes('Allâhumma anta rabbî'), 'phonétique'); ok(t.includes('Tu es mon Seigneur'), 'traduction');
  ok(t.includes('⚠ Traduction à vérifier'), 'mention'); ok(t.includes('Paradis'), 'récompense'); ok(/Source : Al-Bukhari/.test(t), 'source');
  await p.context().close();
});
test('fiche_coran_hors_ligne', async () => {
  const p = await open({ block: ['quranenc.com'] }); await goDouas(p);
  await p.click('[data-d-theme="coran"]'); await p.click('[data-d-open="rabbana-atina"]');
  await p.waitForSelector('#duaSheet.open .qv-ar');
  const t = await p.textContent('#duaSheet');
  ok(t.includes('Traduction indisponible hors connexion'), 'message hors connexion'); ok(t.includes('Coran 2:201'), 'source');
  ok(!p.errors.length, p.errors.join(' | '));
  await p.context().close();
});
test('boutons_phon_fr', async () => {
  const p = await open(); await goDouas(p);
  await p.click('[data-d-theme="paradis"]'); await p.click('[data-d-open="sayyid-istighfar"]'); await p.waitForSelector('#duaSheet.open .d-tr');
  await p.click('[data-d-pref="showTr"]'); await p.waitForTimeout(100);
  eq(await p.$$eval('#duaSheet .d-tr', e => e.length), 0, 'phonétique masquée');
  await p.click('[data-d-pref="showFr"]'); await p.waitForTimeout(100);
  eq(await p.$$eval('#duaSheet .d-fr', e => e.length), 0, 'traduction masquée');
  const s = await state(p); eq([s.duas.prefs.showTr, s.duas.prefs.showFr], [false, false], 'réglage mémorisé');
  await p.context().close();
});
test('adhkar_compteur', async () => {
  const p = await open(); await goDouas(p);
  await p.click('[data-d-tab="adhkar"]'); await p.waitForSelector('[data-dk="bismillah-la-yadurru"]');
  for (let i = 0; i < 3; i++) { await p.click('[data-dk="bismillah-la-yadurru"]'); await p.waitForTimeout(60); }
  const card = await p.$('[data-dk="bismillah-la-yadurru"]');
  ok(await card.evaluate(e => e.classList.contains('done')), 'carte repliée');
  ok((await card.textContent()).includes('3 / 3'), 'compteur 3 / 3');
  await p.context().close();
});
test('apprendre', async () => {
  const p = await open(); await goDouas(p);
  await p.click('[data-d-theme="paradis"]'); await p.click('[data-d-open="la-hawla"]'); await p.waitForSelector('[data-d-learn]');
  await p.click('[data-d-learn]'); await p.waitForTimeout(100);
  await p.click('#backdrop', { position: { x: 20, y: 20 } }); await p.waitForTimeout(300);
  await p.click('[data-d-tab="learn"]'); await p.waitForSelector('[data-d-mask]');
  await p.click('[data-d-mask]'); ok(await p.$('.d-week .masked'), 'texte masqué');
  await p.click('[data-d-known]'); await p.waitForTimeout(100);
  const t = await p.textContent('main');
  ok(t.includes('Un trésor du Paradis') && /Prochaine révision/.test(t), 'dans les douas apprises');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.state.duas.mem['la-hawla'].last = '2020-01-01'; S.save(); });
  await p.click('[data-d-tab="themes"]'); await p.click('[data-d-tab="learn"]');
  await p.click('[data-d-rate="la-hawla:hesit"]'); await p.waitForTimeout(100);
  const s = await state(p); eq(s.duas.mem['la-hawla'].history.at(-1).q, 'hesit', 'note enregistrée');
  await p.context().close();
});
test('retour', async () => {
  const p = await open(); await goDouas(p);
  await p.click('[data-d-theme="paradis"]'); await p.click('[data-d-open="la-hawla"]'); await p.waitForSelector('#duaSheet.open');
  await p.evaluate(async () => { (await import('./js/ui.js')).closeSheets(); });
  ok(!(await p.$('#duaSheet.open')), 'fiche fermée');
  ok(await p.$('[data-d-open="la-hawla"]'), 'toujours sur la page Douas');
  await p.context().close();
});

// ---------- Tâche 4 : rituel du soir ----------
const NIGHT = '2027-01-04T22:10:00';
const props = (p, setup) => p.evaluate(async (setup) => {
  const S = await import('./js/store.js'); const Rt = await import('./js/ritual.js'); const D = await import('./js/ddata.js'); await D.loadDuas();
  const iso = Rt.tomorrowIso();
  if (setup.type) (S.state.ritualLog ||= {})[iso] = { ...(S.state.ritualLog?.[iso] || {}), type: setup.type, checked: [], answers: {}, done: false };
  if (setup.due) { D.setWeek('la-hawla'); D.markLearned('la-hawla'); S.state.duas.mem['la-hawla'].last = '2027-01-02'; }
  const r = Rt.proposals(iso);
  return { all: [...r.list, ...r.waiting].map(c => c.title), list: r.list.map(c => c.title), max: Rt.ritualSettings().max[r.type] ?? 3 };
}, setup);
test('rituel_adhkar_soir', async () => {
  const p = await open({ now: NIGHT });
  const r = await props(p, { type: 'eni' });
  ok(r.all.includes('🌙 Adhkar du soir'), 'proposition adhkar du soir : ' + r.all.join(', '));
  await p.context().close();
});
test('rituel_revision_dua', async () => {
  const p = await open({ now: NIGHT });
  const none = await props(p, { type: 'eni' });
  ok(!none.all.some(t => t.startsWith('🤲 Réviser')), 'pas de révision sans doua due');
  const r = await props(p, { type: 'eni', due: true });
  ok(r.all.includes('🤲 Réviser Un trésor du Paradis'), 'révision proposée : ' + r.all.join(', '));
  await p.context().close();
});
test('garde_fou', async () => {
  const p = await open({ now: NIGHT });
  const r = await props(p, { type: 'work', due: true });
  ok(r.list.length <= r.max && r.max === 1, `au plus ${r.max} proposition(s), obtenu ${r.list.length}`);
  await p.context().close();
});

// ---------- Tâche 5 : notification du matin et widget ----------
test('notif_matin_selon_type', async () => {
  const p = await open({ now: '2027-01-04T20:00:00' });
  const r = await p.evaluate(async () => {
    const S = await import('./js/store.js'); const N = await import('./js/native.js'); const D = await import('./js/ddata.js');
    const id = D.dstate().routines.matin, out = {};
    for (const type of ['work', 'weekend']) {
      S.state.ritualLog = { '2027-01-05': { type, checked: [], answers: {}, done: true } };
      const n = N.buildNotifications().find(x => x.extra?.kind === 'routine' && x.extra.id === id && x.extra.period === '2027-01-05');
      out[type] = n && n.schedule.at.toTimeString().slice(0, 5);
    }
    return out;
  });
  eq(r, { work: '06:40', weekend: '09:00' });
  await p.context().close();
});
test('widget_dua', async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch(); const pg = await b.newPage();
  await pg.addInitScript(() => { window.__prefs = {}; window.Capacitor = { Plugins: { Preferences: { set: async (o) => { window.__prefs[o.key] = o.value; }, get: async () => ({ value: null }) } } }; });
  await pg.goto(process.env.BASE || 'http://localhost:8765/'); await pg.waitForTimeout(500);
  const r = await pg.evaluate(async () => {
    const N = await import('./js/native.js'); const D = await import('./js/ddata.js'); await D.loadDuas();
    N.updateWidget(); await new Promise(r => setTimeout(r, 50));
    const w = JSON.parse(window.__prefs.widget_data);
    return { t: w.dua?.t, expected: D.duaOfDay().title, l: (w.dua?.l || '').length, warn: (w.dua?.l || '').includes('à vérifier') };
  });
  await b.close();
  ok(r.t && r.t === r.expected, `widget : ${r.t} / ${r.expected}`);
  ok(r.l > 0 && r.l <= 80, 'extrait de traduction : ' + r.l);
  ok(r.warn, 'mention « à vérifier » sur le widget');
});

// ---------- Corrections après relecture ----------
const AI_GOAL = { id: 'gAI', title: 'Devenir AI engineer', horizon: 'long', steps: [], done: false, createdAt: Date.now(), ritual: { on: true, slots: [{ types: ['eni', 'work'], minutes: 40, moment: 'evening', time: '19:30', freq: 'each', label: '🤖 Session AI engineer' }] } };
const QURAN_R = { id: 'rQ', title: '📖 Lire le Coran', freq: 'daily', days: [0, 1, 2, 3, 4, 5, 6], weekday: 1, monthDay: 1, time: null, reminder: false, goalId: null, log: {}, createdAt: Date.now(), ritual: { on: true, types: ['work', 'eni', 'weekend', 'free'], minutes: 12, time: '22:05' } };
test('priorite_ia_preservee', async () => {
  const p = await open({ now: NIGHT });
  const r = await p.evaluate(async ([g, q]) => {
    const S = await import('./js/store.js'); const Rt = await import('./js/ritual.js'); const D = await import('./js/ddata.js'); await D.loadDuas();
    S.state.goals.push(g); S.state.routines.push(q);
    D.setWeek('la-hawla'); D.markLearned('la-hawla'); S.state.duas.mem['la-hawla'].last = '2027-01-02';
    const iso = Rt.tomorrowIso(), out = {};
    for (const type of ['eni', 'work']) { S.state.ritualLog = { [iso]: { type, checked: [], answers: {}, done: false } }; out[type] = Rt.proposals(iso).list.map(c => c.title); }
    return out;
  }, [AI_GOAL, QURAN_R]);
  ok(r.eni.includes('🤖 Session AI engineer'), 'ENI : ' + r.eni.join(', '));
  ok(!r.work.includes('🌙 Adhkar du soir') && !r.work.some(t => t.startsWith('🤲')), 'entreprise : ' + r.work.join(', '));
  await p.context().close();
});
test('notif_matin_type_detecte', async () => {
  const p = await open({ now: '2027-01-08T20:00:00' }); // vendredi soir → samedi
  const r = await p.evaluate(async () => {
    const S = await import('./js/store.js'); const N = await import('./js/native.js'); const D = await import('./js/ddata.js');
    S.state.ritualLog = {};
    const n = N.buildNotifications().find(x => x.extra?.kind === 'routine' && x.extra.id === D.dstate().routines.matin && x.extra.period === '2027-01-09');
    return n && n.schedule.at.toTimeString().slice(0, 5);
  });
  eq(r, '09:00', 'samedi sans type choisi');
  await p.context().close();
});
test('notif_matin_heure_perso', async () => {
  const p = await open({ now: '2027-01-04T20:00:00' });
  const r = await p.evaluate(async () => {
    const S = await import('./js/store.js'); const N = await import('./js/native.js'); const D = await import('./js/ddata.js');
    S.state.routines.find(x => x.id === D.dstate().routines.matin).time = '08:00';
    S.state.ritualLog = { '2027-01-05': { type: 'work', checked: [], answers: {}, done: true } };
    const n = N.buildNotifications().find(x => x.extra?.kind === 'routine' && x.extra.id === D.dstate().routines.matin && x.extra.period === '2027-01-05');
    return n && n.schedule.at.toTimeString().slice(0, 5);
  });
  eq(r, '08:00', 'heure choisie par l\'utilisateur');
  await p.context().close();
});
test('adhkar_soir_formulation', async () => {
  const p = await open({ now: '2027-01-04T21:00:00' }); await goDouas(p);
  await p.click('[data-d-tab="adhkar"]'); await p.click('[data-d-when="soir"]'); await p.waitForSelector('[data-dk="asbahna-al-mulk"]');
  const t = await p.textContent('[data-dk="asbahna-al-mulk"]');
  ok(t.includes('أمسينا') && t.includes('Amsaynâ'), 'formulation du soir visible');
  await p.context().close();
});
test('rituel_revision_demarrage_a_froid', async () => {
  const p = await open({ now: NIGHT });
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.state.duas.mem['la-hawla'] = { status: 'known', last: '2027-01-01', interval: 3, ease: 2.2 }; S.save(); });
  await p.reload(); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => { const Rt = await import('./js/ritual.js'); const iso = Rt.tomorrowIso(); const x = Rt.proposals(iso); return [...x.list, ...x.waiting].map(c => c.title); });
  ok(r.includes('🤲 Réviser Un trésor du Paradis'), 'sans ouvrir la page Douas : ' + r.join(', '));
  await p.context().close();
});

if (require.main === module) run();
module.exports = { OLD };
