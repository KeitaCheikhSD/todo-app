// Petit outil de test : un navigateur Chromium à taille de téléphone sur le serveur local (tests/run.sh)
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

let browser;
// Ouvre l'appli avec un état de départ (localStorage) et, au besoin, une date simulée
async function open({ storage, now, block = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 820 } });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
  for (const host of block) await page.route(`**://${host}/**`, r => r.abort());
  if (now) await page.addInitScript(fixDate, new Date(now).getTime());
  if (storage) await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('todo-app-v1', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(storage));
  await page.goto(BASE);
  await page.waitForFunction(() => document.getElementById('main')?.children.length > 0);
  return page;
}
function fixDate(t0) {
  const Real = Date, start = Real.now();
  class FakeDate extends Real {
    constructor(...a) { if (a.length) super(...a); else super(t0 + (Real.now() - start)); }
    static now() { return t0 + (Real.now() - start); }
  }
  window.Date = FakeDate;
}
// Évalue du code dans la page avec les modules de l'appli
const mods = (page, fn, arg) => page.evaluate(fn, arg);
const state = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('todo-app-v1')));

function eq(a, b, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg} attendu ${B}, obtenu ${A}`);
}
function ok(v, msg = 'condition fausse') { if (!v) throw new Error(msg); }

async function run() {
  browser = await chromium.launch();
  const only = process.env.ONLY;
  let fails = 0;
  for (const t of tests) {
    if (only && !t.name.includes(only)) continue;
    try { await t.fn(); console.log('PASS', t.name); }
    catch (e) { fails++; console.log('FAIL', t.name, '\n   ', String(e.message || e).split('\n').slice(0, 4).join('\n    ')); }
  }
  await browser.close();
  console.log(`${fails} échec(s)`);
  process.exit(fails ? 1 : 0);
}
module.exports = { test, open, mods, state, eq, ok, run };
