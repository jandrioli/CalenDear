// End-to-end test: app + local service in a real browser.
// Starts the service with a fresh data folder, puts test photos into the month folders and runs through the
// main flows: create a project, sync, design, change a photo's month (the file moves, also on undo), copy,
// set aside, a second window in "view only" mode, upload with a duplicate, backlight and noise (check list,
// correction, preview from the service), losing the lock with the state saved, PDF in Export/.
// Usage:  node tools/e2e-service.cjs   (needs Playwright with Chromium, Python 3.11+ with Pillow and FastAPI)
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert/strict');
const { spawn, execFileSync } = require('child_process');
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('/opt/node22/lib/node_modules/playwright'); }

const ROOT = path.resolve(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-e2e-'));
const PORT = 8400 + Math.floor(Math.random() * 60);
const BASE = `http://localhost:${PORT}/`;
const K = path.join(TMP, 'Calendar 2027');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const step = (t) => console.log('•', t);

function makePhotos(dir) {
  execFileSync('python3', ['-c', `
import os, random, sys
from PIL import Image, ImageDraw
sys.path.insert(0, sys.argv[2])
from iccgen import rgb_profile
out = sys.argv[1]; os.makedirs(out, exist_ok=True); random.seed(4)
for m in range(12):
    for i in range(3):
        w, h = (2400, 1600) if i != 1 else (1600, 2400)
        im = Image.new("RGB", (w, h), (random.randint(40, 200), random.randint(40, 200), random.randint(40, 200)))
        d = ImageDraw.Draw(im)
        for _ in range(20):
            x, y, r = random.randint(0, w), random.randint(h // 2, h), random.randint(20, 140)
            d.ellipse([x - r, y - r, x + r, y + r], fill=(random.randint(0, 255), random.randint(0, 255), random.randint(0, 255)))
        ex = Image.Exif(); date = f"2026:{m + 1:02d}:{10 + i:02d} 12:00:00"; ex[0x0132] = date; ex.get_ifd(0x8769)[0x9003] = date
        icc = {"icc_profile": rgb_profile("Display P3")} if (m, i) == (2, 0) else {}   # an iPhone photo with a wide color gamut
        if (m, i) == (3, 0):                           # Gegenlicht: dunkles Motiv vor hellem Himmel
            im = Image.new("RGB", (w, h), (236, 240, 248)); d = ImageDraw.Draw(im)
            d.ellipse([w * .3, h * .25, w * .7, h * 1.1], fill=(42, 36, 32))
            for _ in range(60):
                x, y, r = random.randint(int(w * .35), int(w * .65)), random.randint(int(h * .35), h), random.randint(10, 50)
                c = random.randint(25, 70); d.ellipse([x - r, y - r, x + r, y + r], fill=(c + 10, c, c - 5))
        if (m, i) == (5, 0):                           # dark phone photo with strong noise
            import numpy as np
            rng = np.random.default_rng(5)
            a = np.asarray(im, np.float32) * .45 + rng.normal(0, 14, (h, w, 3))
            a += np.asarray(Image.fromarray(rng.normal(128, 30, (h // 4, w // 4, 3)).clip(0, 255).astype("uint8")).resize((w, h)), np.float32) - 128
            im = Image.fromarray(a.clip(0, 255).astype("uint8"))
        im.save(os.path.join(out, f"m{m + 1:02d}_{i + 1}.jpg"), "JPEG", quality=85, exif=ex.tobytes(), **icc)
`, dir, path.join(__dirname, '..', 'backend', 'tests')]);
}
// Custom font for the test: OpenType with CFF outlines, which the service has to convert to TrueType
function makeFont(file) {
  execFileSync('python3', ['-c', `
import sys
sys.path[:0] = [sys.argv[2], sys.argv[3]]
from test_fonts import built
open(sys.argv[1], "wb").write(built("otf", family="E2E Serif"))
`, file, path.join(__dirname, '..', 'backend', 'tests'), path.join(__dirname, '..', 'backend')]);
}
const pid = () => JSON.parse(fs.readFileSync(path.join(TMP, 'data/projects.json')))[0].id;
const manifest = async () => (await fetch(BASE + `api/projects/${pid()}/manifest`)).json();
async function waitFor(fn, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('Timeout'); await sleep(200); }
}
async function page(browser) {
  // Runs in English: the checks expect English folder names (Photos/03 March) and button labels
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cd-lang', 'en'); } catch (e) { /* ignore */ } });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', e => p.errors.push(e.message));
  return p;
}
const ready = (p) => p.waitForFunction(() => typeof SVC !== 'undefined' && SVC.pid && document.body.dataset.view, null, { timeout: 20000 });
const confirmDialog = (p, text) => p.evaluate((t) => { const b = [...document.querySelectorAll('.busy .btn')].find(x => !t || x.textContent.includes(t)); if (b) b.click(); return !!b; }, text);

(async () => {
  makePhotos(path.join(TMP, 'photos'));
  const server = spawn('python3', ['-m', 'calendear', '--data-dir', path.join(TMP, 'data'), '--cache-dir', path.join(TMP, 'cache'), 'serve', '--no-browser', '--port', String(PORT)],
    { cwd: path.join(ROOT, 'backend'), env: { ...process.env, PYTHONPATH: path.join(ROOT, 'backend') }, stdio: 'inherit' });
  const browser = await pw.chromium.launch();
  try {
    await waitFor(async () => { try { return (await fetch(BASE + 'api/health')).ok; } catch (e) { return false; } });

    step('Create a project');
    const A = await page(browser);
    await A.goto(BASE);
    await A.waitForSelector('#pk-path');
    await A.fill('#pk-path', K);
    await A.click('.picker-form .btn.primary');
    await ready(A);
    assert.ok(fs.existsSync(path.join(K, 'Photos', '03 March')));

    step('Put photos into the month folders and sync');
    const dirs = fs.readdirSync(path.join(K, 'Photos')).sort();
    for (const f of fs.readdirSync(path.join(TMP, 'photos'))) {
      const m = +f.slice(1, 3), dest = f === 'm12_3.jpg' ? 'No month' : dirs[m - 1];
      fs.copyFileSync(path.join(TMP, 'photos', f), path.join(K, 'Photos', dest, f));
    }
    await A.click('[data-act="svcscan"]');
    await A.waitForFunction(() => Object.keys(S.photos).length === 36, null, { timeout: 30000 });
    await A.click('[data-act="svcsuggest"]');
    await waitFor(() => fs.existsSync(path.join(K, 'Photos', '12 December', 'm12_3.jpg')));

    step('Design automatically and save');
    await A.evaluate(async () => { setView('design'); await autoDesign(); });
    await waitFor(async () => { const M = await manifest(); return M.editor.pages && M.editor.pages.m3 && M.editor.pages.m3.slots[0].photo; });

    step('Drag a frame and crop: photos stay visible, the menu appears at once');
    await A.evaluate(() => { ui.page = 'm2'; renderAll(); selectSlot(0); });
    const hd = await A.evaluate(() => { const r = document.querySelector('#editor [data-handle]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await A.mouse.move(hd.x, hd.y); await A.mouse.down(); await A.mouse.move(hd.x + 20, hd.y + 20, { steps: 5 });
    assert.ok(await A.evaluate(() => document.querySelectorAll('#editor g[data-slot] image').length >= 2), 'photos disappear while dragging');
    await A.mouse.up();
    await A.evaluate(() => undo());
    await A.evaluate(() => setCrop(0));
    assert.ok(await A.evaluate(() => ui.crop === 0 && !!document.querySelector('#frameBar [data-act="crop"][aria-pressed="true"]')), 'crop menu missing');
    await A.evaluate(() => setCrop(null));
    assert.deepStrictEqual(A.errors, []);

    step('Custom layout: split a frame, save, apply on another page, stored in the project');
    await A.evaluate(() => { ui.page = 'm4'; ui.tab = 'layout'; renderAll(); ACTIONS.layout({ dataset: { v: 'full' } }); selectSlot(0); ACTIONS.split({ dataset: { v: 'v' } }); });
    const saving = A.evaluate(() => ACTIONS.savelayout());
    await A.waitForSelector('#asktext'); await A.fill('#asktext', 'E2E'); await A.keyboard.press('Enter'); await saving;
    await A.evaluate(() => { ui.page = 'm6'; renderAll(); ACTIONS.layout({ dataset: { v: S.doc.layouts[0].id } }); });
    await waitFor(async () => { const M = await manifest(), L = (M.editor.doc.layouts || [])[0]; return L && L.name === 'E2E' && L.slots.length === 2 && M.editor.pages.m6.layout === L.id; });
    assert.deepStrictEqual(A.errors, []);

    step('Free zoom with a note in the check list, frame sizes as numbers with the neighbor following');
    const free = await A.evaluate(() => {
      ui.page = 'm2'; renderAll(); setCrop(0);
      const p = curPage(), sl = p.slots[0], r = rectOf(p, 0);
      const filled = sl.lock === true;                                   // default: always fill the frame
      sl.lock = false;                                                   // unchecked: free zoom
      zoomAt(r, S.photos[sl.photo], sl, .5, { x: r.x + r.w / 2, y: r.y + r.h / 2 });
      const warned = checks().some(c => c[2] === 'm2' && /does not fill/.test(c[1]));
      sl.lock = true; sl.zoom = 1; const ok = !checks().some(c => c[2] === 'm2' && /does not fill/.test(c[1]));
      setCrop(null); ACTIONS.layout({ dataset: { v: 'cols2' } });
      setFrameGeometry(p, 0, 'w', 120); const [a, b] = slotRects(p);
      return { filled, zoom: sl.zoom, warned, ok, w: Math.round((a.x + a.w) * 10) / 10, gap: Math.round((b.x - a.x - a.w) * 10) / 10 };
    });
    assert.deepStrictEqual(free, { filled: true, zoom: 1, warned: true, ok: true, w: 120, gap: 3 });
    await A.evaluate(() => undo());
    assert.deepStrictEqual(A.errors, []);

    step('New frame: double-clicking an empty spot fills the gap up to the neighbors');
    const added = await A.evaluate(() => {
      ui.page = 'm8'; renderAll(); ACTIONS.layout({ dataset: { v: 'band' } });
      const p = curPage(), top = rectOf(p, 0); addFrameAt({ x: 20, y: S.doc.h - 10 });
      const f = slotRects(p).find(r => r.extra);
      return f && Math.round((f.y - (top.y + top.h)) * 10) / 10 === (p.gap ?? S.doc.gap) && f.y + f.h > S.doc.h && f.w > S.doc.w;
    });
    assert.ok(added, 'no matching new frame');
    await A.evaluate(() => { undo(); undo(); });
    assert.deepStrictEqual(A.errors, []);

    step('Move a month: pages and photos from November to July, July to October shift along, folders follow');
    const novPhoto = await A.evaluate(() => { ui.page = 'm10'; renderAll(); const ph = Object.values(S.photos).find(x => x.month === 10); moveMonth(10, 6); return { id: ph.id, month: S.photos[ph.id].month, page: ui.page }; });
    assert.deepStrictEqual([novPhoto.month, novPhoto.page], [6, 'm6']);
    await waitFor(async () => (await manifest()).assets.find(a => a.id === novPhoto.id).path.startsWith('Photos/07 July/'));
    await A.evaluate(() => undo());
    await waitFor(async () => (await manifest()).assets.find(a => a.id === novPhoto.id).path.startsWith('Photos/11 November/'));
    assert.deepStrictEqual(A.errors, []);

    step('Roll the dice with photos from another month; large view with favorite');
    const dice = await A.evaluate(async () => {
      ui.page = 'm11'; setView('design'); ACTIONS.clearpage();          // free up the December photos
      ui.page = 'm1'; renderAll(); const p = curPage();
      p.diceFrom = '11'; await dicePage();
      const ids = visibleSlots(p).map(s => s.photo).filter(Boolean);
      const moved = ids.filter(id => S.photos[id].diceFrom === 11).length, inFeb = ids.every(id => S.photos[id].month === 1);
      openLightbox(ids[0]); lbAct('fav'); const fav = S.photos[ids[0]].fav; closeLightbox();
      undo(); undo(); undo();
      return { n: ids.length > 0, moved: moved > 0, inFeb, fav, back: ids.every(id => S.photos[id].month !== 1 || !S.photos[id].diceFrom) };
    });
    assert.deepStrictEqual(dice, { n: true, moved: true, inFeb: true, fav: true, back: true });
    assert.deepStrictEqual(A.errors, []);

    step('Change the month: the file moves, undo brings it back');
    const id = await A.evaluate(() => Object.values(S.photos).find(x => x.month === 0).id);
    const moving = A.evaluate((i) => moveToMonth([i], 5), id);
    await sleep(300); await confirmDialog(A, 'Move'); await moving;
    await waitFor(async () => (await manifest()).assets.find(a => a.id === id).path.startsWith('Photos/06 June/'));
    await A.evaluate(() => undo());
    await waitFor(async () => (await manifest()).assets.find(a => a.id === id).path.startsWith('Photos/01 January/'));

    step('Copy for another month');
    const used = await A.evaluate(() => { const u = usage(); return Object.keys(u).find(i => u[i].includes('m2')); });
    const placing = A.evaluate((i) => { ui.page = 'm7'; renderAll(); return placePhoto(0, i); }, used);
    await sleep(300); await confirmDialog(A, 'copy'); await placing;
    const copy = await waitFor(async () => (await manifest()).assets.find(a => a.copyOf === used));
    assert.ok(copy.path.startsWith('Photos/08 August/'));
    assert.equal(await A.evaluate(() => S.pages.m7.slots[0].photo), copy.id);

    step('Set aside and restore');
    const victims = await A.evaluate(() => Object.values(S.photos).filter(p => p.month === 10).map(p => p.id));
    await A.evaluate((ids) => { setView('photos'); ui.photoSel = new Set(ids); renderPhotos(); }, victims);
    await A.click('[data-act="delphotos"]'); await sleep(200); await confirmDialog(A, 'Remove');
    await waitFor(async () => (await manifest()).assets.filter(a => victims.includes(a.id)).every(a => a.excluded));
    assert.equal(fs.readdirSync(path.join(K, 'Photos', '11 November')).length, 3);
    await A.click('[data-act="svcrestore"]');
    await waitFor(async () => (await manifest()).assets.filter(a => victims.includes(a.id)).every(a => !a.excluded));

    step('A second window only views (changes locked, updates live) and takes over when the first one closes');
    const B = await page(browser);
    await B.goto(BASE); await ready(B);
    assert.equal(await B.evaluate(() => SVC.readOnly), true);
    assert.ok(await B.isVisible('#svcBanner'));
    const gap0 = await B.evaluate(() => S.doc.gap);
    await B.evaluate(() => { SVC.lastInput = Date.now(); S.doc.gap = 9; commit(); });             // the change is reverted
    assert.equal(await B.evaluate(() => S.doc.gap), gap0);
    assert.match(await B.textContent('#toast'), /View only/);
    await A.evaluate(() => { S.doc.gap = 2; commit(); });
    await waitFor(async () => (await manifest()).editor.doc.gap === 2);
    await B.waitForFunction(() => S.doc.gap === 2, null, { timeout: 20000 });                     // live mitansehen
    await A.evaluate(() => api(PP('/lock'), { method: 'DELETE' }));
    await A.context().close();
    await B.click('[data-act="svcretry"]');
    await B.waitForFunction(() => !SVC.readOnly);
    assert.equal(await B.evaluate(() => S.doc.gap), 2);

    step('An upload lands in the month folder, a duplicate does not');
    await B.setInputFiles('#fileIn', [path.join(TMP, 'photos', 'm05_2.jpg')]);
    await B.waitForFunction(() => /already there/.test(document.querySelector('#toast').textContent));
    assert.deepEqual(fs.readdirSync(path.join(K, 'Photos', '05 May')).sort(), ['m05_1.jpg', 'm05_2.jpg', 'm05_3.jpg']);

    step('Backlight and noise: the check list reports both, the correction works, the preview comes processed from the service');
    const backId = await B.evaluate(() => Object.values(S.photos).find(p => p.name === 'm04_1.jpg').id);
    const noisyId = await B.evaluate(() => Object.values(S.photos).find(p => p.name === 'm06_1.jpg').id);
    await B.evaluate(([a, b]) => { for (const [k, id] of [['m4', a], ['m6', b]]) { const sl = S.pages[k].slots[0]; if (sl.photo !== id) { sl.photo = id; } } commit(); setView('print'); }, [backId, noisyId]);
    await B.waitForFunction(() => /backlit/.test(document.querySelector('.checks').textContent) && /noisy/.test(document.querySelector('.checks').textContent), null, { timeout: 90000 });
    await B.click('[data-act="fixbacklight"]');
    await B.waitForFunction((id) => (S.doc.adjust[id] || {}).fusion > 0, backId);
    await B.click('[data-act="fixnoise"]');
    await B.waitForFunction((id) => (S.doc.adjust[id] || {}).denoise > 0, noisyId);
    await waitFor(async () => { const M = await manifest(); return ((M.editor.doc.adjust || {})[backId] || {}).fusion > 0; });
    await B.evaluate(() => { ui.page = 'm4'; setView('design'); });
    // The service renders the processed image; until it arrives the previous one stays (stableUrl)
    const href = await (await B.waitForFunction(() => [...document.querySelectorAll('#canvasWrap image')].map(i => i.getAttribute('href')).find(h => h && h.includes('fx=')), null, { timeout: 30000 })).jsonValue();
    assert.ok(href && /fx=f0\.\d\d/.test(href), 'preview without backlight correction: ' + href);
    const lifted = await fetch(BASE + href.replace(/^\/?/, '')); assert.equal(lifted.status, 200);
    assert.ok(!/backlit/.test(await B.evaluate(() => checks().map(c => c[1]).join(' '))));

    step('Print loupe: shows the spot under the pointer at print resolution, sharp from the service');
    await B.evaluate(() => { ui.sel = 0; renderAll(); });
    await B.click('[data-act="loupe"]');
    const fr = await B.evaluate(() => { const r = document.querySelector('#editor g[data-slot="0"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await B.mouse.move(fr.x - 20, fr.y - 20); await B.mouse.move(fr.x, fr.y, { steps: 4 });
    await B.waitForFunction(() => { const i = document.querySelector('.loupe img.on'); return i && i.naturalWidth > 0 && /loupe\?.*fx=f0\.\d\d/.test(i.src); }, null, { timeout: 60000 });
    assert.match(await B.textContent('.loupe-info'), /\d+ dpi/);
    await B.keyboard.press('Escape');
    assert.equal(await B.evaluate(() => document.querySelector('.loupe').hidden), true);

    step('Custom heading font: uploaded, converted, in the project folder, embedded in the PDF');
    makeFont(path.join(TMP, 'E2E-Serif.otf'));
    await B.evaluate(() => setView('project'));
    await B.click('[data-act="fontpick"][data-v="head"]');
    await B.click('[data-fp="tab"][data-v="upload"]');
    await B.setInputFiles('#fontfile', path.join(TMP, 'E2E-Serif.otf'));
    await B.waitForFunction(() => FONTPICK.error || (FONTPICK.pick && FONTPICK.pick.font && !FONTPICK.busy), null, { timeout: 20000 });
    assert.equal(await B.evaluate(() => FONTPICK.error), null);
    await B.click('[data-fp="apply"]');
    await B.waitForFunction(() => S.doc.fonts.head && FONTSTATE.loaded.head && !FONTSTATE.loading);
    assert.equal(await B.evaluate(() => [S.doc.fonts.head.family, FONTS.hbold.ps, FONTS.regular.ps].join(' ')), 'E2E Serif E2ESerif-Regular Jost-Regular');
    assert.ok(fs.readdirSync(path.join(K, '.calendear', 'fonts')).includes('upload-e2e-serif-regular.ttf'));
    await waitFor(async () => ((await manifest()).editor.doc.fonts || {}).head);

    step('The PDF draft lands in Export/');
    await B.evaluate(async () => { S.doc.dpi = 100; await exportPDF(); });
    await waitFor(() => fs.existsSync(path.join(K, 'Export', 'Family-Calendar-2027-Draft.pdf')));

    step('Print PDF: color profile, PDF/X-1a, preflight, Display P3 photo from the original');
    await B.evaluate(() => setView('print'));
    await B.waitForSelector('#prn');
    await B.evaluate(async () => { await exportPDF('print'); });
    await B.waitForSelector('.report', { timeout: 120000 });
    assert.ok(await B.$('.report.ok'), 'check report failed: ' + (await B.textContent('.report')));
    const printPdf = fs.readFileSync(path.join(K, 'Export', 'Family-Calendar-2027-Print.pdf'));
    assert.equal(printPdf.subarray(0, 8).toString(), '%PDF-1.3');
    assert.ok(printPdf.includes('GTS_PDFX') && printPdf.includes('PDF/X-1a:2001') && printPdf.includes('FOGRA39'));
    assert.ok(printPdf.includes('E2ESerif-Regular') && printPdf.includes('Jost-Regular'), 'fonts missing in the print PDF');
    assert.ok((await B.textContent('.report')).includes('Display P3'), 'P3 photo not converted from the original');
    assert.ok(!printPdf.includes('LJSource'));

    step('Lock lost: the state is saved and offered on the next open');
    const lockFile = path.join(K, '.calendear', 'lock.json');
    const L = JSON.parse(fs.readFileSync(lockFile)); L.session = 'other'; fs.writeFileSync(lockFile, JSON.stringify(L));
    await B.evaluate(() => { S.doc.gap = 4.5; commit(); });
    await B.waitForFunction(() => SVC.readOnly, null, { timeout: 10000 });
    await confirmDialog(B);
    fs.unlinkSync(lockFile);
    const errorsB = B.errors;
    await B.context().close();
    const C = await page(browser);
    await C.goto(BASE); await ready(C);
    await C.waitForSelector('.busy h2', { timeout: 5000 });
    await confirmDialog(C, 'Apply');
    await waitFor(async () => (await manifest()).editor.doc.gap === 4.5);

    assert.deepEqual([...A.errors, ...errorsB, ...C.errors], [], 'errors in the page');
    console.log('\nAll flows OK.');
  } finally {
    await browser.close();
    server.kill();
    fs.rmSync(TMP, { recursive: true, force: true });
  }
})().catch((e) => { console.error('\nFAILED:', e); process.exitCode = 1; });
