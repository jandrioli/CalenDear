/* ---------- Actions ---------- */
function setPath(path, val) {
  const parts = path.split('.');
  let o = parts[0] === 'doc' ? S.doc : parts[0] === 'page' ? curPage() : null;
  for (let i = 1; i < parts.length - 1; i++) { o[parts[i]] ||= {}; o = o[parts[i]]; }
  o[parts[parts.length - 1]] = val;
}
// What has to be redrawn after a change
function refresh(scope = 'page') {
  if (ui.view === 'design') {
    if (scope === 'all') renderDesign(); else { renderEditor(); renderFrameBar(); updateThumb(); }
  } else if (ui.view === 'project') {
    const pv = $('.prev-svg'); if (pv) pv.innerHTML = svgPage(curPage(), { mode: 'proof', showBind: true });
  }
}
/* ---------- Gap and border also for freely placed frames ----------
   Layout frames follow the gap by themselves; frames with their own position (moved, split, set by number,
   grown) don't. After a change the app asks how far it should go:
   'same' – only gaps that had exactly the previous gap (the others are probably different on purpose),
   'all'  – all gaps between neighbouring frames (up to 15 mm), 'none' – layout frames only.
   For each gap the centre is kept and both edges are set so that exactly the new gap results. */
function gapFixes(pages, oldGap, newGap, mode) {
  const out = [], saved = S.doc.gap;
  for (const p of pages) {
    const own = p.gap; if (own != null && pages.length > 1) continue;      // pages with their own gap: that one applies
    S.doc.gap = oldGap; if (own != null) p.gap = oldGap;
    const rs = slotRects(p).filter(isTile);
    S.doc.gap = saved; if (own != null) p.gap = own;
    for (const A of rs) {
      const sl = slotOf(p, A.i); if (!sl || !sl.box) continue;              // layout frames compute themselves
      const box = { ...sl.box }; let n = 0;
      for (const B of rs) {
        if (B === A) continue;
        const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y), ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
        const fits = (g) => g > -.01 && (mode === 'all' ? g < 15 : Math.abs(g - oldGap) < .6);
        if (oy > 1) {
          const gr = B.x - (A.x + A.w), gl = A.x - (B.x + B.w);
          if (fits(gr)) { const mid = A.x + A.w + gr / 2; box.w = mid - newGap / 2 - box.x; n++; }
          if (fits(gl)) { const mid = A.x - gl / 2, right = box.x + box.w; box.x = mid + newGap / 2; box.w = right - box.x; n++; }
        }
        if (ox > 1) {
          const gd = B.y - (A.y + A.h), gu = A.y - (B.y + B.h);
          if (fits(gd)) { const mid = A.y + A.h + gd / 2; box.h = mid - newGap / 2 - box.y; n++; }
          if (fits(gu)) { const mid = A.y - gu / 2, bottom = box.y + box.h; box.y = mid + newGap / 2; box.h = bottom - box.y; n++; }
        }
      }
      if (n && box.w >= 8 && box.h >= 8) out.push({ p, key: A.i, box, n });
    }
  }
  return out;
}
// Inset border: own values (e.g. from "Duplicate") equal to the previous one ('same') or all ('all')
function borderFixes(pages, oldB, mode) {
  const out = [];
  for (const p of pages) for (const r of slotRects(p)) {
    const sl = slotOf(p, r.i); if (!sl || sl.border == null || isTile(r)) continue;
    if (mode === 'all' || Math.abs(sl.border - oldB) < .05) out.push({ sl });
  }
  return out;
}
/* Gaps between neighbouring frames that differ from the set gap (for the checklist). Layout frames
   keep it by themselves; freely placed ones can differ (moved, dragged open, by number). Only real neighbours
   (no frame in between) and gaps up to 5 mm above the setting: further apart is probably intended. */
function gapDeviations(p) {
  const g = p.gap ?? S.doc.gap, rs = slotRects(p).filter(isTile), out = [];
  for (const A of rs) for (const B of rs) {
    if (A === B || !(A.custom || B.custom)) continue;
    const y0 = Math.max(A.y, B.y), y1 = Math.min(A.y + A.h, B.y + B.h), x0 = Math.max(A.x, B.x), x1 = Math.min(A.x + A.w, B.x + B.w);
    const pairs = [];
    if (y1 - y0 > 5) pairs.push(['x', B.x - (A.x + A.w), { x: A.x + A.w, y: y0, w: B.x - (A.x + A.w), h: y1 - y0 }]);
    if (x1 - x0 > 5) pairs.push(['y', B.y - (A.y + A.h), { x: x0, y: A.y + A.h, w: x1 - x0, h: B.y - (A.y + A.h) }]);
    for (const [axis, d, between] of pairs) {
      if (d < -.01 || d > g + 5 || Math.abs(d - g) <= .2) continue;
      if (d > .01 && rs.some(C => C !== A && C !== B && intersect(C, between))) continue;
      out.push({ A, B, d, axis });
    }
  }
  return out;
}
// Set deviating gaps exactly to the setting: two free frames share the correction (centre stays),
// next to a layout frame only the free one moves
function evenGaps(p) {
  const g = p.gap ?? S.doc.gap; let n = 0;
  for (let round = 0; round < 30; round++) {
    const q = gapDeviations(p)[0]; if (!q) break;
    const { A, B, axis } = q, X = axis === 'x' ? 'x' : 'y', Wd = axis === 'x' ? 'w' : 'h';
    const a = { x: A.x, y: A.y, w: A.w, h: A.h }, b = { x: B.x, y: B.y, w: B.w, h: B.h }, end = b[X] + b[Wd];
    let aEnd = a[X] + a[Wd], bStart = b[X];
    if (A.custom && B.custom) { const mid = (aEnd + bStart) / 2; aEnd = mid - g / 2; bStart = mid + g / 2; }
    else if (A.custom) aEnd = bStart - g; else bStart = aEnd + g;
    a[Wd] = aEnd - a[X]; b[X] = bStart; b[Wd] = end - bStart;
    if (a.w < MIN_FRAME || a.h < MIN_FRAME || b.w < MIN_FRAME || b.h < MIN_FRAME) break;
    if (A.custom) setBox(p, A.i, a);
    if (B.custom) setBox(p, B.i, b);
    n++;
  }
  return n;
}
async function askSpreadScope(kind, oldV, newV, pages) {
  const count = (mode) => kind === 'gap' ? gapFixes(pages, oldV, newV, mode).length : borderFixes(pages, oldV, mode).length;
  const same = count('same'), all = count('all');
  if (!all) return 'none';
  const v = { old: fmt1(oldV), new: fmt1(newV) };
  const buttons = [{ label: kind === 'gap' ? _t('Also frames with the previous gap ({old} mm)', v) : _t('Also insets with the previous border ({old} mm)', v), value: 'same', primary: true }];
  if (all > same) buttons.push({ label: kind === 'gap' ? _t('All gaps between frames') : _t('All insets'), value: 'all' });
  buttons.push({ label: kind === 'gap' ? _t('Template frames only') : _t('Only insets without their own border'), value: 'none' });
  if (!same) buttons.shift();
  return ask({ title: kind === 'gap' ? _t('Gap {old} → {new} mm', v) : _t('Border {old} → {new} mm', v),
    text: kind === 'gap' ? _t('Freely placed frames (moved, split, set by numbers) do not follow the gap by themselves: {same} of {all} frames have the previous gap. How far should the change go?', { same, all })
      : _t('{same} of {all} insets have their own border with the previous value. How far should the change go?', { same, all }),
    buttons });
}
async function spreadChange(kind, oldV, newV, pages) {
  if (oldV == null || Math.abs(oldV - newV) < .01) return;
  const mode = await askSpreadScope(kind, oldV, newV, pages);
  if (mode !== 'none') {
    if (kind === 'gap') for (const f of gapFixes(pages, oldV, newV, mode)) setBox(f.p, f.key, f.box);
    else for (const f of borderFixes(pages, oldV, mode)) f.sl.border = newV;
  }
  commit(); renderAll();
}
function onBind(el, final) {
  const path = el.dataset.bind;
  let v = el.type === 'checkbox' ? el.checked : el.type === 'range' || el.type === 'number' || /dpi|quality/.test(path) ? parseFloat(el.value) : el.value;
  if (typeof v === 'number' && isNaN(v)) return;
  // Split build: load the catalog of the newly chosen calendar language, then apply the change
  if (path === 'doc.calLang' && !catalogReady(String(v))) { ensureCatalog(String(v)).then(() => { if (el.isConnected) onBind(el, final); }); return; }
  if (path === 'doc.w' || path === 'doc.h') { if (!final) return; v = clamp(v, 100, 600); scaleBoxes(path === 'doc.w' ? v / S.doc.w : 1, path === 'doc.h' ? v / S.doc.h : 1); }
  if (path === 'doc.year') { if (!final) return; v = clamp(Math.round(v), 2000, 2100); const cv = S.pages.cover; if (cv && cv.title && cv.title.sub === String(S.doc.year)) cv.title.sub = String(v); }
  // Gap and inset border: remember the start value, on release ask how far the change should reach
  if (path === 'doc.gap' || path === 'doc.ovBorder') {
    (onBind._from ||= {})[path] ??= S.doc[path.slice(4)];
    if (final) {
      const from = onBind._from[path]; delete onBind._from[path];
      setPath(path, v); showVal(el, fmt1(v) + ' mm');
      spreadChange(path === 'doc.gap' ? 'gap' : 'border', from, v, path === 'doc.gap' ? Object.values(S.pages).filter(p => p.gap == null) : Object.values(S.pages));
      return;
    }
  }
  setPath(path, v);
  if (path === 'doc.region') { try { localStorage.setItem('cd-region', v); } catch (e) { /* ignore */ } }
  const out = el.parentElement.querySelector('output');
  if (out) out.textContent = fmt1(v * (+el.dataset.scale || 1)) + (el.dataset.unit ?? ' mm');
  const structural = /doc\.(cover|index|format|bind\.cut|bind\.type|backRotate)/.test(path);
  if (structural) ensurePages();
  if (final) {
    commit();
    if (structural || ui.view === 'print' || ['doc.year', 'doc.region', 'doc.w', 'doc.h', 'doc.cal.school'].includes(path)) { renderAll(); return; }
  }
  if (path.startsWith('doc.')) {
    if (ui.view === 'design') { renderEditor(); renderFrameBar(); if (final) renderStrip(); }
    else refresh();
  } else refresh();
}
// Show the value next to a slider: in <output> or in the number field (it follows the slider unless typed into)
function showVal(el, text) { const o = el.parentElement.querySelector('output'); if (o) o.textContent = text; }
function syncNumIn(rg) {
  const n = rg.parentElement && rg.parentElement.querySelector('.num-in');
  if (n && document.activeElement !== n) n.value = fmt1(parseFloat(rg.value) * (+rg.dataset.scale || 1));
}
// Typed number: like moving the slider, but without its step size (2.3 mm stays 2.3 mm)
function numInChange(el) {
  const rg = el.parentElement.querySelector('input[type=range]'), sc = +rg.dataset.scale || 1;
  let v = parseFloat(String(el.value).replace(',', '.')) / sc;
  if (isNaN(v)) { el.value = fmt1(parseFloat(rg.value) * sc); return; }
  v = clamp(v, +rg.min, +rg.max);
  rg.step = 'any'; rg.value = v; el.value = fmt1(v * sc);
  rg.dispatchEvent(new Event('input', { bubbles: true })); rg.dispatchEvent(new Event('change', { bubbles: true }));
}
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.type === 'range') syncNumIn(el);
  if (el.classList.contains('num-in') || el.dataset.geo) return;     // only on confirm (change)
  if (el.dataset.bind) { if (el.type === 'range' || el.type === 'text' || el.tagName === 'TEXTAREA') onBind(el, false); return; }
  if (el.dataset.bd) { birthdayInput(el); return; }
  if (el.dataset.pageCap) {
    const pg = S.pages[el.dataset.pageCap]; if (pg) { pg.caption = el.value; clearTimeout(onBind._pc); onBind._pc = setTimeout(() => { commit(); if (isIndex(ui.page)) { refresh(); renderStrip(); } }, 600); }
    return;
  }
  if (el.dataset.photoCap) {
    const ph = S.photos[el.dataset.photoCap]; if (ph) { ph.caption = el.value; clearTimeout(onBind._c); onBind._c = setTimeout(() => { commit(); updateCapNums(); if (curPage().layout === 'index') refresh(); }, 600); }
    return;
  }
  const act = el.dataset.actInput;
  if (act === 'zoom') {
    const p = curPage(), sl = slotOf(p, ui.sel), r = rectOf(p, ui.sel), ph = S.photos[sl.photo];
    const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    zoomAt(r, ph, sl, parseFloat(el.value), c);
    showVal(el, Math.round(sl.zoom * 100) + ' %');
    const pill = $('#dpiPill'); if (pill) pill.outerHTML = dpiPill(ph, r, sl);
    renderEditor(); clearTimeout(onBind._z); onBind._z = setTimeout(() => { commit(); updateThumb(); renderFrameBarMeta(); }, 400);
  }
  if (act === 'rot') {
    const sl = slotOf(curPage(), ui.sel); sl.rot = parseFloat(el.value);
    showVal(el, fmt1(sl.rot) + '°');
    renderEditor(); clearTimeout(onBind._r); onBind._r = setTimeout(() => { commit(); updateThumb(); }, 400);
  }
  if (act === 'border') {
    const sl = slotOf(curPage(), ui.sel); sl.border = parseFloat(el.value);
    showVal(el, fmt1(sl.border) + ' mm');
    renderEditor(); clearTimeout(onBind._b); onBind._b = setTimeout(() => { commit(); updateThumb(); }, 400);
  }
  if (act === 'adj') {
    const k = el.dataset.k, loc = localTone() && LOCAL_KEYS.includes(k);
    if (loc) ui.toneDrag = el.dataset.photo;        // global approximation while dragging, local only on release
    setAdjust(el.dataset.photo, { [k]: parseFloat(el.value) });
    showVal(el, adjFmt(parseFloat(el.value)));
    if (!SERVICE_KEYS.includes(k)) renderEditor(); clearTimeout(onBind._a); onBind._a = setTimeout(() => { commit(); updateThumb(); const b = $('[data-act="adjreset"]'); if (b) b.disabled = !adjOf(el.dataset.photo); }, 400);
  }
  if (act === 'adjdetail') showVal(el, Math.round(parseFloat(el.value) * 100) + ' %');
  if (act === 'ixveilamt') {
    const v = parseFloat(el.value);
    for (const k of pageKeys().filter(isIndex)) { const p = S.pages[k]; if (p) p.veil = { ...(p.veil || {}), opacity: v }; }
    showVal(el, Math.round(v * 100) + ' %');
    renderEditor(); clearTimeout(onBind._v); onBind._v = setTimeout(() => { commit(); renderStrip(); renderPanelKeepScroll(); }, 400);
  }
  if (act === 'adjlookamt') {
    setAdjust(el.dataset.photo, { lookAmt: parseFloat(el.value) });
    showVal(el, Math.round(parseFloat(el.value) * 100) + ' %');
    renderEditor(); clearTimeout(onBind._l); onBind._l = setTimeout(() => { commit(); updateThumb(); }, 400);
  }
  if (act === 'adjstrength') {
    setAdjust(el.dataset.photo, { strength: parseFloat(el.value) });
    showVal(el, Math.round(parseFloat(el.value) * 100) + ' %');
    renderEditor(); clearTimeout(onBind._s); onBind._s = setTimeout(() => { commit(); updateThumb(); }, 400);
  }
  if (act === 'pagegap') {
    onBind._pg0 ??= curPage().gap;
    curPage().gap = parseFloat(el.value);
    showVal(el, fmt1(curPage().gap) + ' mm');
    renderEditor(); clearTimeout(onBind._g); onBind._g = setTimeout(() => { commit(); updateThumb(); }, 400);
  }
});
// Width, height or position of a frame as a number
function geoChange(el) {
  const v = parseFloat(String(el.value).replace(',', '.')), p = curPage();
  if (isNaN(v) || ui.sel == null || !rectOf(p, ui.sel)) { renderFrameBar(); return; }
  if (!setFrameGeometry(p, ui.sel, el.dataset.geo, v)) toast(_t('The neighboring frame would become too small.'));
  else commit();
  renderEditor(); renderFrameBar(); updateThumb(); renderPanelKeepScroll();
  const next = $(`#frameBar [data-geo="${el.dataset.geo}"]`); if (next && document.activeElement === document.body) next.focus();
}
function renderFrameBarMeta() { const fb = $('#frameBar'); if (fb && document.activeElement && fb.contains(document.activeElement)) return; renderFrameBar(); }
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.classList.contains('num-in')) { numInChange(el); return; }
  if (el.dataset.geo) { geoChange(el); return; }
  if (el.dataset.actInput === 'pagegap') { const from = onBind._pg0; onBind._pg0 = null; clearTimeout(onBind._g); spreadChange('gap', from, curPage().gap, [curPage()]); return; }
  if (el.dataset.bind) { onBind(el, true); return; }
  const act = el.dataset.actChange;
  if (act === 'pool') { ui.pool = el.value; renderPanel(); }
  if (CHANGE_ACTIONS[act]) CHANGE_ACTIONS[act](el);
  if (act === 'moveto' && el.value !== '') moveToMonth([...ui.photoSel], +el.value).then(ok => { if (ok) ui.photoSel.clear(); renderPhotos(); });
});

const CHANGE_ACTIONS = {   // more select fields (e.g. print profile), added by other parts
  lang: (el) => setLang(el.value),
  dicefrom: (el) => { const p = curPage(); if (el.value === 'own') delete p.diceFrom; else p.diceFrom = el.value; commit(); renderPanelKeepScroll(); },
  // Backlight/noise: only on release, the service recomputes the preview
  adjtone: () => { ui.toneDrag = null; commit(); renderEditor(); updateThumb(); },
  adjdetail: (el) => {
    setAdjust(el.dataset.photo, { [el.dataset.k]: parseFloat(el.value) });
    commit(); renderEditor(); updateThumb();
    const b = $('[data-act="adjreset"]'); if (b) b.disabled = !adjOf(el.dataset.photo);
  },
};
const ACTIONS = {
  go: (el) => setView(el.dataset.v),
  format: async (el) => {
    const f = FORMATS.find(f => f.id === el.dataset.v);
    if (f.id === S.doc.format) return;
    const used = Object.keys(usage()).length;
    if (used && f.w && (f.w !== S.doc.w || f.h !== S.doc.h)) {
      const ok = await ask({ title: _t('Switch to {format}?', { format: `${f.name} ${f.sub}` }),
        text: _tn('There is {n} photo on the pages.', 'There are {n} photos on the pages.', used) + ' ' + _t('Frames and the calendar grid adapt to the new format, and crops are kept as far as possible. Please look through the pages afterwards. You can undo this at any time.'),
        buttons: [{ label: _t('Switch format'), value: true, primary: true }, { label: _t('Cancel'), value: false }] });
      if (!ok) return;
    }
    S.doc.format = f.id;
    if (f.w) { scaleBoxes(f.w / S.doc.w, f.h / S.doc.h); S.doc.w = f.w; S.doc.h = f.h; }
    ensurePages(); commit(); renderAll();
  },
  bg: (el) => { S.doc.bg = el.dataset.v; commit(); renderAll(); },
  defstyle: (el) => { S.doc.cal.style = el.dataset.v; commit(); renderAll(); },
  defhi: (el) => { S.doc.cal.hi = el.dataset.v; commit(); renderAll(); },
  page: (el) => {
    ui.page = el.dataset.v; ui.sel = null; ui.crop = null; ui.selBlock = null; ui.swapFrom = null; ui.pool = null;
    // Don't rebuild the panel, just move the highlight: faster, and nothing jumps
    if (ui.view === 'design' && $('#strip .pg')) { showStripPage(); renderStage(); renderPanel(); } else renderDesign();
  },
  prevpage: () => { const k = pageKeys(), i = k.indexOf(ui.page); if (i > 0) ACTIONS.page({ dataset: { v: k[i - 1] } }); },
  nextpage: () => { const k = pageKeys(), i = k.indexOf(ui.page); if (i < k.length - 1) ACTIONS.page({ dataset: { v: k[i + 1] } }); },
  jump: (el) => { ui.page = el.dataset.v; setView('design'); },
  tg: (el) => { ui[el.dataset.v] = !ui[el.dataset.v]; renderStage(); },
  tab: (el) => { ui.tab = el.dataset.v; renderPanel(); },
  layout: (el) => {
    const p = curPage(), { filled, lost } = applyLayout(p, el.dataset.v);
    ui.sel = null; ui.crop = null; commit(); renderStage(); renderPanel(); updateThumb();
    if (filled) toast(_tn('Added {n} unused photo from this month.', 'Added {n} unused photos from this month.', filled));
    if (lost > 0) toast(_tn('{n} photo has no frame in the new layout. Switch back to get it back.', '{n} photos have no frame in the new layout. Switch back to get them back.', lost), 5000);
  },
  // Index background: layout and veil for all index pages, photos per page
  ixbg: (el) => {
    for (const k of pageKeys().filter(isIndex)) {
      const p = S.pages[k]; if (!p) continue;
      if (el.dataset.v) { p.bgLayout = el.dataset.v; p.veil ||= { tone: 'light', opacity: .78 }; fillSlots(p); }
      else delete p.bgLayout;
      for (const s of p.slots) { delete s.box; delete s.hidden; delete s.z; delete s.border; }
    }
    ui.sel = null; ui.crop = null; commit(); renderDesign();
  },
  // Order (and thus numbers) of a page's photos in the index
  capmove: (el) => {
    const k = el.dataset.page, p = S.pages[k]; if (!p) return;
    const keys = indexShots(p).map(r => r.i), i = keys.findIndex(x => String(x) === el.dataset.slot), j = i + +el.dataset.dir;
    if (i < 0 || j < 0 || j >= keys.length) return;
    [keys[i], keys[j]] = [keys[j], keys[i]];
    p.capOrder = keys; commit();
    renderPanelKeepScroll(); renderEditor(); renderStrip();
    // Focus stays on the same photo so it can be moved further with the keyboard
    const sel = (d) => `[data-act="capmove"][data-page="${CSS.escape(k)}"][data-slot="${CSS.escape(el.dataset.slot)}"][data-dir="${d}"]`;
    const again = $(sel(el.dataset.dir)), other = $(sel(-el.dataset.dir));
    (again && !again.disabled ? again : other)?.focus();
  },
  caporder: (el) => { const p = S.pages[el.dataset.page]; if (!p) return; delete p.capOrder; commit(); renderPanelKeepScroll(); renderEditor(); renderStrip(); },
  ixveilmode: (el) => {
    for (const k of pageKeys().filter(isIndex)) { const p = S.pages[k]; if (p) p.veil = { ...(p.veil || {}), mode: el.dataset.v }; }
    commit(); renderDesign();
  },
  ixcolor: (el) => { if (el.dataset.v) S.doc.indexColor = el.dataset.v; else delete S.doc.indexColor; commit(); renderDesign(); },
  ixveil: (el) => {
    for (const k of pageKeys().filter(isIndex)) { const p = S.pages[k]; if (p) p.veil = { ...(p.veil || {}), tone: el.dataset.v }; }
    commit(); renderDesign();
  },
  resetframes: () => {
    const p = curPage(); delete p.ov; p.extra = [];
    for (const s of p.slots) { delete s.box; delete s.hidden; delete s.z; delete s.border; }
    ui.sel = null; commit(); renderStage(); renderPanel(); updateThumb(); toast(_t('Frames are back to the layout’s defaults.'));
  },
  addframe: () => {
    const p = curPage(), W = S.doc.w, H = S.doc.h, w = Math.round(W * .32), h = Math.round(H * .32);
    const sl = { ...newSlot(), id: 'f' + uid(), box: { x: (W - w) / 2, y: (H - h) / 2, w, h } };
    (p.extra ||= []).push(sl);
    ui.sel = sl.id; ui.crop = null; commit(); renderStage(); updateThumb();
  },
  dupframe: () => {
    const p = curPage(), r = rectOf(p, ui.sel), src = slotOf(p, ui.sel);
    const sl = { ...newSlot(), id: 'f' + uid(), box: { x: r.x + 8, y: r.y + 8, w: r.w, h: r.h }, border: r.ownBorder };
    if (src.fit === 'contain') sl.fit = 'contain';
    (p.extra ||= []).push(sl);
    ui.sel = sl.id; commit(); renderStage(); updateThumb(); toast(_t('Added an empty copy of the frame.'));
  },
  // Split a frame into two equal ones (v: side by side, h: stacked); the photo stays in the first
  split: (el) => {
    const p = curPage(), k = ui.sel, r = rectOf(p, k), g = p.gap ?? S.doc.gap, side = el.dataset.v === 'v';
    const a = { x: r.x, y: r.y, w: r.w, h: r.h }, b = { ...a };
    if (side) { a.w = b.w = (r.w - g) / 2; b.x = r.x + a.w + g; } else { a.h = b.h = (r.h - g) / 2; b.y = r.y + a.h + g; }
    if (Math.min(a.w, a.h) < MIN_FRAME) { toast(_t('The frame is too small to split.')); return; }
    setBox(p, k, a);
    (p.extra ||= []).push({ ...newSlot(), id: 'f' + uid(), box: b, border: r.ownBorder });
    commit(); renderStage(); updateThumb(); renderPanelKeepScroll();
  },
  savelayout: async () => {
    const p = curPage(), L = layoutFromPage(p);
    if (!L.order.length) { toast(_t('There are no frames on this page.')); return; }
    const name = await askText({ title: _t('Save as your own layout'), label: _t('Layout name'), ok: _t('Save'),
      text: _t('The frames on this page become a template. It then appears in the layout choice on every page, and also works with other formats and gaps.'),
      value: _t('My layout {n}', { n: (S.doc.layouts || []).length + 1 }) });
    if (!name) return;
    const id = 'u' + uid();
    (S.doc.layouts ||= []).push({ id, name, slots: L.slots, ...(L.ov.length ? { ov: L.ov } : {}) });
    // This page now uses the new layout: same frames, same photos and crops, nothing "changed by hand" any more
    const moved = L.order.map(r => { const s = { ...slotOf(p, r.i) }; for (const x of ['box', 'hidden', 'z', 'id']) delete s[x]; if (isTile(r)) delete s.border; return s; });
    const rest = p.slots.filter((s, i) => s.photo && !L.order.some(r => r.i === i));
    p.layout = id; p.slots = [...moved, ...rest]; p.extra = []; delete p.ov;
    ui.sel = null; ui.crop = null; commit(); renderStage(); renderPanel(); updateThumb();
    toast(_t('Layout “{name}” saved. It is now available on every page.', { name }), 5000);
  },
  layoutall: async () => {
    const id = curPage().layout, L = layoutById(id);
    const keys = pageKeys().filter(k => k !== ui.page && pageMonth(k) != null && S.pages[k] && !isIndex(k));
    if (!keys.length) return;
    const ok = await ask({ title: _t('Use “{name}” for all months?', { name: L.name }),
      text: _t('{n} more month pages get this layout. Photos keep their order, empty frames are filled with unused photos of the month. You can undo this.', { n: keys.length }),
      buttons: [{ label: _t('Apply'), value: true, primary: true }, { label: _t('Cancel'), value: false }] });
    if (!ok) return;
    let lost = 0;
    for (const k of keys) lost += Math.max(0, applyLayout(S.pages[k], id).lost);
    commit(); renderDesign();
    toast(_t('“{name}” now applies to {n} more pages.', { name: L.name, n: keys.length }) + (lost > 1 ? ' ' + _t('{n} photos have no frame in the new layout. Switch back to get them back.', { n: lost }) : lost ? ' ' + _t('1 photo has no frame in the new layout. Switch back to get it back.') : ''), 6000);
  },
  renamelayout: async () => {
    const L = layoutById(curPage().layout); if (!isUserLayout(L.id)) return;
    const name = await askText({ title: _t('Rename layout'), label: _t('Layout name'), ok: _t('Rename'), value: L.name });
    if (!name) return;
    L.name = name; commit(); renderPanel();
  },
  dellayout: async () => {
    const L = layoutById(curPage().layout); if (!isUserLayout(L.id)) return;
    const n = pageKeys().filter(k => S.pages[k] && slotLayout(S.pages[k]) === L.id).length;
    const ok = await ask({ title: _t('Delete layout “{name}”?', { name: L.name }),
      text: n > 1 ? _t('It disappears from the choice. The {n} pages that use it keep their frames.', { n }) : _t('It disappears from the choice. This page keeps its frames.'),
      buttons: [{ label: _t('Delete'), value: true, primary: true }, { label: _t('Cancel'), value: false }] });
    if (!ok) return;
    L.gone = true; commit(); renderPanel();
  },
  front: () => { const p = curPage(), zs = slotRects(p).map(r => r.z); slotOf(p, ui.sel).z = Math.max(...zs) + 1; commit(); renderEditor(); updateThumb(); },
  back: () => { const p = curPage(), zs = slotRects(p).map(r => r.z); slotOf(p, ui.sel).z = Math.min(...zs) - 1; commit(); renderEditor(); updateThumb(); },
  delframe: () => {
    const p = curPage(), k = ui.sel, D = rectOf(p, k), tile = D && isTile(D);
    if (typeof k === 'number') vacate(p, k, { hidden: true });
    else { rememberCrop(p, k); p.extra = p.extra.filter(s => s.id !== k); }
    if (tile) closeGap(p, D);
    ui.sel = null; ui.crop = null; commit(); renderStage(); updateThumb(); renderPanelKeepScroll();
  },
  rot90: () => { const sl = slotOf(curPage(), ui.sel); sl.rot = (((sl.rot || 0) + 90 + 180) % 360) - 180; commit(); refresh(); },
  fitmode: (el) => { const sl = slotOf(curPage(), ui.sel); sl.fit = el.dataset.v; sl.zoom = 1; sl.cx = .5; sl.cy = .5; commit(); refresh(); },
  // Locking: bring zoom and position within limits right away (placeImage accounts for the position)
  croplock: (el) => {
    const p = curPage(), sl = slotOf(p, ui.sel), ph = S.photos[sl.photo]; sl.lock = el.checked;
    sl.zoom = clamp(sl.zoom || 1, ...zoomRange(sl));
    if (ph) { const c = placeImage(rectOf(p, ui.sel), ph, sl); sl.cx = c.cx; sl.cy = c.cy; }
    commit(); refresh();
  },
  pagegapon: () => { const p = curPage(); if (p.gap == null) p.gap = S.doc.gap; else delete p.gap; commit(); refresh(); renderPanelKeepScroll(); },
  autofill: () => { const n = autoFill(ui.page); commit(); renderDesign(); toast(n ? _tn('Added {n} photo.', 'Added {n} photos.', n) : _t('No suitable unused photos for this month.')); },
  clearpage: () => { const p = curPage(); for (const r of slotRects(p)) vacate(p, r.i); ui.sel = null; ui.crop = null; commit(); renderDesign(); },
  calstyle: (el) => { (curPage().cal ||= {}).style = el.dataset.v; commit(); refresh(); renderPanel(); },
  calcolor: (el) => { curPage().cal.color = el.dataset.v; commit(); refresh(); renderPanel(); },
  calpanel: (el) => { curPage().cal.panel = el.dataset.v; commit(); refresh(); renderPanel(); },
  calhi: (el) => { curPage().cal.hi = el.dataset.v; commit(); refresh(); renderPanel(); },
  caldesign: (el) => { Object.assign(S.doc.cal, CAL_DESIGNS[el.dataset.v], { design: el.dataset.v }); calDesignChanged(); },
  caltitle: (el) => { S.doc.cal.title = el.dataset.v; calDesignChanged(); },
  calwd: (el) => { S.doc.cal.wd = +el.dataset.v; calDesignChanged(); },
  calweeks: (el) => { S.doc.cal.weeks = el.dataset.v; calDesignChanged(); },
  calnum: (el) => { S.doc.cal.num = el.dataset.v; calDesignChanged(); },
  calwidth: (el) => { S.doc.cal.width = el.dataset.v; calDesignChanged(); },
  calreset: () => { const p = curPage(), st = calSettings(p).style; if (p.cal.pos) delete p.cal.pos[st]; commit(); refresh(); renderPanel(); },
  caldefault: () => {
    const p = curPage(), st = calSettings(p).style, pos = p.cal.pos && p.cal.pos[st];
    if (pos) { S.doc.cal.def[st] = { ...pos }; delete p.cal.pos[st]; }
    commit(); renderDesign(); toast(_t('Set as default position. Pages with their own position stay as they are.'));
  },
  calall: () => {
    const p = curPage(), c = calSettings(p);
    const keep = { style: c.style, size: c.size, color: c.color, panel: c.panel, hi: c.hi };
    Object.assign(S.doc.cal, keep);
    for (const k of pageKeys()) if (viewOf(k).cal) { const pc = S.pages[k].cal || {}; S.pages[k].cal = pc.pos ? { pos: pc.pos } : {}; }
    commit(); renderDesign(); toast(_t('Applied to all months.'));
  },
  titlecolor: (el) => { curPage().title.color = el.dataset.v; commit(); refresh(); renderPanel(); },
  titlepanel: (el) => { curPage().title.panel = el.dataset.v; commit(); refresh(); renderPanel(); },
  fit: () => { const sl = slotOf(curPage(), ui.sel); Object.assign(sl, { zoom: 1, cx: .5, cy: .5, rot: 0 }); commit(); refresh(); },
  unslot: () => { vacate(curPage(), ui.sel); ui.crop = null; commit(); refresh(); renderPanelKeepScroll(); },
  swap: () => { ui.swapFrom = ui.sel; renderEditor(); renderFrameBar(); },
  swapcancel: () => { ui.swapFrom = null; renderEditor(); renderFrameBar(); },
  addfiles: () => $('#fileIn').click(),
  adddir: () => $('#dirIn').click(),
  cleardemo: async () => {
    // Image data is kept until the next load so undo works.
    // The sample's pages are reset, otherwise its layouts would remain with empty frames.
    for (const id of Object.keys(S.photos)) if (S.photos[id].demo) delete S.photos[id];
    S.pages = {}; S.doc.extraSheets = []; ensurePages();
    S.demo = false; ui.photoSel.clear(); ui.banner = false; commit(); renderAll();
    toast(Object.keys(S.photos).length ? _t('Sample removed. Use “Design calendar automatically” to put your photos on the pages.') : _t('Sample removed. Now add your own photos.'), 6000);
  },
  fav: () => { const ids = [...ui.photoSel], on = !ids.every(id => S.photos[id].fav); ids.forEach(id => S.photos[id].fav = on); commit(); renderPhotos(); },
  delphotos: async () => {
    const ids = [...ui.photoSel], u = usage(), used = ids.filter(id => u[id]);
    const pages = [...new Set(used.flatMap(id => u[id]))].map(pageLabel).join(', ');
    const onPages = !used.length ? ''
      : ids.length === 1 ? _t('It is on calendar pages ({pages}) and will be taken out there.', { pages })
      : used.length > 1 ? _t('{n} of them are on calendar pages ({pages}) and will be taken out there.', { n: used.length, pages })
      : _t('1 of them is on calendar pages ({pages}) and will be taken out there.', { pages });
    const files = SVC.pid ? _t('The files on your computer stay untouched and can be brought back under “Photos”.') : _t('The files on your computer stay untouched. You can undo this.');
    const ok = await ask({ title: _tn('Remove {n} photo from the project?', 'Remove {n} photos from the project?', ids.length),
      text: (onPages ? onPages + ' ' : '') + files,
      buttons: [{ label: _t('Remove'), value: true, primary: true }, { label: _t('Cancel'), value: false }] });
    if (!ok) return;
    for (const id of ids) { delete S.photos[id]; if (S.doc.crops) delete S.doc.crops[id]; }
    for (const p of Object.values(S.pages)) for (const s of [...(p.slots || []), ...(p.extra || [])]) if (s.photo && !S.photos[s.photo]) Object.assign(s, newSlot());
    ui.photoSel.clear(); commit(); renderPhotos();
  },
  clearsel: () => { ui.photoSel.clear(); renderPhotos(); },
  newdemo: async () => {
    const ok = await ask({ title: _t('Reload sample project'), text: _t('All pages, photos and settings of this project will be deleted from the browser. This can’t be undone. Your photo files on your computer stay untouched.'),
      buttons: [{ label: _t('Delete everything and start over'), value: true }, { label: _t('Cancel'), value: false, primary: true }] });
    if (ok) await resetProject(true);
  },
  reset: async () => {
    const ok = await ask({ title: _t('Start an empty project?'), text: _t('All pages, photos and settings of this project will be deleted from the browser. This can’t be undone. Your photo files on your computer stay untouched.'),
      buttons: [{ label: _t('Delete everything and start over'), value: true }, { label: _t('Cancel'), value: false, primary: true }] });
    if (ok) await resetProject(false);
  },
  export: async () => {
    const bad = checks().filter(c => c[0] === 'bad');
    if (bad.length) {
      const pages = [...new Set(bad.map(c => c[2]).filter(Boolean))];
      const r = await ask({ title: _tn('{n} problem before export', '{n} problems before export', bad.length),
        text: _t('Affected: {pages}. Empty frames stay white in the PDF, and photos that are too small will look blurry.', { pages: pages.map(pageLabel).join(', ') }),
        buttons: [...(pages.length ? [{ label: _t('Go to {page}', { page: pageLabel(pages[0]) }), value: 'go', primary: true }] : []), { label: _t('Export as draft anyway'), value: 'export' }, { label: _t('Cancel'), value: null }] });
      if (r === 'go') { ui.page = pages[0]; setView('design'); return; }
      if (r !== 'export') return;
    }
    exportPDF();
  },
  crop: () => { ui.tune = null; setCrop(ui.crop == null ? ui.sel : null); },
  tune: () => { ui.crop = null; ui.tune = ui.tune == null ? ui.sel : null; renderEditor(); renderFrameBar(); },
  adjauto: async (el) => {
    const id = el.dataset.v, on = !(S.doc.adjust && S.doc.adjust[id] && S.doc.adjust[id].auto);
    if (on && facesReady()) await loadFaces([id]);
    if (!(await setAuto(id, on))) { toast(_t('The photo can’t be analyzed right now.')); return; }
    commit(); renderEditor(); renderFrameBar(); updateThumb();
  },
  adjlook: (el) => { const r = (S.doc.adjust || {})[el.dataset.photo] || {}; setAdjust(el.dataset.photo, { look: el.dataset.v || undefined, lookAmt: r.lookAmt ?? 1 }); commit(); renderEditor(); renderFrameBar(); updateThumb(); },
  adjmore: () => { ui.adjMore = !ui.adjMore; renderFrameBar(); },
  matchmonths: () => openMatchDialog(),
  series: () => openSeriesDialog(),
  people: () => openPeopleDialog(),
  peopleoff: () => { S.doc.peopleOff = true; commit(); renderPhotos(); },
  personclear: () => { ui.personFilter = null; ui.personName = null; renderPhotos(); },
  peopleload: async () => {
    const bar = busy(_t('Loading the recognition model'), _t('One-time 10 MB from the OpenCV model zoo'));
    try { await api('people/model', { method: 'POST' }); PEOPLE.ready = true; }
    catch (e) { bar.close(); toast(e.message, 8000); return; }
    bar.update(0, _t('Comparing faces …'));
    try { await loadPeopleFaces(Object.keys(S.photos), bar); PEOPLE.groups = groupPeople(); PEOPLE.key = peopleKey(); } finally { bar.close(); }
    renderPhotos(); if (PEOPLE.groups && PEOPLE.groups.length) openPeopleDialog(); else toast(_t('Nobody appears in more than one photo.'));
  },
  adjall: async () => {
    const ids = Object.keys(usage()).filter(id => S.photos[id]);
    if (!ids.length) return;
    const bar = busy(_t('Enhancing photos'), _t('Looking for faces …'));
    if (facesReady()) await loadFaces(ids, bar);
    let n = 0;
    for (const id of ids) { bar.update(n / ids.length, _t('{n} of {total}', { n: n + 1, total: ids.length })); if (await setAuto(id, true)) n++; await sleep0(); }
    bar.close(); commit(); renderDesign();
    toast(_tn('{n} photo enhanced automatically. Each one can be fine-tuned individually.', '{n} photos enhanced automatically. Each one can be fine-tuned individually.', n), 6000, { label: _t('Undo'), fn: undo });
  },
  adjreset: (el) => { setAdjust(el.dataset.v, { ...Object.fromEntries(ADJ_KEYS.map(k => [k, 0])), ...Object.fromEntries(DETAIL_KEYS.map(k => [k, null])), auto: false }); commit(); renderEditor(); renderFrameBar(); updateThumb(); },
  fixbacklight: () => { const n = applyDetail('back'); commit(); renderAll(); toast(_tn('{n} photo brightened. Fine-tune it under “Enhance photo”.', '{n} photos brightened. Fine-tune them under “Enhance photo”.', n), 6000, { label: _t('Undo'), fn: undo }); },
  fixnoise: () => { const n = applyDetail('noisy'); commit(); renderAll(); toast(_tn('Noise is reduced in {n} photo.', 'Noise is reduced in {n} photos.', n), 6000, { label: _t('Undo'), fn: undo }); },
  vzoom: (el) => { ui.viewZoom = el.dataset.v === 'fit' ? 1 : clamp(ui.viewZoom * (el.dataset.v === 'in' ? 1.5 : 1 / 1.5), 1, 6); renderStage(); },
  savepdf: () => savePdf(),
  ixmode: (el) => { S.doc.indexMode = el.dataset.v; commit(); renderDesign(); },
  ixcols: (el) => { S.doc.indexCols = +el.dataset.v; ensurePages(); commit(); renderDesign(); },
  ixpos: (el) => { S.doc.indexThumbPos = el.dataset.v; ensurePages(); commit(); renderDesign(); },
  ixfit: (el) => { S.doc.indexFit = +el.dataset.v; ensurePages(); commit(); renderDesign(); },
  duplex: (el) => { S.doc.duplex = el.dataset.v === 'double'; ensurePages(); commit(); renderAll(); },
  viewmode: (el) => { S.doc.viewMode = el.dataset.v; ensurePages(); commit(); renderAll(); },
  movemonth: async () => {
    const m = pageMonth(ui.page); if (m == null) return;
    const r = await monthMoveDialog(m); if (r) moveMonth(m, r.to, r.swap);
  },
  addsheet: (el) => {
    // another photo for this page's month or a free sheet, right after the current sheet
    const sh = sheetOf(ui.page); if (!sh || sh.role === 'index') return;
    const m = el.dataset.v === 'month' ? pageMonth(ui.page) : null, id = 'x' + uid();
    (S.doc.extraSheets ||= []).push({ id, after: sh.id, month: m });
    ensurePages(); ui.page = id; ui.sel = null; commit(); renderAll();
    toast(m != null ? _t('Added an extra photo sheet for {month}.', { month: MONTHS[m] }) : _t('Added a free sheet.'));
  },
  delsheet: async (el) => {
    const id = el.dataset.v || (sheetOf(ui.page) || {}).id, sh = sheetList().find(s => s.id === id);
    if (!sh || !sh.extra) return;
    const used = [sh.front, sh.back].filter(Boolean).flatMap(k => visibleSlots(S.pages[k] || { layout: 'index' })).filter(s => s.photo).length;
    if (used) {
      const ok = await ask({ title: _t('Remove sheet?'),
        text: _tn('There is {n} photo on this sheet. It stays in your photo pool. You can undo this.', 'There are {n} photos on this sheet. They stay in your photo pool. You can undo this.', used),
        buttons: [{ label: _t('Remove'), value: true, primary: true }, { label: _t('Cancel'), value: false }] });
      if (!ok) return;
    }
    // sheets inserted after this one move into its place
    for (const x of S.doc.extraSheets) if (x.after === id) x.after = (S.doc.extraSheets.find(y => y.id === id) || {}).after;
    S.doc.extraSheets = S.doc.extraSheets.filter(x => x.id !== id);
    ensurePages(); commit(); renderAll();
  },
  viewcal: (el) => { const v = viewOf(ui.page), lower = v.part === 'upper' ? v.lower : ui.page; (S.doc.viewCal ||= {})[(sheetOf(lower) || {}).id] = el.dataset.v; commit(); renderDesign(); },
  ltmode: (el) => { ui.ltMode = el.dataset.v; renderPrint(); },
  wall: () => openWall(),
  addbd: () => { (S.doc.birthdays ||= []).push({ id: uid(), name: '', d: '', m: 1, y: '' }); commit(); renderProject(); const ins = $$('.bdrow input[data-f="name"]'); if (ins.length) ins[ins.length - 1].focus(); },
  delbd: (el) => { S.doc.birthdays = S.doc.birthdays.filter(b => b.id !== el.dataset.v); commit(); renderProject(); },
  bdmode: (el) => { S.doc.cal.bd = el.dataset.v; commit(); renderProject(); },
  placehere: () => placeHere(),
  placepage: (el) => placePage(el.dataset.v),
  placeall: () => placeAll(),
  undo, redo,
  hidebanner: () => { ui.banner = false; renderAll(); },
  compact: () => {
    COMPACT = !COMPACT;
    try { localStorage.setItem('cd-compact', COMPACT ? '1' : '0'); } catch (e) { /* ignore */ }
    FBR.key = '';                                   // measure the frame bar height again
    renderAll();
  },
  bannerphotos: () => { $('#fileIn').click(); },                 // opens the file picker directly
  autodesign: () => autoDesign(),
  dice: () => dicePage(),
  clearerr: () => { ui.importErrors = []; renderPhotos(); },
  bdquick: (el) => {
    const n = $('#bdqn').value.trim(), d = +$('#bdqd').value;
    if (!n || !(d >= 1 && d <= 31)) { toast(_t('Please enter a name and a day.')); return; }
    (S.doc.birthdays ||= []).push({ id: uid(), name: n, d, m: +el.dataset.v, y: '' });
    commit(); refresh(); renderPanelKeepScroll(); toast(_t('Added birthday for {name}.', { name: n }));
  },
  fixpage: (el) => {
    const n = autoFill(el.dataset.v), page = pageLabel(el.dataset.v); commit(); renderAll();
    toast(n ? _tn('Added {n} photo to {page}.', 'Added {n} photos to {page}.', n, { page }) : _t('There are no unused photos left for {page}.', { page }));
  },
  vcf: () => $('#vcfIn').click(),
  evengaps: (el) => {
    const p = S.pages[el.dataset.v], n = evenGaps(p), page = pageLabel(el.dataset.v); commit(); renderAll();
    toast(n ? _t('Evened out the gaps on {page}.', { page }) : _t('Nothing on {page} could be evened out without making a frame too small.', { page }));
  },
};
// Design applies to all months: rebuild the side panel with all previews, controls at the same place
function calDesignChanged() { commit(); renderStrip(); renderEditor(); renderFrameBar(); renderPanelKeepScroll(); }
document.addEventListener('toggle', (e) => { if (e.target.id === 'calDetails') ui.calDetails = e.target.open; }, true);
function renderPanelKeepScroll() { const b = $('#tabBody'), s = b ? b.scrollTop : 0; renderPanel(); if (b) $('#tabBody').scrollTop = s; }
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]');
  if (a && !a.disabled) { const f = ACTIONS[a.dataset.act]; if (f) f(a, e); return; }
  const t = e.target.closest('.thumb[data-photo]');
  if (t && e.detail === 0) photoTap(t.dataset.photo, e); // keyboard
});

async function resetProject(demo) {
  saveBlocked = false;                         // the user asked for a new project
  savedRev = await DB.get('kv', 'rev') ?? null;   // and it replaces whatever is stored
  for (const id of Object.keys(S.photos)) DB.del('blobs', id);
  for (const id in RT.prev) { URL.revokeObjectURL(RT.prev[id]); URL.revokeObjectURL(RT.thumb[id]); }
  RT.prev = {}; RT.thumb = {}; RT.file = {};
  S = { doc: defaultDoc(), pages: {}, photos: {}, demo: false };
  ui.page = 'm0'; ui.sel = null; ui.photoSel.clear(); ui.banner = true;
  hist.past = []; hist.future = []; hist.last = null;
  ensurePages();
  if (demo) await setupDemo();
  commit(); setView(demo ? 'design' : 'photos');
}

/* ---------- Distributing photos over pages ---------- */
function autoFill(key, used = null) {
  const p = S.pages[key]; if (!p || !slotLayout(p)) return 0;
  // Index background: a look back at the year may show photos from the calendar, just not twice on the page
  if (isIndex(key)) used = new Set(visibleSlots(p).map(s => s.photo).filter(Boolean));
  used ||= new Set(Object.keys(usage()));
  const m = pageMonth(key);
  let cand = Object.values(S.photos).filter(ph => !used.has(ph.id) && (m == null ? true : ph.month === m));
  if (m == null) cand.sort((a, b) => b.fav - a.fav);
  const rects = slotRects(p).filter(r => { const s = slotOf(p, r.i); return !s.photo || !S.photos[s.photo]; }).sort((a, b) => b.w * b.h - a.w * a.h);
  let n = 0;
  // Score: favourite, matching aspect ratio and above all enough resolution for the frame
  const score = (ph, r) => {
    const d = dpiOf(ph, placeImage(r, ph, newSlot())), want = r.w / r.h;
    return (ph.fav ? .6 : 0) - Math.abs(Math.log(ph.w / ph.h / want)) - (d < DPI_BAD ? 3 : d < DPI_WARN ? 1 : 0);
  };
  for (const r of rects) {
    if (!cand.length) break;
    cand.sort((a, b) => score(b, r) - score(a, r));
    const ph = cand.shift(); used.add(ph.id);
    Object.assign(slotOf(p, r.i), { photo: ph.id, zoom: 1, cx: .5, cy: .5, rot: 0, fit: 'cover', lock: true }); n++;
    if (!recallCrop(p, r.i)) applyFaces(p, r.i);                    // remembered crop, otherwise keep faces in the crop
  }
  return n;
}
async function setupDemo() {
  await makeDemoPhotos();
  S.demo = true;
  const plan = { cover: 'full', m0: 'full', m1: 'cols2in', m2: 'bigL', m3: 'band', m4: 'top2', m5: 'fullin', m6: 'side', m7: 'asym2', m8: 'top3', m9: 'full', m10: 'rows2', m11: 'bigR' };
  for (const k in plan) if (S.pages[k]) { S.pages[k].layout = plan[k]; while (S.pages[k].slots.length < slotCount(plan[k])) S.pages[k].slots.push(newSlot()); }
  S.pages.m6.cal = { style: 'v' };
  S.pages.m4.cal = { style: 'g', panel: 'light', pos: { g: { ax: .95, ay: .06 } } };
  S.pages.m9.cal = { color: 'white', panel: 'dark' };
  S.pages.m7.cal = { color: 'white', pos: { h: { ax: .5, ay: .05 } } };
  if (S.pages.cover) Object.assign(S.pages.cover.title, { color: 'navy', panel: 'light', ax: .5, ay: .12 });
  const used = new Set();
  for (let m = 0; m < 12; m++) autoFill('m' + m, used);
  autoFill('cover', used);
}

/* ---------- Confirmations (instead of confirm(), which doesn't appear in the artifact) ---------- */
// timeout: { ms, value, when }: close with value after ms if when() still holds then (e.g. nobody at the computer)
// New layout on a page: own positions of layout frames are dropped, photos and crops keep their
// order, new empty frames are filled right away with unused photos of the month (see autoFill)
function applyLayout(p, id) {
  const count = () => visibleSlots(p).filter(s => s.photo && S.photos[s.photo]).length, before = count();
  p.layout = id; delete p.ov;
  while (p.slots.length < slotCount(p.layout)) p.slots.push(newSlot());
  for (const s of p.slots) { delete s.box; delete s.hidden; delete s.z; delete s.border; }
  const lost = before - count();
  return { filled: autoFill(p.key), lost };
}
// Prompt with text input; null on cancel
function askText({ title, text, label, value = '', ok, max = 60 }) {
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.className = 'busy'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<form class="card"><h2>${esc(title)}</h2>${text ? `<p class="hint">${esc(text)}</p>` : ''}
      <div class="field"><label for="asktext">${esc(label)}</label><input id="asktext" required maxlength="${max}" value="${esc(value)}"></div>
      <div class="row"><button class="btn primary" type="submit">${esc(ok)}</button><button class="btn" type="button" data-cancel>${esc(_t('Cancel'))}</button></div></form>`;
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    const done = (v) => { document.removeEventListener('keydown', key, true); el.remove(); resolve(v); };
    document.addEventListener('keydown', key, true);
    el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const v = el.querySelector('#asktext').value.trim(); if (v) done(v); });
    el.querySelector('[data-cancel]').addEventListener('click', () => done(null));
    document.body.appendChild(el);
    const inp = el.querySelector('#asktext'); inp.focus(); inp.select();
  });
}
function ask({ title, text, buttons, timeout }) {
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.className = 'busy'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<div class="card"><h2>${esc(title)}</h2><p class="hint">${esc(text)}</p><div class="row">${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    let timer = null;
    const done = (v) => { clearTimeout(timer); document.removeEventListener('keydown', key, true); el.remove(); resolve(v); };
    if (timeout) timer = setTimeout(() => { if (!timeout.when || timeout.when()) done(timeout.value); }, timeout.ms);   // check once, not repeatedly
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(buttons[buttons.length - 1].value); } };
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) done(buttons[+b.dataset.i].value); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(el);
    (el.querySelector('.btn.primary') || el.querySelector('.btn')).focus();
  });
}

/* ---------- Each photo belongs to exactly one month ---------- */
// Pages of other months the photo is on (title and index don't count)
const usedInOtherMonths = (id, m) => (usage()[id] || []).filter(k => pageMonth(k) != null && pageMonth(k) !== m);
function clearPhotoFrom(id, keys) {
  for (const k of keys) for (const r of slotRects(S.pages[k])) if (slotOf(S.pages[k], r.i).photo === id) vacate(S.pages[k], r.i);
}
function copyPhoto(id, m) {
  const ph = S.photos[id], nid = uid();
  S.photos[nid] = { ...ph, id: nid, copyOf: blobId(ph), month: m, src: _N('copy'), fav: false };
  RT.prev[nid] = RT.prev[id]; RT.thumb[nid] = RT.thumb[id]; if (RT.file[id]) RT.file[nid] = RT.file[id];
  return S.photos[nid];
}
async function placePhoto(slot, id) {
  const p = curPage(), m = pageMonth(p.key), ph = S.photos[id];
  if (m == null || ph.month === m) { assignPhoto(slot, id); return; }
  const other = usedInOtherMonths(id, m), noMonth = ph.month < 0, from = noMonth ? '' : MONTHS[ph.month], to = MONTHS[m];
  if (!other.length) {
    ph.month = m; ph.src = _N('set by hand');
    assignPhoto(slot, id);
    toast(noMonth ? _t('Moved photo to {to}.', { to }) : _t('Moved photo from {from} to {to}.', { from, to }));
    return;
  }
  const pages = other.map(pageLabel).join(', ');
  const r = await ask({ title: _t('Photo already in use'),
    text: noMonth ? _t('This photo has no month and is on: {pages}. Each photo belongs to exactly one month.', { pages })
      : _t('This photo belongs to {from} and is on: {pages}. Each photo belongs to exactly one month.', { from, pages }),
    buttons: [{ label: _t('Move to {month}, remove it there', { month: to }), value: 'move', primary: true }, { label: _t('Make a copy for {month}', { month: to }), value: 'copy' }, { label: _t('Cancel'), value: null }] });
  if (r === 'move') { clearPhotoFrom(id, other); ph.month = m; ph.src = _N('set by hand'); assignPhoto(slot, id); renderStrip(); }
  else if (r === 'copy') { const c = copyPhoto(id, m); assignPhoto(slot, c.id); }
}
async function moveToMonth(ids, m) {
  ids = ids.filter(id => S.photos[id] && S.photos[id].month !== m);
  if (!ids.length) return true;
  const conflicts = ids.filter(id => usedInOtherMonths(id, m).length);
  if (conflicts.length) {
    const pages = [...new Set(conflicts.flatMap(id => usedInOtherMonths(id, m)))];
    const many = conflicts.length > 1, list = pages.map(pageLabel).join(', ');
    const ok = await ask({ title: many ? _t('{n} photos are already on pages', { n: conflicts.length }) : _t('1 photo is already on pages'),
      text: many ? _t('Affected: {pages}. Moving them takes them out of their frames there.', { pages: list }) : _t('Affected: {pages}. Moving it takes it out of its frame there.', { pages: list }),
      buttons: [{ label: _t('Move and remove there'), value: true, primary: true }, { label: _t('Cancel'), value: false }] });
    if (!ok) return false;
    for (const id of conflicts) clearPhotoFrom(id, usedInOtherMonths(id, m));
  }
  for (const id of ids) { S.photos[id].month = m; S.photos[id].src = _N('set by hand'); }
  commit(); if (ui.view === 'photos') renderPhotos();
  const to = m < 0 ? _t('“No month”') : MONTHS[m];
  toast(_tn('Moved {n} photo to {to}.', 'Moved {n} photos to {to}.', ids.length, { to }));
  return true;
}

/* ---------- Shuffle: redesign a page ----------
   Each roll picks a different layout and other photos from the page's photo source (p.diceFrom: own month,
   another month, favourites or all), sets crops and puts the calendar grid in a calm spot. Favourites
   and high-resolution photos come up more often. Photos from another month then belong to the page's month;
   if a later roll drops them again, they return to their old month (ph.diceFrom). */
const diceSource = (p) => p.diceFrom ?? 'own';
function diceCandidates(p) {
  const src = diceSource(p), m = pageMonth(p.key), mine = new Set(visibleSlots(p).map(s => s.photo));
  const used = usage(), other = (id) => (used[id] || []).some(k => k !== p.key);
  return Object.values(S.photos).filter(ph => !ph.missing && ph.w * ph.h > 1.5e6 && (!other(ph.id) || mine.has(ph.id)) &&
    (src === 'own' ? (m == null ? ph.fav : ph.month === m) : src === 'fav' ? ph.fav : src === 'all' ? true : ph.month === +src));
}
// Weighted sampling without replacement
function pickWeighted(list, k, weight) {
  const pool = list.map(x => ({ x, w: weight(x) })), out = [];
  while (out.length < k && pool.length) {
    let r = Math.random() * pool.reduce((a, b) => a + b.w, 0), i = 0;
    while (i < pool.length - 1 && (r -= pool[i].w) > 0) i++;
    out.push(pool.splice(i, 1)[0].x);
  }
  return out;
}
async function dicePage() {
  const p = curPage(), m = pageMonth(p.key); if (!p || isIndex(p.key)) return;
  const cand = diceCandidates(p);
  if (!cand.length) { toast(_t('No free photos in the chosen source. Pick another one next to the dice.'), 6000); return; }
  const before = JSON.stringify([p.layout, visibleSlots(p).map(s => s.photo)]);
  const layouts = [...userLayouts(), ...LAYOUTS].filter(l => { const n = slotCount(l.id); return n >= 1 && n <= Math.min(cand.length, 9); });
  let plan = null;
  for (let tries = 0; tries < 12 && !plan; tries++) {
    // Two to four photos most often, one large photo and full grids less often
    const L = pickWeighted(layouts, 1, l => { const n = slotCount(l.id); return (n >= 2 && n <= 4 ? 3 : 1) * (l.id === p.layout ? .3 : 1); })[0];
    const photos = pickWeighted(cand, slotCount(L.id), ph => (ph.fav ? 3 : 1) * (ph.w * ph.h > 6e6 ? 1.5 : 1));
    if (photos.length < slotCount(L.id)) continue;
    if (JSON.stringify([L.id, photos.map(x => x.id)]) !== before || tries > 10) plan = { L, photos };
  }
  if (!plan) return;
  const was = new Set(visibleSlots(p).map(s => s.photo).filter(Boolean));
  for (const r of slotRects(p)) rememberCrop(p, r.i);
  p.layout = plan.L.id; delete p.ov; p.extra = []; p.slots = [];
  fillSlots(p);
  // largest frames first; for each frame the photo with the best-matching aspect ratio
  const rest = [...plan.photos], rects = slotRects(p).sort((a, b) => b.w * b.h - a.w * a.h);
  for (const r of rects) {
    rest.sort((a, b) => Math.abs(Math.log(a.w / a.h * r.h / r.w)) - Math.abs(Math.log(b.w / b.h * r.h / r.w)));
    const ph = rest.shift(); if (!ph) break;
    Object.assign(slotOf(p, r.i), { photo: ph.id, zoom: 1, cx: .5, cy: .5, rot: 0, fit: 'cover', lock: true });
    if (!recallCrop(p, r.i)) applyFaces(p, r.i);
  }
  // Month membership: photos from other months now belong here, dropped ones return
  if (m != null) {
    const now = new Set(plan.photos.map(x => x.id)), u = usage();
    for (const ph of plan.photos) if (ph.month !== m) { ph.diceFrom ??= ph.month; ph.month = m; ph.src = _N('set by hand'); }
    for (const id of was) { const ph = S.photos[id]; if (ph && !now.has(id) && ph.diceFrom != null && !u[id]) { ph.month = ph.diceFrom; delete ph.diceFrom; } }
  }
  ui.sel = null; ui.crop = null; ui.selBlock = null;
  if (m != null && calSettings(p).style !== 'off') { const s = await suggestPlacement(p.key, { tryStyles: false }); if (s) applyPlacement(p, s); }
  commit(); renderStage(); updateThumb(); renderPanelKeepScroll();
}

/* ---------- Moving or swapping months ----------
   A month moves with everything that belongs to it: pages (layout, photos, crops, calendar grid settings,
   top/bottom or photo B), extra photos and the month's photos (with the service also their month folder). When
   moving, the months in between shift by one; when swapping only the two change places. The calendar grid
   then shows the days, public holidays and birthdays of the new month by itself. */
function monthMap(from, to, swap) {
  const map = {};
  if (from === to) return map;
  if (swap) { map[from] = to; map[to] = from; return map; }
  map[from] = to;
  if (from > to) for (let m = to; m < from; m++) map[m] = m + 1; else for (let m = from + 1; m <= to; m++) map[m] = m - 1;
  return map;
}
// Each page of a month as "month | nth sheet of the month | role"; the upper role belongs to the sheet below
function monthViews() {
  const vm = viewMap(), nth = {}, seen = {}, out = {};
  for (const sh of sheetList()) if (sh.role === 'month') nth[sh.front] = seen[sh.month] = (seen[sh.month] ?? -1) + 1;
  for (const [k, v] of Object.entries(vm)) if (v.month != null) {
    const owner = v.part === 'upper' ? v.lower : (sheetOf(k) || {}).front;
    if (owner in nth) out[k] = `${v.month}|${nth[owner]}|${v.part}`;
  }
  return out;
}
function moveMonth(from, to, swap = false) {
  const map = monthMap(from, to, swap); if (!Object.keys(map).length) return;
  const before = monthViews(), old = { ...S.pages }, follow = {};
  // Sheets and photos get their new month; then each page goes where its month view now is
  const vc = S.doc.viewCal || {}, vcOld = { ...vc };
  for (const [a, b] of Object.entries(map)) { if (('m' + a) in vcOld) vc['m' + b] = vcOld['m' + a]; else delete vc['m' + b]; }
  for (const x of S.doc.extraSheets || []) if (x.month != null && map[x.month] != null) {
    if (x.after === 'm' + x.month) x.after = 'm' + map[x.month];
    x.month = map[x.month];
  }
  for (const ph of Object.values(S.photos)) if (ph.month >= 0 && map[ph.month] != null) { ph.month = map[ph.month]; ph.src = _N('set by hand'); }
  ensurePages();
  const at = Object.fromEntries(Object.entries(monthViews()).map(([k, sig]) => [sig, k]));
  for (const [k, sig] of Object.entries(before)) {
    const [m, i, part] = sig.split('|'), nk = at[`${map[m] ?? m}|${i}|${part}`];
    if (nk && nk !== k && old[k]) { S.pages[nk] = old[k]; old[k].key = nk; follow[k] = nk; }
  }
  if (follow[ui.page]) ui.page = follow[ui.page];
  ui.sel = null; ui.crop = null; ui.selBlock = null;
  commit(); renderAll();
  const a = MONTHS[from], b = MONTHS[to];
  if (swap) toast(_t('{a} and {b} swapped.', { a, b }), 5000);
  else toast(Math.abs(to - from) === 1 ? _t('{a} and {b} swapped.', { a, b }) : _t('{a} is now in {b}; {range} move one month {dir}.', { a, b, range: monthRange(from, to), dir: to < from ? _t('later') : _t('earlier') }), 6000);
}
// The months that shift when moving, as "July to October"
function monthRange(from, to) {
  const [lo, hi] = to < from ? [to, from - 1] : [from + 1, to];
  return lo === hi ? MONTHS[lo] : _t('{a} to {b}', { a: MONTHS[lo], b: MONTHS[hi] });
}
function monthMoveDialog(from) {
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.className = 'busy'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    const opts = MONTHS.map((n, i) => i === from ? '' : `<option value="${i}" ${i === (from + 11) % 12 ? 'selected' : ''}>${esc(n)}</option>`).join('');
    el.innerHTML = `<form class="card"><h2>${esc(_t('Move {month}', { month: MONTHS[from] }))}</h2>
      <div class="field"><label for="mmto">${esc(_t('New place'))}</label><select id="mmto">${opts}</select></div>
      <div class="mm-modes"><label class="check"><input type="radio" name="mmmode" value="move" checked><span>${esc(_t('Move: the months in between shift along'))}</span></label>
        <label class="check"><input type="radio" name="mmmode" value="swap"><span>${esc(_t('Swap: only these two months change places'))}</span></label></div>
      <p class="hint" id="mminfo"></p>
      <p class="hint">${esc(_t('The design, extra motifs and the photos of the month move along, with the local service also into the matching month folder. You can undo this.'))}</p>
      <div class="row"><button class="btn primary" type="submit">${esc(_t('Move'))}</button><button class="btn" type="button" data-cancel>${esc(_t('Cancel'))}</button></div></form>`;
    const sel = el.querySelector('#mmto'), info = el.querySelector('#mminfo'), ok = el.querySelector('[type="submit"]');
    const mode = () => el.querySelector('[name="mmmode"]:checked').value;
    const upd = () => {
      const to = +sel.value, swap = mode() === 'swap' || Math.abs(to - from) === 1;
      info.textContent = swap ? _t('{a} and {b} change places.', { a: MONTHS[from], b: MONTHS[to] })
        : _t('{a} moves to {b}; {range} move one month {dir}.', { a: MONTHS[from], b: MONTHS[to], range: monthRange(from, to), dir: to < from ? _t('later') : _t('earlier') });
      ok.textContent = mode() === 'swap' ? _t('Swap') : _t('Move');
    };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    const done = (v) => { document.removeEventListener('keydown', key, true); el.remove(); resolve(v); };
    el.addEventListener('change', upd);
    document.addEventListener('keydown', key, true);
    el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); done({ to: +sel.value, swap: mode() === 'swap' }); });
    el.querySelector('[data-cancel]').addEventListener('click', () => done(null));
    document.body.appendChild(el); upd(); sel.focus();
  });
}

// On a format change, freely placed frames move proportionally
function scaleBoxes(fx, fy) {
  if (fx === 1 && fy === 1) return;
  for (const p of Object.values(S.pages)) for (const sl of [...(p.slots || []), ...(p.extra || [])]) if (sl.box) {
    const b = sl.box; sl.box = { x: b.x * fx, y: b.y * fy, w: b.w * fx, h: b.h * fy };
  }
}

function birthdayInput(el) {
  const b = (S.doc.birthdays || []).find(x => x.id === el.dataset.bd); if (!b) return;
  b[el.dataset.f] = el.value;
  clearTimeout(birthdayInput._t); birthdayInput._t = setTimeout(() => { commit(); refresh(); }, 500);
}

/* ---------- Design the calendar automatically ----------
   For each month page without photos choose a layout matching the month's unused photos, fill the frames,
   fill empty frames on other pages and put the calendar grids in calm spots. Pages with photos stay. */
function layoutFor(photos, m) {
  const n = photos.length, land = photos.filter(p => p.w >= p.h).length;
  if (n >= 4) return ['bigL', 'top3', 'bigR', 'top2'][m % 4];
  if (n === 3) return ['bigL', 'top2', 'bigR'][m % 3];
  if (n === 2) return land === 2 ? 'rows2' : land === 0 ? 'cols2' : 'asym2';
  return 'full';
}
async function autoDesign() {
  const keys = pageKeys().filter(k => S.pages[k] && S.pages[k].layout !== 'index' && S.pages[k].layout !== 'blank');
  if (!Object.keys(S.photos).length) { toast(_t('Add photos first, then the app designs your calendar.')); setView('photos'); return; }
  if (facesReady()) {                                               // know the faces first, then the crops are right straight away
    const fb = busy(_t('Designing your calendar'), _t('Looking for faces …'));
    if (FACES.loading) await FACES.loading;
    await loadFaces(Object.keys(S.photos), fb); fb.close();
  }
  const used = new Set(Object.keys(usage()));
  let pages = 0, photos = 0;
  for (const k of keys) {
    const p = S.pages[k], m = pageMonth(k), has = visibleSlots(p).some(s => s.photo && S.photos[s.photo]);
    if (!has && m != null) {
      const free = Object.values(S.photos).filter(ph => ph.month === m && !used.has(ph.id) && ph.w * ph.h > 1.5e6);
      if (!free.length) continue;
      p.layout = layoutFor(free.slice(0, 4), m); delete p.ov; p.extra = [];
      p.slots = []; fillSlots(p); pages++;
    }
    photos += autoFill(k, used);
  }
  if (!photos && !pages) { toast(_t('All frames are already filled, or there are no unused photos left.')); return; }
  const bar = busy(_t('Designing your calendar'), _t('Calendar grids are looking for calm spots …'));
  const calKeys = keys.filter(k => pageMonth(k) != null && calSettings(S.pages[k]).style !== 'off');
  let i = 0;
  for (const k of calKeys) { const s = await suggestPlacement(k, { tryStyles: false }); if (s) applyPlacement(S.pages[k], s); bar.update(++i / calKeys.length); }
  bar.close();
  commit(); setView('design');
  const msg = pages
    ? _tn('Placed {n} photo on the pages ({pages} newly designed) and moved the calendar grids to calm spots.',
      'Placed {n} photos on the pages ({pages} newly designed) and moved the calendar grids to calm spots.', photos, { pages })
    : _tn('Placed {n} photo on the pages and moved the calendar grids to calm spots.',
      'Placed {n} photos on the pages and moved the calendar grids to calm spots.', photos);
  toast(msg, 6000, { label: _t('Undo'), fn: undo });
}

// Compare: while pressed, show the image without adjustments
const compareOff = () => { if (ui.adjCompare) { ui.adjCompare = false; renderEditor(); } };
document.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-hold="compare"]')) { ui.adjCompare = true; renderEditor(); } });
document.addEventListener('pointerup', compareOff);
document.addEventListener('pointercancel', compareOff);
document.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && e.target.closest && e.target.closest('[data-hold="compare"]') && !ui.adjCompare) { ui.adjCompare = true; renderEditor(); } });
document.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') compareOff(); });
