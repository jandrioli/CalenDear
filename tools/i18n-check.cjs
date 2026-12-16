// Checks the translations in the running app: opens the built app once per language, goes through all views,
// tabs and typical dialogs, and reports texts that _t()/_tc() did not find in that language's catalog.
// In English it also reports visible text that looks German, a hint at places where a text is not marked with _t().
// Usage:  node tools/i18n-check.cjs [lang …]   (after prototyp/build.sh; default: English and every catalog)
const path = require('path');
const fs = require('fs');
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('/opt/node22/lib/node_modules/playwright'); }

const URL = 'file://' + path.resolve(__dirname, '../prototyp/dist/index.html');
const GERMAN = /[äöüßÄÖÜ]|\b(und|oder|nicht|der|die|das|mit|für|ein|eine|Seite|Fotos?|Monat|Kalendarium|Rahmen|hinzufügen|Druck)\b/;
const CATALOGS = fs.readdirSync(path.resolve(__dirname, '../prototyp/locales')).filter(f => f.endsWith('.po')).map(f => f.slice(0, -3).replace('_', '-'));
const LANGS = process.argv.slice(2).length ? process.argv.slice(2) : ['en', ...CATALOGS];

async function checkLang(browser, lang) {
  const ctx = await browser.newContext({ locale: lang, viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript((l) => { try { localStorage.setItem('cd-lang', l); } catch (e) { /* ignore */ } }, lang);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL);
  await page.waitForSelector('#editor', { timeout: 60000 });
  const suspicious = new Set();
  const collect = async (where) => {
    const texts = await page.evaluate(() => {
      const out = [];
      const walk = (n) => {
        if (n.nodeType === 3) { const t = n.textContent.trim(); if (t && n.parentElement && n.parentElement.offsetParent !== null && !n.parentElement.closest('svg')) out.push(t); }
        else if (n.nodeType === 1 && !['SCRIPT', 'STYLE'].includes(n.tagName)) { for (const c of n.childNodes) walk(c); for (const a of ['title', 'aria-label', 'placeholder']) if (n.getAttribute && n.getAttribute(a)) out.push(n.getAttribute(a)); }
      };
      walk(document.body);
      return out;
    });
    for (const t of texts) if (GERMAN.test(t)) suspicious.add(`[${where}] ${t.slice(0, 120)}`);
  };
  const steps = [
    ['design', async () => page.evaluate(() => setView('design'))],
    ...['layout', 'photos', 'cal'].map(tab => [`design/${tab}`, async () => page.evaluate((t) => { ui.tab = t; renderAll(); }, tab)]),
    ['design/frame', async () => page.evaluate(() => { ui.page = 'm2'; ui.sel = 0; renderAll(); })],
    ['design/cover', async () => page.evaluate(() => { ui.page = 'cover'; ui.sel = null; ui.tab = 'layout'; renderAll(); })],
    ['design/index', async () => page.evaluate(() => { ui.page = 'index'; renderAll(); })],
    ['project', async () => page.evaluate(() => setView('project'))],
    ['project/duplex', async () => page.evaluate(() => { S.doc.duplex = true; renderAll(); })],
    ['photos', async () => page.evaluate(() => setView('photos'))],
    ['photos/selection', async () => page.evaluate(() => { const id = Object.keys(S.photos)[0]; ui.photoSel = new Set([id]); ui.photoFocus = id; renderAll(); })],
    ['print', async () => page.evaluate(() => setView('print'))],
    ['print/sheets', async () => page.evaluate(() => { ui.ltMode = 'sheets'; renderAll(); })],
    ['wall', async () => page.evaluate(() => openWall())],
  ];
  for (const [name, fn] of steps) {
    try { await fn(); await page.waitForTimeout(400); await collect(name); } catch (e) { errors.push(`${name}: ${e.message}`); }
  }
  const missing = await page.evaluate(() => [...I18N_MISSING]);
  await ctx.close();
  console.log(`[${lang}] missing translations (${missing.length})`);
  for (const m of missing) console.log('  ' + JSON.stringify(m.replace('\u0004', ' | ')));
  if (lang === 'en') {
    console.log(`[${lang}] visible text that looks German (${suspicious.size})`);
    for (const t of suspicious) console.log('  ' + t);
  }
  if (errors.length) console.log(`[${lang}] errors:`, errors);
  return missing.length + errors.length + (lang === 'en' ? suspicious.size : 0);
}

(async () => {
  const browser = await pw.chromium.launch();
  let problems = 0;
  for (const lang of LANGS) problems += await checkLang(browser, lang);
  await browser.close();
  process.exitCode = problems ? 1 : 0;
})();
