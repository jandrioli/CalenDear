/* ---------- Basics ---------- */
const MM = 72 / 25.4;
// Month and weekday names in the app language (for the printed calendar: monthNames(calLang()))
Object.defineProperty(globalThis, 'MONTHS', { get: () => monthNames(LANG) });
Object.defineProperty(globalThis, 'MONTHS_SHORT', { get: () => monthNamesShort(LANG) });
Object.defineProperty(globalThis, 'WD2', { get: () => weekdays2(LANG) });
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt1 = (v) => (Math.round(v * 10) / 10).toLocaleString(locale());
const sleep0 = () => new Promise(r => setTimeout(r, 0));
// Display names in tables: the source text stays, reading it returns the translation (getter, so that a
// language switch works without reloading and code in other files also gets the translation)
function localized(o, ...keys) {
  for (const k of keys) { const text = o[k]; Object.defineProperty(o, k, { get: () => _t(text), enumerable: true, configurable: true }); }
  return o;
}

const FORMATS = [
  { id: 'sq297', name: _N('Square'), sub: _N('29.7 × 29.7 cm'), w: 297, h: 297 },
  { id: 'a3l', name: _N('A3 landscape'), sub: _N('42 × 29.7 cm'), w: 420, h: 297 },
  { id: 'sq30', name: _N('Square'), sub: _N('30 × 30 cm'), w: 300, h: 300 },
  { id: 'sq21', name: _N('Square'), sub: _N('21 × 21 cm'), w: 210, h: 210 },
  { id: 'a4l', name: _N('A4 landscape'), sub: _N('29.7 × 21 cm'), w: 297, h: 210 },
  { id: 'a3p', name: _N('A3 portrait'), sub: _N('29.7 × 42 cm'), w: 297, h: 420 },
  { id: 'custom', name: _N('Custom'), sub: _N('Any size'), w: 0, h: 0 },
].map(f => localized(f, 'name', 'sub'));

// Print colours: CMYK for the PDF, RGB only as a screen approximation
const COLORS = {
  white:  { name: _N('White'),        cmyk: [0, 0, 0, 0],        rgb: '#ffffff' },
  black:  { name: _N('Black'),     cmyk: [0, 0, 0, 1],        rgb: '#1d1d1b' },
  gray:   { name: _N('Gray'),        cmyk: [0, 0, 0, .6],       rgb: '#878787' },
  red:    { name: _N('Red'),         cmyk: [0, .9, .85, 0],     rgb: '#e2312f' },
  navy:   { name: _N('Navy'),   cmyk: [1, .7, 0, .45],     rgb: '#1b3a5e' },
  forest: { name: _N('Forest green'),  cmyk: [.8, .2, .9, .45],   rgb: '#2e5a2e' },
  ochre:  { name: _N('Ochre'),       cmyk: [0, .35, .9, .1],    rgb: '#e0a11b' },
  sand:   { name: _N('Sand'),        cmyk: [0, .06, .18, .06],  rgb: '#f0e6d2' },
  rich:   { name: _N('Rich black'), cmyk: [.5, .4, .4, 1],     rgb: '#0e0e0e' },
};
for (const c of Object.values(COLORS)) localized(c, 'name');
const TEXT_COLORS = ['black', 'white', 'gray', 'navy', 'forest', 'red', 'ochre'];
const BG_COLORS = ['white', 'sand', 'gray', 'navy', 'forest', 'rich'];

const REGIONS = [
  ['none', _N('No public holidays')], ['DE', _N('Nationwide only')], ['BW', _N('Baden-Württemberg')], ['BY', _N('Bavaria')], ['BE', _N('Berlin')],
  ['BB', _N('Brandenburg')], ['HB', _N('Bremen')], ['HH', _N('Hamburg')], ['HE', _N('Hesse')], ['MV', _N('Mecklenburg-Western Pomerania')],
  ['NI', _N('Lower Saxony')], ['NW', _N('North Rhine-Westphalia')], ['RP', _N('Rhineland-Palatinate')], ['SL', _N('Saarland')], ['SN', _N('Saxony')],
  ['ST', _N('Saxony-Anhalt')], ['SH', _N('Schleswig-Holstein')], ['TH', _N('Thuringia')],
].map(r => localized(r, 1));

function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
const _holCache = {};
function holidays(year, region) {
  const key = year + region;
  if (_holCache[key]) return _holCache[key];
  const map = new Map();
  if (region !== 'none') {
    const E = easter(year);
    const add = (d, name, regions) => { if (!regions || regions.includes(region)) map.set(`${d.getMonth()}-${d.getDate()}`, name); };
    const D = (m, d) => new Date(year, m, d);
    const R = (n) => new Date(E.getFullYear(), E.getMonth(), E.getDate() + n);
    add(D(0, 1), _N('New Year\'s Day'));
    add(D(0, 6), _N('Epiphany'), ['BW', 'BY', 'ST']);
    add(D(2, 8), _N('International Women\'s Day'), ['BE', 'MV']);
    add(R(-2), _N('Good Friday'));
    add(R(1), _N('Easter Monday'));
    add(D(4, 1), _N('Labor Day'));
    add(R(39), _N('Ascension Day'));
    add(R(50), _N('Whit Monday'));
    add(R(60), _N('Corpus Christi'), ['BW', 'BY', 'HE', 'NW', 'RP', 'SL']);
    add(D(7, 15), _N('Assumption Day'), ['SL']);
    add(D(8, 20), _N('World Children\'s Day'), ['TH']);
    add(D(9, 3), _N('German Unity Day'));
    add(D(9, 31), _N('Reformation Day'), ['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH']);
    add(D(10, 1), _N('All Saints\' Day'), ['BW', 'BY', 'NW', 'RP', 'SL']);
    const n22 = D(10, 22); add(new Date(year, 10, 22 - ((n22.getDay() + 4) % 7)), _N('Day of Repentance and Prayer'), ['SN']);
    add(D(11, 25), _N('Christmas Day'));
    add(D(11, 26), _N('Boxing Day'));
  }
  return (_holCache[key] = map);
}
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();

/* ---------- Page layouts (normalised to the image area, x y w h) ---------- */
// Grid with c columns and r rows, row by row from the top left
const gridSlots = (c, r) => Array.from({ length: c * r }, (_, i) => [(i % c) / c, Math.floor(i / c) / r, 1 / c, 1 / r]);
const LAYOUTS = [
  { id: 'full',    name: _N('Full page'),                slots: [[0, 0, 1, 1]] },
  { id: 'band',    name: _N('Photo + strip below'),     slots: [[0, 0, 1, .8]] },
  { id: 'side',    name: _N('Photo + column right'),    slots: [[0, 0, .76, 1]] },
  { id: 'cols2',   name: _N('Two side by side'),      slots: [[0, 0, .5, 1], [.5, 0, .5, 1]] },
  { id: 'rows2',   name: _N('Two stacked'),       slots: [[0, 0, 1, .5], [0, .5, 1, .5]] },
  { id: 'asym2',   name: _N('One third, two thirds'), slots: [[0, 0, .36, 1], [.36, 0, .64, 1]] },
  { id: 'bigL',    name: _N('Large left, two right'), slots: [[0, 0, .62, 1], [.62, 0, .38, .5], [.62, .5, .38, .5]] },
  { id: 'bigR',    name: _N('Two left, large right'), slots: [[0, 0, .38, .5], [0, .5, .38, .5], [.38, 0, .62, 1]] },
  { id: 'top2',    name: _N('Large top, two below'),   slots: [[0, 0, 1, .62], [0, .62, .5, .38], [.5, .62, .5, .38]] },
  { id: 'cols3',   name: _N('Three columns'),            slots: [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]] },
  { id: 'top3',    name: _N('Large top, three below'),   slots: [[0, 0, 1, .64], [0, .64, 1 / 3, .36], [1 / 3, .64, 1 / 3, .36], [2 / 3, .64, 1 / 3, .36]] },
  { id: 'grid4',   name: _N('Grid of four'),          slots: [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]] },
  // Many frames to thin out: when one is deleted, its neighbours close the gap (closeGap in a6_editor.js)
  { id: 'top4',    name: _N('Large top, four below'),   slots: [[0, 0, 1, .6], [0, .6, .25, .4], [.25, .6, .25, .4], [.5, .6, .25, .4], [.75, .6, .25, .4]] },
  { id: 'bigL4',   name: _N('Large left, four right'), slots: [[0, 0, .5, 1], [.5, 0, .25, .5], [.75, 0, .25, .5], [.5, .5, .25, .5], [.75, .5, .25, .5]] },
  { id: 'mosaic6', name: _N('Mosaic of six'),        slots: [[0, 0, 2 / 3, 2 / 3], [2 / 3, 0, 1 / 3, 1 / 3], [2 / 3, 1 / 3, 1 / 3, 1 / 3], [0, 2 / 3, 1 / 3, 1 / 3], [1 / 3, 2 / 3, 1 / 3, 1 / 3], [2 / 3, 2 / 3, 1 / 3, 1 / 3]] },
  { id: 'grid6',   name: _N('Grid of six'),         slots: gridSlots(3, 2) },
  { id: 'grid8',   name: _N('Grid of eight'),          slots: gridSlots(4, 2) },
  { id: 'grid9',   name: _N('Grid of nine'),          slots: gridSlots(3, 3) },
  { id: 'grid12',  name: _N('Grid of twelve'),         slots: gridSlots(4, 3) },
  { id: 'fullin',  name: _N('Full page + inset'),     slots: [[0, 0, 1, 1]], ov: [[.06, .5, .34, .38]] },
  { id: 'cols2in', name: _N('Two + inset'),         slots: [[0, 0, .5, 1], [.5, 0, .5, 1]], ov: [[.34, .27, .32, .42]] },
  { id: 'rows2in', name: _N('Stacked + inset'), slots: [[0, 0, 1, .5], [0, .5, 1, .5]], ov: [[.6, .28, .32, .44]] },
  { id: 'blank',   name: _N('Blank page'),             slots: [] },
].map(l => localized(l, 'name'));
// The project's own layouts (S.doc.layouts), same structure as LAYOUTS. Deleted ones still used on pages are kept
// with gone: true so those pages keep their frames; they are missing from the selection.
const userLayouts = () => (S.doc.layouts || []).filter(l => !l.gone);
const layoutById = (id) => LAYOUTS.find(l => l.id === id) || (S.doc.layouts || []).find(l => l.id === id) || LAYOUTS[0];
const isUserLayout = (id) => (S.doc.layouts || []).some(l => l.id === id && !l.gone);
const slotCount = (id) => { const l = layoutById(id); return l.slots.length + (l.ov ? l.ov.length : 0); };

/* ---------- State ---------- */
function defaultDoc() {
  return {
    calLang: LANG,   // language of the printed calendar; new projects print in the app language
    year: new Date().getFullYear() + 1, format: 'sq297', w: 297, h: 297,
    bleed: 3, gap: 3, margin: 0, ovBorder: 3, bg: 'white',
    cover: true, index: true, duplex: false, viewMode: 'opened', viewCal: {}, extraSheets: [], backRotate: false, region: lastRegion(), cropMarks: false,
    bind: { type: 'wire31', cut: true, cutW: 40, cutD: 8, p: 8.47, hw: 4, hh: 3.2, cy: 5.5 },
    cal: { style: 'h', color: 'black', hi: 'red', panel: 'none', opacity: .85, size: 1, names: true, school: false, kw: false, bd: 'dot',
           design: 'classic', title: 'classic', wd: 2, weeks: 'gap', num: 'regular', width: 'auto',
           def: { h: { ax: .5, ay: .955 }, v: { ax: .965, ay: .5 }, g: { ax: .95, ay: .95 }, w: { ax: .5, ay: .95 } } },
    birthdays: [], indexBirthdays: true,
    indexTitle: _t('The year in photos'), indexMode: 'photos', indexThumbs: true, indexNums: true, indexText: '',
    dpi: 300, quality: 90,
    fonts: { head: null, text: null },   // null = Jost; otherwise { id, family, files: { regular, bold } } (b8_fonts.js)
  };
}
// Fill a saved state with the defaults, also one level deeper (older or hand-edited projects
// that lack e.g. doc.cal.def or doc.fonts)
function withDefaults(doc, base = defaultDoc()) {
  const out = { ...base, ...(doc || {}) };
  for (const k of ['cal', 'bind', 'fonts']) out[k] = { ...base[k], ...((doc || {})[k] || {}) };
  out.cal.def = { ...base.cal.def, ...(((doc || {}).cal || {}).def || {}) };
  return out;
}
// The last chosen region also applies to new projects
function lastRegion() { try { return localStorage.getItem('cd-region') || 'DE'; } catch (e) { return 'DE'; } }
let S = { doc: defaultDoc(), pages: {}, photos: {}, demo: false };
const RT = { thumb: {}, prev: {}, file: {} };     // runtime: image URLs and original files
const ui = {
  view: 'design', page: 'm0', sel: null, crop: null, selBlock: null, viewZoom: 1, tab: 'layout', armed: null, swapFrom: null, pool: null,
  showBleed: true, showBind: true, showGuides: true, showPartner: true, ltMode: 'views', photoSel: new Set(), photoFocus: null, banner: true,
};

/* ---------- Sheets, printed pages and month views ----------
   A sheet is a physical sheet of paper: front side and, with duplex printing, back side.
   A month view is what is visible when the calendar hangs on the wall. How back sides are used (doc.viewMode):
     'opened'      – flipped open: back of the previous sheet on top, front of the month below;
                     one calendar grid for both together (doc.viewCal[m]: 'lower' or 'upper')
     'alternative' – front and back are two photos for the same month, each with a calendar grid
     'free'        – back sides are extra photo pages without a calendar grid
   Extra sheets (doc.extraSheets): another photo for a month or a free sheet, inserted after a sheet. */
const viewModeOf = (doc = S.doc) => doc.duplex ? (doc.viewMode || 'opened') : 'single';
function sheetList(doc = S.doc) {
  const out = [], extras = doc.extraSheets || [];
  const push = (sh) => {
    out.push(sh);
    for (const x of extras.filter(x => x.after === sh.id)) push({ id: x.id, role: x.month != null ? 'month' : 'blank', month: x.month ?? null, front: x.id, extra: true });
  };
  if (doc.cover || viewModeOf(doc) === 'opened') push({ id: 'cover', role: 'cover', month: null, front: 'cover' });
  for (let m = 0; m < 12; m++) push({ id: 'm' + m, role: 'month', month: m, front: 'm' + m });
  if (doc.duplex) for (const sh of out) sh.back = sh.front + '-b';
  return out;
}
// All sheets including the index (its length depends on the content)
function allSheets(doc = S.doc) {
  const sh = sheetList(doc);
  if (doc.index) {
    const n = indexLayout().length;
    for (let i = 1; i <= n; i++) { const k = i === 1 ? 'index' : 'index-' + i; sh.push({ id: k, role: 'index', month: null, front: k, back: doc.duplex ? k + '-b' : undefined }); }
  }
  return sh;
}
const sideKeys = (sheets) => sheets.flatMap(s => s.back ? [s.front, s.back] : [s.front]);
// Pages without the index; the index depends on which pages exist
function baseKeys(doc = S.doc) { return sideKeys(sheetList(doc)); }
function pageKeys(doc = S.doc) {
  const keys = sideKeys(allSheets(doc));
  for (const k of keys) if (!S.pages[k]) S.pages[k] = fillSlots(newPage(k));   // e.g. a newly needed index page
  return keys;
}
const isIndex = (key) => /^index(-\d+)?$/.test(key);
const indexNo = (key) => key === 'index' ? 1 : +key.split('-')[1];
const isBack = (key) => key.endsWith('-b');
const sheetOf = (key) => allSheets().find(s => s.front === key || s.back === key);

// Role of each page in its month view: month, part, cal (carries the calendar grid by default)
function viewMap(doc = S.doc) {
  const map = {}, sheets = sheetList(doc), mode = viewModeOf(doc);
  sheets.forEach((sh, i) => {
    if (sh.role !== 'month') map[sh.front] = { month: null, part: sh.role };
    else if (mode === 'opened') map[sh.front] = { month: sh.month, part: 'lower', cal: (doc.viewCal || {})[sh.id] !== 'upper' };
    else map[sh.front] = { month: sh.month, part: sh.extra ? 'more' : 'front', cal: true };
    if (!sh.back) return;
    const next = sheets[i + 1];
    if (mode === 'opened' && next && next.role === 'month') map[sh.back] = { month: next.month, part: 'upper', cal: (doc.viewCal || {})[next.id] === 'upper', lower: next.front };
    else if (mode === 'alternative' && sh.role === 'month') map[sh.back] = { month: sh.month, part: 'altB', cal: true };
    else map[sh.back] = { month: mode === 'free' ? sh.month : null, part: 'back' };
  });
  return map;
}
const viewOf = (key) => viewMap()[key] || { month: null, part: isIndex(key) ? 'index' : 'back' };
function pageMonth(key) { return viewOf(key).month ?? null; }
// Partner page in the opened view (top ↔ bottom)
function partnerOf(key) {
  const v = viewOf(key);
  if (v.part === 'upper') return v.lower;
  if (v.part === 'lower') { const m = viewMap(); return Object.keys(m).find(k => m[k].part === 'upper' && m[k].lower === key) || null; }
  return null;
}
// Label of a page; pageLabel for the app, pageLabelCal for print (index)
function pageLabelIn(key, lang, print = false) {
  const _tl = (s, vars) => translate(lang, s, vars);
  if (isIndex(key)) return indexNo(key) > 1 ? _tl('Photo index {n}', { n: indexNo(key) }) : _tl('Photo index');
  if (isBack(key) && isIndex(key.slice(0, -2))) { const n = indexNo(key.slice(0, -2)); return n > 1 ? _tl('Back of photo index {n}', { n }) : _tl('Back of photo index'); }
  const v = viewOf(key), m = v.month != null ? monthNames(lang)[v.month] : '';
  switch (v.part) {
    case 'cover': return _tl('Cover');
    case 'blank': return _tl('Free sheet');
    case 'lower': return _tl('{m}, bottom', { m });
    case 'upper': return _tl('{m}, top', { m });
    case 'more': return _tl('{m}, extra photo', { m });
    case 'altB': return altLabel(m, 1, lang, print);
    case 'front': return viewModeOf() === 'alternative' ? altLabel(m, 0, lang, print) : m;
    default: return _tl('Back of {page}', { page: pageLabelIn(key.slice(0, -2), lang) });
  }
}
function pageLabel(key) { return pageLabelIn(key, LANG); }
function pageLabelCal(key) { return pageLabelIn(key, calLang(), true); }
/* Two photos per month: "January, photo A". For print (index) the suffix is customisable (doc.indexAltA/B):
   custom text follows after a space ("January A"), or directly if it starts with punctuation ("January, beach");
   empty leaves just the month. Unset or with the default word it stays "January, photo A". */
const ALT_WORD = [_N('Photo A'), _N('Photo B')];
function altLabel(m, b, lang, print) {
  const _tl = (s, vars) => translate(lang, s, vars), own = print ? S.doc[b ? 'indexAltB' : 'indexAltA'] : null;
  if (own == null || own.trim() === _tl(ALT_WORD[b])) return b ? _tl('{m}, photo B', { m }) : _tl('{m}, photo A', { m });
  const v = own.trim();
  return !v ? m : /^[,.;:]/.test(v) ? m + v : m + ' ' + v;
}
function pageShort(key) {
  if (isIndex(key)) return indexNo(key) > 1 ? _t('Index {n}', { n: indexNo(key) }) : _tp('abbreviation', 'Index');
  if (isBack(key) && isIndex(key.slice(0, -2))) return _t('Index back');
  const v = viewOf(key), mn = v.month != null ? MONTHS_SHORT[v.month] : '';
  switch (v.part) {
    case 'cover': return _t('Title');
    case 'blank': return _t('Free');
    case 'lower': return `${mn} ↓`;
    case 'upper': return `${mn} ↑`;
    case 'more': return `${mn} +`;
    case 'altB': return `${mn} B`;
    case 'front': return viewModeOf() === 'alternative' ? `${mn} A` : mn;
    default: return _t('{page} back', { page: pageShort(key.slice(0, -2)) });
  }
}
// A frame: photo with crop (zoom, cx/cy = image point at the frame centre, rot = image rotation, fit).
// Optional: box (own position in mm, the layout no longer applies), z (layer), border (in mm), hidden.
function newSlot() { return { photo: null, zoom: 1, cx: .5, cy: .5, rot: 0, fit: 'cover', lock: true }; }
/* Photos fill their frame by default (checkbox "Always fill the frame"). In 1.5/1.6 free zoom was the default;
   photos from that time that fill their frame anyway (zoom 100 % or more) get the checkbox back once.
   Photos deliberately zoomed out and "Show whole" stay as they are. */
function migrateFill() {
  if (S.doc.fillLocked) return;
  const fix = (s) => { if (s && s.lock === false && (s.zoom || 1) >= 1 && s.fit !== 'contain') s.lock = true; };
  for (const p of Object.values(S.pages)) for (const s of [...(p.slots || []), ...(p.extra || [])]) fix(s);
  for (const m of Object.values(S.doc.crops || {})) fix(m);
  S.doc.fillLocked = true;
}
// Layout frames have numbers as keys, extra frames a fixed ID
const keyOf = (v) => /^\d+$/.test(String(v)) ? +v : String(v);
function slotOf(p, key) { return typeof key === 'number' ? p.slots[key] : (p.extra || []).find(s => s.id === key); }
// Layout of the photo frames; index pages only have one if a background layout is chosen (bgLayout)
const slotLayout = (p) => p.layout === 'index' ? (p.bgLayout || null) : p.layout;
function fillSlots(p) { const l = slotLayout(p); if (l) while (p.slots.length < slotCount(l)) p.slots.push(newSlot()); return p; }
function newPage(key) {
  const p = { key, layout: 'full', slots: [], ov: {}, cal: {} };
  if (isIndex(key)) {
    p.layout = 'index';
    const first = S.pages.index;                      // further index pages take over the background of the first
    if (key !== 'index' && first && first.bgLayout) { p.bgLayout = first.bgLayout; p.veil = { ...first.veil }; }
  }
  if (isBack(key) && isIndex(key.slice(0, -2))) p.layout = 'blank';   // back of the index stays empty at first
  // Title on a light panel: readable on a photo and on blank paper
  if (key === 'cover') p.title = { text: _t('Family Calendar'), sub: String(S.doc.year), color: 'navy', size: 1, panel: 'light', opacity: .85, ax: .08, ay: .9 };
  return p;
}
function ensurePages() {
  for (const k of baseKeys()) if (!S.pages[k]) S.pages[k] = newPage(k);
  for (const k of pageKeys()) if (!S.pages[k]) S.pages[k] = newPage(k);
  for (const k of Object.keys(S.pages)) {
    fillSlots(S.pages[k]);
  }
  if (!pageKeys().includes(ui.page)) ui.page = pageKeys()[0];
}
const curPage = () => S.pages[ui.page];
function visibleSlots(p) { const l = slotLayout(p); return !l ? [] : p.slots.slice(0, slotCount(l)).filter(s => !s.hidden).concat(p.extra || []); }
function usage() {
  const u = {};
  for (const k of pageKeys()) visibleSlots(S.pages[k]).forEach(s => { if (s.photo) (u[s.photo] ||= []).push(k); });
  return u;
}
// Calendar grid: project default, off if the page carries none in its view, then the page's values
function calSettings(p) {
  const base = { ...S.doc.cal };
  if (!viewOf(p.key).cal) base.style = 'off';
  return { ...base, ...(p.cal || {}) };
}
// Copies share the image data with the original
const blobId = (ph) => ph.copyOf || ph.id;

/* ---------- History (undo) ---------- */
const hist = { past: [], future: [], last: null };
const snap = () => JSON.stringify({ doc: S.doc, pages: S.pages, photos: S.photos, demo: S.demo });
function commit() {
  if (viewOnly()) { refuseEdit(); return; }   // view only: revert the change instead of saving
  ensurePages();          // e.g. new index pages
  const now = snap();
  if (now === hist.last) return;
  if (hist.last) { hist.past.push(hist.last); if (hist.past.length > 80) hist.past.shift(); }
  hist.future = []; hist.last = now;
  scheduleSave(); updateUndo();
}
// Below this resolution the app warns (wall calendars are viewed from some distance)
const DPI_WARN = 150, DPI_BAD = 100;
// "2026-03-14" as a local calendar day, not midnight UTC (otherwise a day early west of UTC)
const localDate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? new Date(+m[1], m[2] - 1, +m[3]) : new Date(s); };
function restore(json) {
  const o = JSON.parse(json);
  S.doc = o.doc; S.pages = o.pages; S.demo = o.demo;
  for (const id in o.photos) if (RT.thumb[id] || o.photos[id].demo != null) S.photos[id] = o.photos[id];
  for (const id in S.photos) if (!o.photos[id]) delete S.photos[id];
  for (const id of [...ui.photoSel]) if (!S.photos[id]) ui.photoSel.delete(id);   // selection without the undone photos
  ensurePages(); ui.sel = null; ui.crop = null; ui.selBlock = null;
}
// Make undo visible: jump to the affected page and say what happened
function changedWhere(aJson, bJson) {
  const a = JSON.parse(aJson), b = JSON.parse(bJson);
  for (const k of pageKeys()) if (JSON.stringify(a.pages[k]) !== JSON.stringify(b.pages[k])) return { page: k };
  if (JSON.stringify(a.photos) !== JSON.stringify(b.photos)) return { photos: true };
  return { doc: true };
}
function travel(dir) {
  if (viewOnly()) { viewOnlyHint(); return; }
  const from = dir < 0 ? hist.past : hist.future, to = dir < 0 ? hist.future : hist.past;
  if (!from.length) return;
  const before = hist.last; to.push(before); hist.last = from.pop();
  restore(hist.last);
  const w = changedWhere(before, hist.last), back = dir < 0;
  if (w.page && pageKeys().includes(w.page)) {
    if (ui.view !== 'design' && ui.view !== 'photos') ui.view = 'design';
    if (ui.view === 'design') ui.page = w.page;
    toast(back ? _t('Undone: {page}', { page: pageLabel(w.page) }) : _t('Redone: {page}', { page: pageLabel(w.page) }));
  } else if (w.photos) toast(back ? _t('Undone: photos') : _t('Redone: photos'));
  else toast(back ? _t('Undone: settings') : _t('Redone: settings'));
  renderAll(); scheduleSave(); updateUndo();
}
function undo() { travel(-1); }
function redo() { travel(1); }
function updateUndo() {
  const u = $('#undo'), r = $('#redo');
  if (u) u.disabled = !hist.past.length || viewOnly();
  if (r) r.disabled = !hist.future.length || viewOnly();
}

/* ---------- Saving in the browser (IndexedDB) ---------- */
const DB = {
  db: null,
  async open() {
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open('calendear', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('blobs'); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    } catch (e) { this.db = null; }
  },
  tx(store, mode, fn) {
    if (!this.db) return Promise.resolve(null);
    return new Promise((res) => {
      try {
        const t = this.db.transaction(store, mode), st = t.objectStore(store), r = fn(st);
        t.oncomplete = () => res(r && 'result' in r ? r.result : null);
        t.onerror = t.onabort = () => res(null);
      } catch (e) { res(null); }
    });
  },
  get(store, key) { return this.tx(store, 'readonly', st => st.get(key)); },
  // Like get, but a failed read rejects instead of looking like "nothing stored"
  read(store, key) {
    if (!this.db) return Promise.resolve(null);
    return new Promise((res, rej) => {
      try {
        const t = this.db.transaction(store, 'readonly'), r = t.objectStore(store).get(key);
        t.oncomplete = () => res(r.result ?? null);
        t.onerror = t.onabort = () => rej(t.error);
      } catch (e) { rej(e); }
    });
  },
  put(store, key, val) { return this.tx(store, 'readwrite', st => st.put(val, key)); },
  del(store, key) { return this.tx(store, 'readwrite', st => st.delete(key)); },
  keys(store) { return this.tx(store, 'readonly', st => st.getAllKeys()); },
};
let saveTimer = null;
let savedRev = null;       // stamp of the stored state this tab is based on
let saveBlocked = false;   // the stored project must not be overwritten by this window
function blockSaving(text) {
  saveBlocked = true; clearTimeout(saveTimer);
  const s = $('#saveState'); if (s) s.textContent = _t('Can\'t save');
  ask({ title: _t('Can\'t save'), text, buttons: [{ label: _t('Reload'), value: true, primary: true }, { label: _t('Cancel'), value: false }] })
    .then(v => { if (v) location.reload(); });
}
function scheduleSave() {
  if (SVC.on) { scheduleServiceSave(); return; }      // project folder via the local service
  clearTimeout(saveTimer);
  if (saveBlocked) return;
  const s = $('#saveState'); if (s) s.textContent = _t('Unsaved …');
  saveTimer = setTimeout(async () => {
    if ((await DB.get('kv', 'rev') ?? null) !== savedRev) {   // another tab saved since we last did
      blockSaving(_t('This project was changed in another tab. Reload the page to continue; further changes here aren’t saved.'));
      return;
    }
    savedRev = uid(); DB.put('kv', 'rev', savedRev);
    const ok = await DB.put('kv', 'state', snap());    // null if the write failed
    // The last steps survive a reload so undo still works afterwards
    await DB.put('kv', 'hist', JSON.stringify(hist.past.slice(-15)));
    try { localStorage.setItem('cd-page', ui.page); } catch (e) { /* ignore */ }
    if (s) s.textContent = ok !== null ? _t('Saved in browser') : _t('Can\'t save');
    if (ok === null) toast(_t('Can\'t save'), 8000);
    return ok;
  }, 700);
}
