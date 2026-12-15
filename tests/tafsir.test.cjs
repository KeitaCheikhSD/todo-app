// Tests du tafsir (Résumé de l'Exégèse, QuranEnc) : réponses du serveur simulées
const { test, open, state, eq, ok, run } = require('./helpers.cjs');

const SEED = { quran: { setup: true, read: { page: 604 }, mem: { 112: { status: 'learning', learned: 0 } }, prefs: { loop: 3, showFr: true, showTr: false, size: 26 } } };
// Faux QuranEnc : « Explication s:a » pour chaque verset ; compte les appels
async function fakeQenc(p, { offline = false } = {}) {
  p.calls = [];
  await p.route('**://quranenc.com/**', r => {
    const url = r.request().url(); p.calls.push(url);
    if (offline) return r.abort();
    const m = url.match(/translation\/sura\/(\w+)\/(\d+)/);
    if (!m) return r.fulfill({ json: { translations: [] } });
    const n = +m[2];
    r.fulfill({ json: { result: Array.from({ length: 300 }, (_, i) => ({ sura: String(n), aya: String(i + 1), translation: `${m[1] === 'french_mokhtasar' ? 'Explication' : 'Traduction'} ${n}:${i + 1}`, footnotes: null })) } });
  });
}
async function goCoran(p) { await p.evaluate(() => document.querySelector('[data-go="coran"]').click()); await p.waitForSelector('.qv'); }

test('fiche_tafsir_et_navigation', async () => {
  const p = await open({ storage: SEED });
  await fakeQenc(p); await goCoran(p);
  await p.click('[data-q-tf="112:1"]');
  await p.waitForSelector('#tfSheet.open .tf-t');
  eq(await p.textContent('#tfSheet .tf-t'), 'Explication 112:1');
  ok((await p.textContent('#tfSheet')).includes('QuranEnc'), 'source citée');
  await p.click('#tfSheet [data-tf-nav="1"]');
  await p.waitForFunction(() => document.querySelector('#tfSheet .tf-t')?.textContent === 'Explication 112:2');
  // fin de sourate → sourate suivante
  for (let i = 0; i < 3; i++) await p.click('#tfSheet [data-tf-nav="1"]');
  await p.waitForFunction(() => document.querySelector('#tfSheet .tf-t')?.textContent === 'Explication 113:1');
  eq(p.calls.filter(u => u.includes('french_mokhtasar/112')).length, 1, 'sourate téléchargée une seule fois');
  eq(p.errors, [], 'erreurs');
  await p.context().close();
});

test('hors_connexion_apres_telechargement', async () => {
  const p = await open({ storage: SEED });
  await fakeQenc(p); await goCoran(p);
  await p.click('[data-q-tf="112:3"]'); await p.waitForSelector('#tfSheet .tf-t');
  await p.unroute('**://quranenc.com/**'); await fakeQenc(p, { offline: true });
  await p.reload(); await goCoran(p);
  await p.click('[data-q-tf="112:3"]'); await p.waitForSelector('#tfSheet .tf-t');
  eq(await p.textContent('#tfSheet .tf-t'), 'Explication 112:3');
  await p.click('#backdrop');
  await p.click('[data-q-tf="114:1"]');
  await p.waitForFunction(() => document.querySelector('#tfSheet')?.textContent.includes('hors connexion'));
  await p.context().close();
});

test('mode_tafsir_sous_les_versets', async () => {
  const p = await open({ storage: SEED });
  await fakeQenc(p); await goCoran(p);
  eq(await p.locator('main .tf-box').count(), 0, 'rien par défaut');
  await p.click('[data-q-tfmode]');
  await p.waitForSelector('main .tf-box');
  eq(await p.locator('main .tf-box').count(), await p.locator('main .qv').count(), 'un bloc par verset');
  eq((await state(p)).quran.prefs.showTf, true, 'choix mémorisé');
  eq(p.errors, [], 'erreurs');
  await p.context().close();
});

test('session_comprendre', async () => {
  const p = await open({ storage: SEED });
  await fakeQenc(p);
  await goCoran(p);
  await p.click('[data-q-tab="mem"]');
  await p.click('[data-q-learn="112"]');
  await p.waitForSelector('[data-qs-tf]');
  await p.click('[data-qs-tf]');
  await p.waitForSelector('.tf-box');
  ok((await p.textContent('.tf-box')).includes('Explication 112:1'), 'explication du verset');
  await p.click('[data-qs-next]');
  await p.waitForFunction(() => document.querySelector('.tf-box')?.textContent.includes('112:2'));
  await p.context().close();
});

test('doua_du_coran', async () => {
  const p = await open({ storage: SEED });
  await fakeQenc(p);
  await p.evaluate(() => document.querySelector('[data-go="douas"]').click());
  await p.waitForSelector('[data-d-tab]');
  const id = await p.evaluate(async () => { const D = await import('./js/ddata.js'); await D.loadDuas(); return D.data().duas.find(d => d.quran).id; });
  await p.evaluate(async (id) => (await import('./js/douas.js')).openDua(id), id);
  await p.waitForSelector('#duaSheet.open [data-d-tf]');
  await p.click('#duaSheet [data-d-tf] summary');
  await p.waitForSelector('#duaSheet .d-tf .tf-box');
  ok((await p.textContent('#duaSheet .d-tf')).includes('Explication'), 'tafsir affiché');
  eq(p.errors, [], 'erreurs');
  await p.context().close();
});

test('base_existante_gardee', async () => {
  const p = await open();
  // Ancienne base (v1) avec une sourate traduite
  await p.evaluate(() => new Promise(res => { const r = indexedDB.open('coran', 1); r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('fr'); d.createObjectStore('audio'); d.createObjectStore('info'); }; r.onsuccess = () => { const tx = r.result.transaction('fr', 'readwrite'); tx.objectStore('fr').put([{ a: 1, t: 'gardée', f: '' }], 1); tx.oncomplete = () => { r.result.close(); res(); }; }; }));
  await fakeQenc(p);
  await p.reload(); await p.waitForTimeout(300);
  const r = await p.evaluate(async () => { const Q = await import('./js/qdata.js'); return { fr: (await Q.frSurah(1))?.[0]?.t, tf: (await Q.tafsirOf(1, 2))?.t }; });
  eq(r, { fr: 'gardée', tf: 'Explication 1:2' });
  await p.context().close();
});

run();
