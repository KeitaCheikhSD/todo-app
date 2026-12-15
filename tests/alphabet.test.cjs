// Tests de la section Alphabet arabe
const { test, open, state, eq, ok, run } = require('./helpers.cjs');

async function goAlpha(p) {
  await p.evaluate(() => document.querySelector('[data-page="alphabet"],[data-go="alphabet"]')?.click());
  await p.waitForSelector('[data-a-tab]');
}

test('menu_et_parcours', async () => {
  const p = await open();
  await goAlpha(p);
  eq(await p.locator('[data-a-lesson]').count(), 14, 'leçons');
  ok((await p.textContent('#viewSub')).includes('0 / 14'), 'sous-titre');
  await p.click('[data-a-tab="table"]');
  eq(await p.locator('.al-table tbody tr').count(), 28, 'lignes du tableau');
  await p.click('.al-table tbody tr >> nth=1');
  await p.waitForSelector('#alphaSheet.open');
  ok((await p.textContent('#alphaBody')).includes('bâ'), 'fiche du bâ');
  ok((await p.textContent('#alphaBody')).includes('بِسۡمِ'), 'mot exemple lu dans le Coran');
  eq(p.errors, [], 'erreurs');
  await p.context().close();
});

test('lecon_et_quiz_valide', async () => {
  const p = await open();
  await goAlpha(p);
  await p.click('[data-a-lesson="g1"]');
  eq(await p.locator('.al-letter').count(), 4, 'cartes des lettres');
  await p.click('[data-a-quiz]');
  for (let i = 0; i < 8; i++) {
    const before = await p.locator('.al-choice').count(); ok(before >= 2, 'choix');
    await p.locator('.al-choice').first().click();
    if (!(await p.locator('.al-choice.right').first().isVisible())) throw new Error('pas de correction');
    await p.click('[data-a-next]');
  }
  await p.waitForSelector('.al-result');
  const s = await state(p);
  ok(s.alpha && typeof s.alpha.best.g1 === 'number', 'score enregistré');
  eq(p.errors, [], 'erreurs');
  await p.context().close();
});

test('quiz_toutes_bonnes', async () => {
  const p = await open();
  await goAlpha(p);
  for (const id of ['g1', 'lk', 'v1', 'v2', 's1', 'p1', 'sl']) {
    await p.click(`[data-a-lesson="${id}"]`);
    await p.click('[data-a-quiz]');
    for (let i = 0; i < 8; i++) {
      await p.evaluate(async () => { const a = (await import('./js/alphabet.js'))._answer(); [...document.querySelectorAll('.al-choice')].find(b => b.dataset.aAns === a).click(); });
      await p.click('[data-a-next]');
    }
    await p.waitForSelector('.al-result');
    await p.click('[data-a-back="lesson"]'); await p.click('[data-a-back="path"]');
  }
  const s = await state(p);
  eq(Object.keys(s.alpha.done).sort(), ['g1', 'lk', 'p1', 's1', 'sl', 'v1', 'v2'].sort(), 'leçons validées');
  eq(p.errors, [], 'erreurs');
  await p.context().close();
});

test('questions_coherentes', async () => {
  const p = await open();
  await goAlpha(p);
  const bad = await p.evaluate(async () => {
    const A = await import('./js/alphabet.js'); const d = await A.loadAlphabet();
    const out = [];
    for (let r = 0; r < 30; r++) for (const ls of d.lessons) {
      if (ls.kind === 'read') continue;
      // Chaque question a une seule bonne réponse parmi des choix distincts
      const qs = A._makeQuestions(ls);
      for (const q of qs) { const vs = q.choices.map(c => c.v); if (vs.filter(v => v === q.a).length !== 1 || new Set(vs).size !== vs.length) out.push(ls.id + ' ' + JSON.stringify(q)); }
    }
    return out.slice(0, 3);
  });
  eq(bad, [], 'questions');
  await p.context().close();
});

test('lire_mes_sourates', async () => {
  const p = await open({ storage: { quran: { mem: { 112: { status: 'known' } } } } });
  await goAlpha(p);
  await p.click('[data-a-lesson="r1"]');
  ok((await p.textContent('.al-read')).length > 3, 'verset affiché');
  ok((await p.textContent('.al-read + .d-meta')).includes('112:'), 'verset de la sourate connue');
  for (let i = 0; i < 5; i++) await p.click('[data-a-read="ok"]');
  const s = await state(p);
  ok(s.alpha.done.r1 === true, 'leçon validée après 5 versets');
  eq(p.errors, [], 'erreurs');
  await p.context().close();
});

test('retour_android', async () => {
  const p = await open();
  await goAlpha(p);
  await p.click('[data-a-lesson="v1"]');
  await p.click('[data-a-quiz]');
  await p.evaluate(async () => (await import('./js/alphabet.js')).back());
  ok(await p.locator('[data-a-quiz]').isVisible(), 'retour à la leçon');
  await p.evaluate(async () => (await import('./js/alphabet.js')).back());
  ok(await p.locator('[data-a-tab]').first().isVisible(), 'retour au parcours');
  await p.context().close();
});

run();
