/* ---------- Geometrie (alles in mm, Ursprung = Endformat oben links) ---------- */
// Rahmen der Vorlage; Abstand der Seite (falls gesetzt) oder der globale
function templateRects(p, doc) {
  const L = layoutById(slotLayout(p)), W = doc.w, H = doc.h, b = doc.bleed, m = doc.margin, g = p.gap ?? doc.gap;
  const cw = W - 2 * m, ch = H - 2 * m, X = (u) => m + u * cw, Y = (v) => m + v * ch, e = 1e-6;
  const out = [];
  L.slots.forEach(([x, y, w, h], i) => {
    const x0 = x < e ? (m > 0 ? m : -b) : X(x) + g / 2;
    const x1 = x + w > 1 - e ? (m > 0 ? W - m : W + b) : X(x + w) - g / 2;
    const y0 = y < e ? (m > 0 ? m : -b) : Y(y) + g / 2;
    const y1 = y + h > 1 - e ? (m > 0 ? H - m : H + b) : Y(y + h) - g / 2;
    out.push({ i, x: x0, y: y0, w: x1 - x0, h: y1 - y0, overlay: false });
  });
  (L.ov || []).forEach(([x, y, w, h], j) => {
    const i = L.slots.length + j, o = (p.ov || {})[i] || {}, s = o.s ?? 1;
    out.push({ i, x: X(o.x ?? x), y: Y(o.y ?? y), w: w * cw * s, h: h * ch * s, overlay: true });
  });
  return out;
}
// Alle sichtbaren Rahmen einer Seite, nach Ebene sortiert (unten zuerst)
function slotRects(p, doc = S.doc) {
  if (!slotLayout(p)) return [];
  const out = [];
  for (const r of templateRects(p, doc)) {
    const sl = p.slots[r.i] || {};
    if (sl.hidden) continue;
    out.push({ ...r, ...(sl.box || {}), custom: !!sl.box, border: sl.border ?? (r.overlay ? doc.ovBorder : 0), z: sl.z ?? (r.overlay ? 50 + r.i : r.i) });
  }
  (p.extra || []).forEach((sl, j) => out.push({ i: sl.id, ...sl.box, overlay: true, extra: true, custom: true, border: sl.border ?? doc.ovBorder, z: sl.z ?? 100 + j }));
  // Der Rand (in Hintergrundfarbe) trennt einen Einleger vom Foto darunter. Liegt ein Rahmen auf keinem anderen,
  // wirkt er nicht: Sonst deckte er neben einem Nachbarn dessen Foto ab und der Abstand wirkte größer als eingestellt.
  for (const r of out) {
    r.ownBorder = r.border;
    if (r.border > 0 && !out.some(o => { const x = o !== r && intersect(o, r); return x && x.w * x.h > 1; })) r.border = 0;
  }
  return out.sort((a, b) => a.z - b.z);
}
const rectOf = (p, key) => slotRects(p).find(r => r.i === key);
// Rahmen, die die Fläche aufteilen (keine Einleger): Vorlagenrahmen und freie Rahmen ohne Rand, etwa aus „Teilen“
const isTile = (r) => !r.overlay || (r.extra && !r.border);
// Lage des Fotos im Rahmen. 100 % heißt bei Füllen (cover): das gedrehte Foto deckt den Rahmen ab, bei Ganz zeigen
// (contain): das Foto passt hinein. Ohne sl.lock lässt es sich frei zoomen (auch kleiner) und verschieben, solange
// die Rahmenmitte auf dem Foto liegt. Mit sl.lock bleibt der Rahmen gefüllt bzw. das Foto ganz zu sehen.
function placeImage(r, ph, sl) {
  const rot = sl.rot || 0, th = rot * Math.PI / 180, c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
  const bw = r.w * c + r.h * s, bh = r.w * s + r.h * c;   // Rahmen, gesehen im Koordinatensystem des Fotos
  const contain = sl.fit === 'contain';
  const k = (contain ? Math.min(r.w / ph.w, r.h / ph.h) : Math.max(bw / ph.w, bh / ph.h)) * (sl.zoom || 1);
  const dw = ph.w * k, dh = ph.h * k;
  let cx = sl.cx ?? .5, cy = sl.cy ?? .5;
  if (!sl.lock) { cx = clamp(cx, 0, 1); cy = clamp(cy, 0, 1); }
  else if (contain) { const ex = Math.min(.5, r.w / 2 / dw), ey = Math.min(.5, r.h / 2 / dh); cx = clamp(cx, 1 - ex, ex); cy = clamp(cy, 1 - ey, ey); }
  else { const ex = Math.min(.5, bw / 2 / dw), ey = Math.min(.5, bh / 2 / dh); cx = clamp(cx, ex, 1 - ex); cy = clamp(cy, ey, 1 - ey); }
  const fx = r.x + r.w / 2, fy = r.y + r.h / 2;
  return { x: fx - cx * dw, y: fy - cy * dh, w: dw, h: dh, fx, fy, cx, cy, rot };
}
// effektive Auflösung eines Fotos im Rahmen
const dpiOf = (ph, place) => ph.w / (place.w / 25.4);

/* ---------- Text ---------- */
const T = (x, y, text, font, size, fill, anchor = 'start') => ({ t: 'text', x, y, text, font, size, fill, anchor });
function wrap(text, font, size, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (textWidth(t, font, size) <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

/* ---------- Kalendarium ---------- */
/* Tagesinformationen für das Kalendarium: Feiertag, Schulferien, Geburtstage */
function isoWeek(y, m, d) {
  const t = new Date(Date.UTC(y, m, d)), day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
const ymd = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
// Schulferien eines Monats: Tage und zusammenhängende Abschnitte (für die Namenszeile)
function schoolMonth(year, m) {
  const list = (typeof SCHOOL_HOLIDAYS !== 'undefined' && SCHOOL_HOLIDAYS[S.doc.region]) || [], days = new Map(), ranges = [];
  const first = ymd(year, m, 1), last = ymd(year, m, daysIn(year, m));
  for (const [a, b, name] of list) {
    if (b < first || a > last) continue;
    const from = a < first ? 1 : +a.slice(8), to = b > last ? daysIn(year, m) : +b.slice(8);
    for (let d = from; d <= to; d++) days.set(d, name);
    ranges.push(from === to ? _tc('{d}. {name}', { d: from, name: _tc(name) }) : _tc('{a}.–{b}. {name}', { a: from, b: to, name: _tc(name) }));
  }
  return { days, ranges };
}
const hasSchoolData = () => typeof SCHOOL_HOLIDAYS !== 'undefined' && !!SCHOOL_HOLIDAYS[S.doc.region];
function birthdaysOf(year, m) {
  const map = new Map();
  for (const b of S.doc.birthdays || []) {
    if (!b.name || +b.m !== m + 1 || !(+b.d >= 1)) continue;
    let d = +b.d; if (d > daysIn(year, m)) d = daysIn(year, m);        // 29. Februar in Nicht-Schaltjahren am 28.
    const age = b.y ? year - +b.y : null;
    (map.get(d) || map.set(d, []).get(d)).push(b.name + (age > 0 ? ` (${age})` : ''));
  }
  return map;
}
function monthInfo(year, m, c) {
  const hol = holidays(year, S.doc.region), sch = c.school ? schoolMonth(year, m) : { days: new Map(), ranges: [] };
  const bd = c.bd === 'off' ? new Map() : birthdaysOf(year, m), names = [];
  // Namenszeile: Feiertage, Geburtstage und Ferien je nach eigener Einstellung
  for (let d = 1; d <= daysIn(year, m); d++) {
    const h = hol.get(`${m}-${d}`); if (h && c.names) names.push(_tc('{d}. {name}', { d, name: _tc(h) }));
    if (c.bd === 'names' && bd.has(d)) names.push(_tc('{d}. {name}', { d, name: bd.get(d).join(', ') }));
  }
  if (schoolNamed(c)) names.push(...sch.ranges);
  return { hol, sch, bd, names };
}
// Ferien nur unterstreichen oder auch beim Namen nennen (ältere Projekte: wie die Feiertage)
const schoolNamed = (c) => !!c.school && !!(c.schoolNames ?? c.names);
// Punkt an der Tageszahl: bei „Punkt“ immer, bei „Mit Namen“ abschaltbar
const bdMarked = (info, d, c) => info.bd.has(d) && (c.bd === 'dot' || c.bd == null || (c.bd === 'names' && c.bdDot !== false));
// Dezente Marken: Punkt rechts oben an der Tageszahl für Geburtstage, Strich für Schulferien
const bdDot = (x, y, ns, fill) => ({ t: 'circle', x: x + ns * .42, y: y - ns * .78, r: ns * .11, fill });
const bar = (x, y, w, h, fill) => ({ t: 'rect', x, y, w, h, fill });

/* Gestaltungsregeln, die jede Form (Leiste, Spalte, Raster) und jede Variante einhält:
   - Ziffern gleicher Breite (wie Tabellenziffern): Abstände und Spalten wirken ruhig, „11“ steht nicht enger als „28“
   - eine Tageszelle ist mindestens zwei Ziffern plus eine halbe Ziffernhöhe breit, also nie gedrängt
   - Wochen werden deutlich (halbe Zelle oder Linie) oder gar nicht getrennt, nie mit einem kleinen Zufallsabstand
   - keine Schrift unter 6 pt (2,1 mm), Tageszahlen nicht unter 8 pt (2,8 mm)
   - das Kalendarium passt immer auf die Seite; wäre es zu groß, wird es kleiner (calBlock) */
const CAL_MIN_TEXT = 2.1, CAL_MIN_NUM = 2.8;
const CAL_DESIGNS = {
  classic: { title: 'classic', wd: 2, weeks: 'gap', num: 'regular' },
  modern: { title: 'caps', wd: 1, weeks: 'line', num: 'regular' },
  minimal: { title: 'light', wd: 0, weeks: 'gap', num: 'regular' },
  bold: { title: 'number', wd: 2, weeks: 'none', num: 'bold' },
};
// Gestaltung des Kalendariums (gilt für alle Monate), mit Rückfall für ältere Projekte
const calOpts = (c) => ({ ...CAL_DESIGNS.classic, width: 'auto', ...Object.fromEntries(['title', 'wd', 'weeks', 'num', 'width'].filter(k => c[k] != null).map(k => [k, c[k]])) });
let DIGIT_ADV = {};                                    // je Schrift; applyFonts() leert den Speicher
const digitAdvance = (font) => (DIGIT_ADV[font] ??= Math.max(...[...'0123456789'].map(d => textWidth(d, font, 1))));
const numWidth = (n, font, size) => String(n).length * digitAdvance(font) * size;
// Zahl mit Ziffern gleicher Breite: jede Ziffer mittig in ihrem Feld
function tnum(x, y, n, font, size, fill, anchor = 'middle') {
  const s = String(n), a = digitAdvance(font) * size, w = s.length * a;
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
  return [...s].map((ch, i) => T(x0 + a * (i + .5), y, ch, font, size, fill, 'middle'));
}
// Text mit Laufweite (ls in mm); Breite einschließlich Laufweite
const TL = (x, y, text, font, size, fill, ls) => ({ ...T(x, y, text, font, size, fill), ls });
const trackedWidth = (text, font, size, ls) => textWidth(text, font, size) + ls * Math.max(0, [...text].length - 1);
const wdLabel = (wd, dow, o) => (o.wd === 1 ? wd[dow].slice(0, 1) : wd[dow]);

// Monatstitel in vier Varianten. stack: Jahr unter den Monat (für die schmale Spalte). Ergebnis mit Breite und Grundlinie.
function calTitle(m, year, ts, color, o, stack = false) {
  const mn = MONTH_NAMES[calLang()][m], items = [];
  if (o.title === 'caps') {
    const s = Math.max(ts * .58, CAL_MIN_TEXT), ls = s * .16, a = mn.toUpperCase(), b = String(year), base = s * .72;
    items.push(TL(0, base, a, 'hbold', s, color, ls));
    if (stack) { items.push(TL(0, base + s * 1.35, b, 'hregular', s, color, ls)); return { items, w: Math.max(trackedWidth(a, 'hbold', s, ls), trackedWidth(b, 'hregular', s, ls)), base: base + s * 1.35 }; }
    const x = trackedWidth(a, 'hbold', s, ls) + s * .9;
    items.push(TL(x, base, b, 'hregular', s, color, ls));
    return { items, w: x + trackedWidth(b, 'hregular', s, ls), base };
  }
  if (o.title === 'light') {
    const base = ts * .74, ys = Math.max(ts * .5, CAL_MIN_TEXT);
    items.push(T(0, base, mn, 'hregular', ts, color));
    if (stack) { items.push(T(0, base + ys * 1.5, String(year), 'hregular', ys, color)); return { items, w: textWidth(mn, 'hregular', ts), base: base + ys * 1.5 }; }
    const x = textWidth(mn, 'hregular', ts) + ts * .3;
    items.push(T(x, base, String(year), 'hregular', ys, color));
    return { items, w: x + textWidth(String(year), 'hregular', ys), base };
  }
  if (o.title === 'number') {
    const big = ts * 1.7, s = Math.max(ts * .5, CAL_MIN_TEXT), num = String(m + 1).padStart(2, '0'), base = big * .72;
    items.push(...tnum(0, base, num, 'hbold', big, color, 'start'));
    const x = numWidth(num, 'hbold', big) + big * .18;
    items.push(T(x, base - s * 1.25, mn, 'hbold', s, color), T(x, base, String(year), 'hregular', s, color));
    return { items, w: x + Math.max(textWidth(mn, 'hbold', s), textWidth(String(year), 'hregular', s)), base };
  }
  const base = ts * .74;                                               // klassisch: Monat fett, Jahr normal
  items.push(T(0, base, mn, 'hbold', ts, color));
  if (stack) { const ys = ts * .6; items.push(T(0, base + ys * 1.25, String(year), 'hregular', ys, color)); return { items, w: textWidth(mn, 'hbold', ts), base: base + ys * 1.25 }; }
  const x = textWidth(mn, 'hbold', ts) + ts * .25;
  items.push(T(x, base, String(year), 'hregular', ts, color));
  return { items, w: x + textWidth(String(year), 'hregular', ts), base };
}
const dayStyle = (c, o, sp) => ({ fill: sp && c.hi === 'red' ? 'red' : c.color, font: sp && c.hi !== 'none' ? 'bold' : o.num });
const rule = (x, y, w, h, fill) => ({ t: 'rect', x, y, w, h, fill });
function namesBlock(items, names, w, f, hgt, color) {
  const ls = Math.max(2.3 * f, CAL_MIN_TEXT);
  for (const l of wrap(names, 'regular', ls, w)) { hgt += ls * 1.55; items.push(T(0, hgt, l, 'regular', ls, color)); }
  return hgt + .8 * f;
}

function calH(year, m, f, c) {
  const o = calOpts(c), n = daysIn(year, m), info = monthInfo(year, m, c), items = [], wd = WEEKDAYS2[calLang()];
  const ns = Math.max(4.4 * f, CAL_MIN_NUM), ws = Math.max(ns * .5, CAL_MIN_TEXT), ks = Math.max(ns * .42, CAL_MIN_TEXT);
  let cw = 2 * digitAdvance('bold') * ns + .5 * ns;
  let wg = o.weeks === 'gap' ? cw * .5 : o.weeks === 'line' ? cw * .4 : 0;
  const breaks = [...Array(n - 1)].filter((_, i) => new Date(year, m, i + 1).getDay() === 0).length;
  const natural = n * cw + breaks * wg;
  if (o.width === 'full' && c.maxW > natural) { const k = c.maxW / natural; cw *= k; wg *= k; }
  const title = calTitle(m, year, 9 * f, c.color, o);
  items.push(...title.items);
  const kwH = c.kw ? ks * 1.9 : 0, top = title.base + ns * .55 + kwH;
  const yWd = top + ws * .75, y2 = (o.wd ? yWd + ws * .45 : top) + ns * .8;
  let x = 0;
  for (let d = 1; d <= n; d++) {
    const dow = new Date(year, m, d).getDay(), h = info.hol.get(`${m}-${d}`), sp = dow === 0 || !!h, { fill, font } = dayStyle(c, o, sp);
    if (c.kw && (dow === 1 || d === 1)) items.push(T(x + cw / 2, top - kwH * .35 + (o.wd ? 0 : ns * .1), _tc('KW {n}', { n: isoWeek(year, m, d) }), 'regular', ks, c.color, 'middle'));
    if (o.wd) items.push(T(x + cw / 2, yWd, wdLabel(wd, dow, o), sp && c.hi === 'bold' ? 'bold' : 'regular', ws, fill, 'middle'));
    items.push(...tnum(x + cw / 2, y2, d, font, ns, fill));
    if (bdMarked(info, d, c)) items.push(bdDot(x + cw / 2 + numWidth(d, font, ns) / 2 - ns * .2, y2, ns, c.color));
    if (info.sch.days.has(d)) items.push(bar(x + cw * .12, y2 + ns * .3, cw * .76 + (info.sch.days.has(d + 1) ? cw * .24 + (dow === 0 ? wg : 0) : 0), Math.max(.3, ns * .1), c.color));
    x += cw;
    if (dow === 0 && d < n) {
      if (o.weeks === 'line') items.push(rule(x + wg / 2 - .1, (o.wd ? yWd - ws * .8 : y2 - ns * .8), .2, (y2 + ns * .1) - (o.wd ? yWd - ws * .8 : y2 - ns * .8), c.color));
      x += wg;
    }
  }
  const w = Math.max(x, title.w);
  let hgt = y2 + (info.sch.days.size ? ns * .5 : ns * .25);
  if (info.names.length) hgt = namesBlock(items, info.names.join('  ·  '), w, f, hgt, c.color);
  return { w, h: hgt, items };
}
function calV(year, m, f, c) {
  const o = calOpts(c), n = daysIn(year, m), info = monthInfo(year, m, c), items = [], wd = WEEKDAYS2[calLang()];
  const ns = Math.max(4 * f, CAL_MIN_NUM), ws = Math.max(ns * .62, CAL_MIN_TEXT), ls = Math.max(2.3 * f, CAL_MIN_TEXT), ks = Math.max(1.9 * f, CAL_MIN_TEXT);
  const rh = ns * 1.25, gap = o.weeks === 'gap' ? rh * .5 : o.weeks === 'line' ? rh * .5 : 0;
  const x0 = (c.kw ? ks * 2.6 : 0) + (info.sch.days.size ? 1.6 * f : 0);
  const title = calTitle(m, year, 7.6 * f, c.color, o, true);
  items.push(...title.items);
  const wdW = o.wd ? Math.max(...wd.map((_, i) => textWidth(wdLabel(wd, i, o), 'bold', ws))) + ns * .45 : 0;
  const numX = x0 + wdW + numWidth(31, 'bold', ns);
  let y = title.base + ns * 1.6, nameW = 0;
  const extra = [];
  for (let d = 1; d <= n; d++) {
    const dow = new Date(year, m, d).getDay(), h = info.hol.get(`${m}-${d}`), sp = dow === 0 || !!h, { fill, font } = dayStyle(c, o, sp);
    if (c.kw && (dow === 1 || d === 1)) items.push(T(0, y, String(isoWeek(year, m, d)), 'regular', ks, c.color));
    if (info.sch.days.has(d)) items.push(bar(x0 - 1.4 * f, y - ns * .8, Math.max(.3, ns * .1), rh + (dow === 0 && info.sch.days.has(d + 1) ? gap : 0) + (info.sch.days.has(d + 1) ? 0 : -rh + ns * .9), c.color));
    if (o.wd) items.push(T(x0, y, wdLabel(wd, dow, o), sp && c.hi === 'bold' ? 'bold' : 'regular', ws, fill));
    items.push(...tnum(numX, y, d, font, ns, fill, 'end'));
    if (bdMarked(info, d, c)) items.push(bdDot(numX - ns * .2, y, ns, c.color));
    const label = [c.names && h && _tc(h), c.bd === 'names' && info.bd.has(d) ? info.bd.get(d).join(', ') : null].filter(Boolean).join(' · ');
    if (label) { items.push(T(numX + ns * .55, y, label, 'regular', ls, c.color)); nameW = Math.max(nameW, textWidth(label, 'regular', ls)); }
    y += rh;
    if (dow === 0 && d < n) {
      if (o.weeks === 'line') items.push(rule(x0, y - rh + ns * .35 + gap / 2, numX - x0, .2, c.color));
      y += gap;
    }
  }
  let w = Math.max(title.w, numX + (nameW ? ns * .55 + nameW : 0)), hgt = y - rh + ns * .3;
  if (schoolNamed(c) && info.sch.ranges.length) {
    for (const l of wrap(info.sch.ranges.join(' · '), 'regular', ls, Math.max(w, 30 * f))) { hgt += ls * 1.55; extra.push(T(0, hgt, l, 'regular', ls, c.color)); }
    w = Math.max(w, ...extra.map(t => textWidth(t.text, 'regular', ls)));
  }
  return { w, h: hgt, items: items.concat(extra) };
}
function calG(year, m, f, c) {
  const o = calOpts(c), n = daysIn(year, m), info = monthInfo(year, m, c), items = [], wd = WEEKDAYS2[calLang()];
  const ns = Math.max(3.8 * f, CAL_MIN_NUM), ws = Math.max(ns * .6, CAL_MIN_TEXT), ks = Math.max(1.9 * f, CAL_MIN_TEXT);
  const cw = Math.max(7.4 * f, 2 * digitAdvance('bold') * ns + .55 * ns), rh = Math.max(6 * f, ns * 1.55), kx = c.kw ? ks * 2.6 : 0;
  const title = calTitle(m, year, 6.4 * f, c.color, o);
  items.push(...title.items);
  const og = { ...o, wd: o.wd || 1 };                                  // im Raster braucht es die Wochentage immer
  const yh = title.base + ws * 1.9;
  if (c.kw) items.push(T(0, yh, _tc('KW'), 'regular', ks, c.color));
  [1, 2, 3, 4, 5, 6, 0].forEach((dow, i) =>
    items.push(T(kx + i * cw + cw / 2, yh, wdLabel(wd, dow, og), 'regular', ws, i === 6 && c.hi === 'red' ? 'red' : c.color, 'middle')));
  if (o.weeks === 'line') items.push(rule(kx, yh + ws * .45, 7 * cw, .2, c.color));
  const off = (new Date(year, m, 1).getDay() + 6) % 7;
  let rows = 0;
  for (let d = 1; d <= n; d++) {
    const k = off + d - 1, r = Math.floor(k / 7), col = k % 7, h = info.hol.get(`${m}-${d}`), sp = col === 6 || !!h, { fill, font } = dayStyle(c, o, sp);
    const by = yh + ns * .5 + r * rh + rh * .68, cx = kx + col * cw + cw / 2;
    if (c.kw && (col === 0 || d === 1)) items.push(T(0, by, String(isoWeek(year, m, d)), 'regular', ks, c.color));
    items.push(...tnum(cx, by, d, font, ns, fill));
    if (bdMarked(info, d, c)) items.push(bdDot(cx + numWidth(d, font, ns) / 2 - ns * .2, by, ns, c.color));
    if (info.sch.days.has(d)) items.push(bar(kx + col * cw + cw * .12, by + ns * .32, cw * .76 + (col < 6 && info.sch.days.has(d + 1) ? cw * .24 : 0), Math.max(.3, ns * .1), c.color));
    rows = r + 1;
  }
  const w = Math.max(kx + 7 * cw, title.w);
  let hgt = yh + ns * .5 + rows * rh;
  if (info.names.length) hgt = namesBlock(items, info.names.join('  ·  '), w, f, hgt, c.color);
  return { w, h: hgt, items };
}
// Doppelraster: zwei Wochen nebeneinander (14 Spalten, meist drei Zeilen) – breit und flach, passt unter ein
// Motiv, wo ein Raster zu hoch und eine Leiste zu lang wäre
function calW(year, m, f, c) {
  const o = calOpts(c), n = daysIn(year, m), info = monthInfo(year, m, c), items = [], wd = WEEKDAYS2[calLang()];
  const ns = Math.max(4.1 * f, CAL_MIN_NUM), ws = Math.max(ns * .6, CAL_MIN_TEXT), ks = Math.max(1.9 * f, CAL_MIN_TEXT);
  const cw = Math.max(7.4 * f, 2 * digitAdvance('bold') * ns + .5 * ns), rh = Math.max(6.3 * f, ns * 1.55), kx = c.kw ? ks * 2.6 : 0;
  // „Wochen trennen“: Abstand oder Linie zwischen den beiden Wochen einer Zeile, bei „nicht“ 14 Spalten am Stück
  const gap = o.weeks === 'gap' ? cw * .7 : o.weeks === 'line' ? cw * .6 : 0, half = kx + 7 * cw + gap;
  const title = calTitle(m, year, 7 * f, c.color, o), tx = Math.max(0, (half + kx + 7 * cw - title.w) / 2);
  items.push(...title.items.map(it => offsetItem(it, tx, 0)));          // Monatsname mittig über beiden Wochen
  const og = { ...o, wd: o.wd || 1 };
  const yh = title.base + ws * 1.9;
  for (const hx of [0, half]) {
    if (c.kw) items.push(T(hx, yh, _tc('KW'), 'regular', ks, c.color));
    [1, 2, 3, 4, 5, 6, 0].forEach((dow, i) =>
      items.push(T(hx + kx + i * cw + cw / 2, yh, wdLabel(wd, dow, og), 'regular', ws, i === 6 && c.hi === 'red' ? 'red' : c.color, 'middle')));
  }
  const off = (new Date(year, m, 1).getDay() + 6) % 7;
  let rows = 0;
  for (let d = 1; d <= n; d++) {
    const k = off + d - 1, wk = Math.floor(k / 7), r = Math.floor(wk / 2), hx = (wk % 2) * half, col = k % 7;
    const h = info.hol.get(`${m}-${d}`), sp = col === 6 || !!h, { fill, font } = dayStyle(c, o, sp);
    const by = yh + ns * .5 + r * rh + rh * .68, cx = hx + kx + col * cw + cw / 2;
    if (c.kw && (col === 0 || d === 1)) items.push(T(hx, by, String(isoWeek(year, m, d)), 'regular', ks, c.color));
    items.push(...tnum(cx, by, d, font, ns, fill));
    if (bdMarked(info, d, c)) items.push(bdDot(cx + numWidth(d, font, ns) / 2 - ns * .2, by, ns, c.color));
    if (info.sch.days.has(d)) items.push(bar(hx + kx + col * cw + cw * .12, by + ns * .32, cw * .76 + (col < 6 && info.sch.days.has(d + 1) ? cw * .24 : 0), Math.max(.3, ns * .1), c.color));
    rows = r + 1;
  }
  const w = Math.max(half + kx + 7 * cw, title.w);
  let hgt = yh + ns * .5 + rows * rh;
  if (o.weeks === 'line') items.push(rule(kx + 7 * cw + gap / 2 - .1, yh - ws * .9, .2, hgt - (yh - ws * .9), c.color));
  if (info.names.length) hgt = namesBlock(items, info.names.join('  ·  '), w, f, hgt, c.color);
  return { w, h: hgt, items };
}
const CAL_FN = { h: (...a) => calH(...a), v: (...a) => calV(...a), g: (...a) => calG(...a), w: (...a) => calW(...a) };
const calFn = (style) => CAL_FN[style] || CAL_FN.h;
function offsetItem(it, dx, dy) {
  const o = { ...it };
  if ('x' in o) o.x += dx; if ('y' in o) o.y += dy;
  return o;
}
const PANELS = { none: null, light: 'white', dark: 'black', paper: 'bg' };
function blockFrame(lay, anchor, f, panel, opacity = 1) {
  const pad = PANELS[panel] ? 3 * f : 0, bw = lay.w + 2 * pad, bh = lay.h + 2 * pad;
  const x = anchor.ax * (S.doc.w - bw), y = anchor.ay * (S.doc.h - bh), items = [];
  if (pad) { const col = PANELS[panel]; items.push({ t: 'rect', x, y, w: bw, h: bh, fill: col === 'bg' ? S.doc.bg : col, opacity, role: 'panel' }); }
  for (const it of lay.items) items.push(offsetItem(it, x + pad, y + pad));
  return { x, y, w: bw, h: bh, items };
}
function calBlock(p) {
  const m = pageMonth(p.key); if (m == null) return null;
  const c = calSettings(p); if (c.style === 'off') return null;
  // Passt immer auf die Seite: sonst kleiner. „Ganze Breite“ spannt die Leiste zwischen den Rändern auf.
  let f = c.size * Math.min(S.doc.w, S.doc.h) / 300;
  const fn = calFn(c.style), pad = () => (PANELS[c.panel] ? 3 * f : 0), safe = 6;
  const cc = () => ({ ...c, maxW: S.doc.w - 2 * Math.max(10, S.doc.w * .05) - 2 * pad() });
  let lay = fn(S.doc.year, m, f, cc());
  const k = Math.min((S.doc.w - 2 * safe - 2 * pad()) / lay.w, (S.doc.h - 2 * safe - 2 * pad()) / lay.h);
  if (k < 1) { f *= k * .98; lay = fn(S.doc.year, m, f, cc()); }
  const a = (p.cal && p.cal.pos && p.cal.pos[c.style]) || S.doc.cal.def[c.style] || { ax: .5, ay: .95 };   // ältere Projekte kennen nicht jede Form
  return { t: 'block', kind: 'cal', ...blockFrame(lay, a, f, c.panel, c.opacity ?? .85) };
}
function titleBlock(p) {
  if (!p.title) return null;
  const t = p.title, f = t.size * Math.min(S.doc.w, S.doc.h) / 300, items = [];
  const ts = 24 * f, ss = 11 * f;
  let y = ts * .74, w = 0;
  if (t.text) { items.push(T(0, y, t.text, 'hbold', ts, t.color)); w = textWidth(t.text, 'hbold', ts); }
  if (t.sub) { y += (t.text ? 3 * f : 0) + ss * .74 + (t.text ? 1.5 * f : 0); items.push(T(0, y, t.sub, 'hregular', ss, t.color)); w = Math.max(w, textWidth(t.sub, 'hregular', ss)); }
  if (!items.length) return null;
  return { t: 'block', kind: 'title', ...blockFrame({ w, h: y + 2.2 * f, items }, t, f, t.panel, t.opacity ?? .85) };
}

/* ---------- Anzeigeliste einer Seite ---------- */
function pageItems(p, opt = {}) {
  const doc = S.doc, b = doc.bleed, items = [];
  items.push({ t: 'rect', x: -b, y: -b, w: doc.w + 2 * b, h: doc.h + 2 * b, fill: doc.bg, role: 'bg' });
  for (const r of slotRects(p)) {
    const sl = slotOf(p, r.i) || newSlot(), ph = sl.photo && S.photos[sl.photo];
    if (r.border > 0) {                       // Rand in Hintergrundfarbe, nie über Blatt und Beschnitt hinaus
      const br = intersect({ x: r.x - r.border, y: r.y - r.border, w: r.w + 2 * r.border, h: r.h + 2 * r.border }, { x: -b, y: -b, w: doc.w + 2 * b, h: doc.h + 2 * b });
      if (br) items.push({ t: 'rect', ...br, fill: doc.bg, slot: r.i, role: 'ovb' });
    }
    if (ph && sl.fit === 'contain') items.push({ t: 'rect', ...r, fill: doc.bg, slot: r.i, role: 'ovb' });
    if (ph) items.push({ t: 'img', slot: r.i, clip: r, place: placeImage(r, ph, sl), photo: ph.id, overlay: r.overlay });
    else items.push({ t: 'empty', slot: r.i, clip: r, overlay: r.overlay });
  }
  if (p.layout === 'index') {
    // Hintergrundbilder hinter dem Register: Schleier über die ganze Seite, damit der Text lesbar bleibt
    const v = indexVeil(p);
    if (v && !v.box) items.push({ t: 'rect', x: -b, y: -b, w: doc.w + 2 * b, h: doc.h + 2 * b, fill: v.color, opacity: v.opacity, role: 'panel', veil: true });
    return items.concat(indexItems(p));
  }
  if (!opt.noBlocks) {
    const c = calBlock(p); if (c) items.push(c);
    const t = titleBlock(p); if (t) items.push(t);
  }
  return items;
}
// Lässt das Foto im sichtbaren Teil des Rahmens eine Lücke? Rahmenecken ins (gedrehte) Foto umrechnen
function photoLeavesGap(it) {
  const c = intersect(it.clip, { x: 0, y: 0, w: S.doc.w, h: S.doc.h }); if (!c) return false;
  const pl = it.place, t = -(pl.rot || 0) * Math.PI / 180, co = Math.cos(t), si = Math.sin(t), e = .3;
  return [[c.x, c.y], [c.x + c.w, c.y], [c.x, c.y + c.h], [c.x + c.w, c.y + c.h]].some(([x, y]) => {
    const dx = x - pl.fx, dy = y - pl.fy, u = pl.fx + dx * co - dy * si, v = pl.fy + dx * si + dy * co;
    return u < pl.x - e || u > pl.x + pl.w + e || v < pl.y - e || v > pl.y + pl.h + e;
  });
}
function intersect(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  return x2 > x && y2 > y ? { x, y, w: x2 - x, h: y2 - y } : null;
}
// Seite verkleinert einsetzen (für das Bildregister)
function miniPage(p, tx, ty, s) {
  const trim = { x: 0, y: 0, w: S.doc.w, h: S.doc.h }, out = [];
  const tr = (r) => ({ x: tx + r.x * s, y: ty + r.y * s, w: r.w * s, h: r.h * s });
  for (const it of pageItems(p, { noBlocks: true })) {
    if (it.t === 'rect') { const c = intersect(it, trim); if (c) out.push({ ...it, ...tr(c), role: 'mini' }); }
    else if (it.t === 'img') { const c = intersect(it.clip, trim); if (c) out.push({ ...it, clip: tr(c), place: { ...it.place, ...tr(it.place), fx: tx + it.place.fx * s, fy: ty + it.place.fy * s }, mini: true }); }
    else if (it.t === 'empty') { const c = intersect(it.clip, trim); if (c) out.push({ t: 'rect', ...tr(c), fill: 'sand', opacity: 1 }); }
  }
  out.push({ t: 'frame', x: tx, y: ty, w: S.doc.w * s, h: S.doc.h * s });
  return out;
}
// Geburtstage fürs Register, nach Monat und Tag sortiert
function birthdayLines() {
  if (!S.doc.indexBirthdays) return [];
  return (S.doc.birthdays || []).filter(b => b.name && +b.d >= 1 && +b.m >= 1 && +b.m <= 12)
    .sort((a, b) => (a.m - b.m) || (a.d - b.d))
    .map(b => {
      const age = b.y ? S.doc.year - +b.y : 0, v = { d: +b.d, month: MONTH_NAMES[calLang()][b.m - 1], name: b.name, age };
      return age > 0 ? _tc('{d}. {month}: {name} (wird {age})', v) : _tc('{d}. {month}: {name}', v);
    });
}
/* Register (doc.indexMode):
   'photos' – „Bilder und Texte“: je Seite des Kalenders ein Eintrag mit Miniatur, optionalem Text zur Seite und
              optionalen Bildtexten. Jede Kombination geht: nur Seitentext, nur Bildtexte, nur eines der Bilder, beides.
              Nummern stehen nur an Fotos mit Bildtext. ('pages' aus älteren Projekten zeigt nur die Seitentexte.)
   'text'   – frei geschriebene Textseite(n)
   Alles fließt über so viele Seiten wie nötig, Text wird nicht abgeschnitten. Anordnung (indexOpts): Spalten,
   Miniatur links oder oben, Größe von Miniatur, Schrift und Abstand – oder „auf n Seiten einpassen“: dann sucht
   die App die größte Darstellung, die genau darauf passt. Schrift nie unter 6 pt. */
const indexMode = () => S.doc.indexMode === 'text' ? 'text' : 'photos';
const IX_MIN_TEXT = 6 * 25.4 / 72;                       // 6 pt in mm: kleiner wird gedruckter Text nicht
function indexOpts(doc = S.doc) {
  return {
    pageText: doc.indexPageText ?? true, photoText: doc.indexPhotoText ?? doc.indexMode !== 'pages',
    thumbs: doc.indexThumbs !== false, nums: doc.indexNums !== false,
    cols: +doc.indexCols || 0, pos: doc.indexThumbPos === 'top' ? 'top' : 'side',
    thumb: doc.indexThumbSize ?? 1, text: doc.indexTextSize ?? 1, gap: doc.indexGap ?? 1, fit: +doc.indexFit || 0,
    margin: doc.indexMargin ?? null,
  };
}
// Rand des Registers in mm: seitlich und unten wie eingestellt (sonst passend zum Format), oben mindestens bis
// unter die Lochung der Bindung
function indexMargins(doc = S.doc) {
  const f = Math.min(doc.w, doc.h) / 300, mg = doc.indexMargin != null ? Math.max(0, +doc.indexMargin) : 16 * f;
  return { f, mg, mt: Math.max(mg, bindZoneDepth()) };
}
// Seiten, die das Register beschreiben kann: alle Kalenderseiten und bei beidseitigem Druck die Rückseiten der
// ersten n Registerblätter (sie können selbst Fotos tragen)
function indexSourceKeys(n) {
  const keys = baseKeys();
  if (S.doc.duplex) for (let i = 1; i <= n; i++) keys.push((i === 1 ? 'index' : 'index-' + i) + '-b');
  return keys;
}
function indexEntries(n) {
  const o = indexOpts();
  return indexSourceKeys(n).filter(k => {
    const p = S.pages[k]; if (!p) return false;
    return visibleSlots(p).some(s => s.photo && S.photos[s.photo]) || (o.pageText && !!(p.caption || '').trim());
  });
}
/* Fotos einer Seite in der Reihenfolge des Registers. Ohne eigene Ordnung nach Lage: Zeilen von oben nach unten
   (Oberkanten, die höchstens 5 % der Seitenhöhe auseinanderliegen, gelten als eine Zeile), darin von links nach
   rechts. Mit p.capOrder (Liste der Rahmen) zuerst diese Ordnung, später hinzugekommene Fotos dahinter nach Lage. */
function indexShots(pg) {
  const shots = slotRects(pg).filter(r => { const sl = slotOf(pg, r.i); return sl && sl.photo && S.photos[sl.photo]; });
  const tol = S.doc.h * .05, rows = [];
  for (const r of [...shots].sort((a, b) => a.y - b.y)) {
    const row = rows[rows.length - 1];
    if (row && r.y - row[0].y <= tol) row.push(r); else rows.push([r]);
  }
  const read = rows.flatMap(row => row.sort((a, b) => a.x - b.x));
  if (!Array.isArray(pg.capOrder)) return read;
  const pos = new Map(pg.capOrder.map((k, i) => [String(k), i]));
  return read.map((r, i) => [r, pos.has(String(r.i)) ? pos.get(String(r.i)) : pg.capOrder.length + i]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
}
// Nummer, die ein Foto im Register trägt (nur Fotos mit Bildtext, nur bei mehreren Fotos auf der Seite), sonst null
function indexNumbers(pg, o = indexOpts()) {
  const shots = indexShots(pg), out = new Map();
  if (!(o.nums && o.photoText && shots.length > 1)) return out;
  let n = 0;
  for (const r of shots) if ((S.photos[slotOf(pg, r.i).photo].caption || '').trim()) out.set(String(r.i), ++n);
  return out;
}
function indexLayout() { return indexMode() === 'text' ? textLayout() : entryLayout(); }
/* Wie viele Registerblätter es gibt, hängt von den Einträgen ab, und deren Rückseiten sind selbst Einträge.
   Also erst ohne sie rechnen, dann mit den Rückseiten der so nötigen Blätter, bis die Blattzahl stehen bleibt. */
function entryLayout() {
  let n = 0, L = null;
  for (let i = 0; i < 5; i++) {
    L = entryLayoutKeys(indexEntries(n));
    if (L.length <= n || !S.doc.duplex) break;
    n = L.length;
  }
  return L;
}
// Das Einpassen rechnet viele Varianten; das Ergebnis bleibt, bis sich Inhalt oder Einstellungen ändern
const IXL = new Map();
function entryLayoutKeys(keys) {
  const o = indexOpts();
  const sig = JSON.stringify([o, S.doc.w, S.doc.h, bindZoneDepth(), fontSig(), calLang(), S.doc.indexBirthdays && birthdayLines(), keys.map(k => {
    const p = S.pages[k]; return [k, p.caption || '', p.capOrder || null, slotRects(p).map(r => { const sl = slotOf(p, r.i); return sl && sl.photo && S.photos[sl.photo] ? [S.photos[sl.photo].caption || '', Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)] : null; })];
  })]);
  if (IXL.has(sig)) return IXL.get(sig);
  let L;
  if (!o.fit) L = entryLayoutAt(o, keys, 1);
  else {
    // größter Maßstab, der auf o.fit Seiten passt (Intervallhalbierung)
    let lo = .4, hi = 2.2, best = null;
    for (let i = 0; i < 16; i++) {
      const k = (lo + hi) / 2, t = entryLayoutAt(o, keys, k);
      if (t.length <= o.fit) { best = t; lo = k; } else hi = k;
    }
    L = best || entryLayoutAt(o, keys, .4);
    L.geom.fitted = !!best;
  }
  L.keys = keys;
  IXL.set(sig, L);
  if (IXL.size > 6) IXL.delete(IXL.keys().next().value);
  return L;
}
function entryLayoutAt(o, keys, k) {
  const doc = S.doc, W = doc.w, H = doc.h, { f, mg, mt } = indexMargins(doc), thumbs = o.thumbs, top = thumbs && o.pos === 'top';
  const cols = o.cols || (W / H > 1.15 ? (thumbs ? 4 : 3) : (thumbs ? 3 : 2));
  const gx = 7 * f * o.gap * Math.min(k, 1.4), gy = 6 * f * o.gap * Math.min(k, 1.4);
  const cellW = (W - 2 * mg - (cols - 1) * gx) / cols;
  const mw = !thumbs ? 0 : Math.min(cellW * (top ? .98 : .7), cellW * (top ? .8 : .45) * o.thumb * k), mh = mw * H / W;
  const tw = top || !thumbs ? cellW : cellW - mw - 4 * f;
  const ls = Math.max(IX_MIN_TEXT, Math.min(4.5 * f, (thumbs ? 2.35 : 2.8) * f * o.text * Math.min(k, 1.5))), lh = ls * 1.4;
  const hs = Math.max(IX_MIN_TEXT * 1.1, ls * 1.32), labelH = hs * .74 + f, ind = ls * 1.7;
  const entries = keys.map(key => {
    const pg = S.pages[key], caps = [], nums = indexNumbers(pg, o);
    for (const r of indexShots(pg)) { const cap = o.photoText ? (S.photos[slotOf(pg, r.i).photo].caption || '').trim() : ''; if (cap) caps.push([nums.get(String(r.i)) ?? null, cap, r]); }
    const pageLines = o.pageText ? String(pg.caption || '').split(/\n/).flatMap(par => par.trim() ? wrap(par, 'regular', ls, tw) : []).map(l => [null, l, 0]) : [];
    const capLines = caps.flatMap(([n, cap]) => wrap(cap, 'regular', ls, tw - (n != null ? ind : 0)).map((l, j) => [j === 0 ? n : null, l, n != null ? ind : 0]));
    const lines = pageLines.concat(pageLines.length && capLines.length ? [[null, '', 0, true]] : [], capLines);   // kleiner Abstand zwischen Seiten- und Bildtexten
    const textH = labelH + lines.reduce((a, l) => a + (l[3] ? lh * .4 : lh), 0) + f;
    return { k: key, caps: caps.filter(c => c[0] != null), lines, h: top ? mh + 2 * f + textH : Math.max(mh, textH) };
  });
  const bl = birthdayLines();
  if (bl.length) { const lines = bl.flatMap(l => wrap(l, 'regular', ls, cellW)).map(l => [null, l, 0]); entries.push({ k: null, label: _tc('Geburtstage'), caps: [], lines, h: labelH + lines.length * lh + f }); }
  // Zeilen auf Seiten verteilen; beim Einpassen gleichmäßig (nicht die erste Seite voll, die letzte fast leer)
  const rows = []; for (let i = 0; i < entries.length; i += cols) rows.push(entries.slice(i, i + cols));
  const pages = []; let cur = [], y = mt + 20 * f, onPage = 0;
  rows.forEach((row, i) => {
    const rh = Math.max(...row.map(e => e.h)), left = o.fit - pages.length;
    const share = o.fit && left > 1 ? Math.ceil((rows.length - i + onPage) / left) : Infinity;
    if (cur.length && (y + rh > H - mg || onPage >= share)) { pages.push(cur); cur = []; y = mt + 12 * f; onPage = 0; }
    row.forEach((e, j) => cur.push({ ...e, x: mg + j * (cellW + gx), y }));
    y += rh + gy; onPage++;
  });
  pages.push(cur);
  pages.geom = { f, mg, mt, mw, mh, ls, lh, hs, thumbs, top, scale: k, cols };
  return pages;
}
// Freier Text: Absätze durch Leerzeilen, „## “ am Zeilenanfang macht eine Zwischenüberschrift.
// Spalten mit gut lesbarer Zeilenlänge, dann weiter auf der nächsten Seite.
function textLayout() {
  const doc = S.doc, W = doc.w, H = doc.h, { f, mg, mt } = indexMargins(doc);
  const cols = W / H > 1.15 ? 3 : 2, gx = 9 * f, colW = (W - 2 * mg - (cols - 1) * gx) / cols;
  const bs = 3.2 * f, hs = 4.2 * f, blh = bs * 1.45;
  const blocks = [];
  for (const raw of String(doc.indexText || '').split(/\n\s*\n/)) {
    const t = raw.trim(); if (!t) continue;
    for (const line of t.split('\n')) {
      if (/^##\s+/.test(line)) blocks.push({ head: true, lines: wrap(line.replace(/^##\s+/, ''), 'hbold', hs, colW) });
      else if (line.trim()) blocks.push({ head: false, lines: wrap(line.trim(), 'regular', bs, colW) });
    }
    blocks.push({ gap: true });
  }
  const bl = birthdayLines();
  if (bl.length) { blocks.push({ head: true, lines: [_tc('Geburtstage')] }); for (const l of bl) blocks.push({ head: false, lines: wrap(l, 'regular', bs, colW) }); }
  const pages = []; let cur = [], col = 0, top = mt + 20 * f, y = top;
  const nextCol = () => { col++; if (col >= cols) { pages.push(cur); cur = []; col = 0; top = mt + 12 * f; } y = top; };
  for (const b of blocks) {
    if (b.gap) { y += blh * .55; continue; }
    const lh = b.head ? hs * 1.35 : blh;
    if (b.head && y + lh * (b.lines.length + 1) > H - mg && y > top) nextCol();   // Überschrift nicht allein am Spaltenende
    if (b.head && y > top) y += blh * .3;
    for (const l of b.lines) {
      if (y + lh > H - mg) nextCol();
      y += lh;
      cur.push(T(mg + col * (colW + gx), y - lh * .28, l, b.head ? 'hbold' : 'regular', b.head ? hs : bs, null));
    }
  }
  pages.push(cur);
  pages.geom = { f, mg, mt, text: true };
  return pages;
}
// Quellenangabe der Schulferien (ODbL) in der Sprache des Kalenders; Datum im Englischen ausgeschrieben
function schoolSourceNote() {
  let date = SCHOOL_SOURCE.fetched;
  const dm = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(date);
  if (dm && calLang() !== 'de') date = new Date(+dm[3], dm[2] - 1, +dm[1]).toLocaleDateString(locale(calLang()), { day: 'numeric', month: 'long', year: 'numeric' });
  return _tc('Schulferien: {name} ({url}), {license}, Stand {date}, ohne Gewähr.', { name: SCHOOL_SOURCE.name, url: SCHOOL_SOURCE.url.replace('https://www.', ''), license: SCHOOL_SOURCE.license, date });
}
// Schleier über dem Hintergrund des Registers: hell (schwarze Schrift) oder dunkel (weiße Schrift)
const VEILS = { light: 'white', dark: 'black' };
function indexVeil(p) {
  if (!p.bgLayout || !visibleSlots(p).length) return null;
  const v = p.veil || {}, color = VEILS[v.tone ?? 'light'];
  return color ? { color, opacity: v.opacity ?? .78, tone: v.tone ?? 'light', box: v.mode === 'box' } : null;
}
// Schriftfarbe des Registers: gewählt (doc.indexColor) oder passend zu Schleier/Kasten bzw. Papier
function indexInk(p) {
  const veil = indexVeil(p);
  if (S.doc.indexColor && COLORS[S.doc.indexColor]) return S.doc.indexColor;
  if (veil && veil.opacity >= .5) return veil.tone === 'dark' ? 'white' : 'black';
  return S.doc.bg === 'white' || S.doc.bg === 'sand' ? 'black' : 'white';
}
/* Kasten hinter dem Text: je Eintrag (Überschrift, Text eines Eintrags, Geburtstage) bzw. je Textspalte ein
   Rechteck um die Schrift, mit etwas Luft. Er liegt wie der Schleier über den Fotos des Hintergrunds, aber unter
   den Miniaturen, und wird im PDF wie dieser in Fotos und Flächen eingerechnet (PDF/X-1a kennt keine Transparenz). */
function textBox(texts, pad, veil) {
  if (!texts.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of texts) {
    const w = textWidth(t.text, t.font, t.size), x = t.anchor === 'middle' ? t.x - w / 2 : t.anchor === 'end' ? t.x - w : t.x;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + w); y0 = Math.min(y0, t.y - t.size * .8); y1 = Math.max(y1, t.y + t.size * .25);
  }
  return { t: 'rect', x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad, fill: veil.color, opacity: veil.opacity, role: 'panel', veil: true, ixbox: true };
}
function indexItems(p) {
  const doc = S.doc, W = doc.w, items = [], L = indexLayout(), g = L.geom, { f, mg, mt } = g, veil = indexVeil(p);
  const col = indexInk(p), n = indexNo(p.key), list = L[n - 1] || [];
  // Mit Kasten: Texte gruppieren; die Kästen kommen am Ende vor alle anderen Elemente des Registers
  const boxes = [], group = (fn) => { const from = items.length; fn(); if (veil && veil.box) { const b = textBox(items.slice(from).filter(it => it.t === 'text' && !it.onMini), 1.8 * f, veil); if (b) boxes.push(b); } };
  const done = () => boxes.concat(items);
  const small = (mm) => Math.max(IX_MIN_TEXT, mm);       // gedruckter Text nie unter 6 pt, auch bei kleinen Formaten
  if (n === 1) {
    group(() => {
      items.push(T(mg, mt + 9 * f * .74, doc.indexTitle || _tc('Bildregister'), 'hbold', 9 * f, col));
      items.push(T(mg, mt + 9 * f * .74 + Math.max(6 * f, small(3.2 * f) * 1.1), _tc('Familienkalender {year}', { year: doc.year }), 'hregular', small(3.2 * f), col));
    });
    // Hinweis auf leerer Seite richtet sich an die Bearbeiter, daher in der Sprache der Oberfläche
    if (!list.length) { group(() => items.push(T(mg, mt + 30 * f, g.text ? _t('Noch kein Text. Rechts unter „Register“ schreiben.') : _t('Noch keine Fotos auf den Seiten.'), 'regular', 3.5 * f, col))); return done(); }
  } else group(() => items.push(T(mg, mt + 6 * f * .74, _tc('{title} (Fortsetzung)', { title: doc.indexTitle || _tc('Bildregister') }), 'hbold', 6 * f, col)));
  // Quellenhinweis zu den Schulferien auf der letzten Registerseite
  if (n === L.length && S.doc.cal.school && hasSchoolData()) group(() => items.push(T(mg, doc.h - mg * .55, schoolSourceNote(), 'regular', small(2 * f), col)));
  if (g.text) {
    // je Spalte ein Kasten
    const cols = new Map();
    for (const it of list) { const k = Math.round(it.x * 10); if (!cols.has(k)) cols.set(k, []); cols.get(k).push({ ...it, fill: col }); }
    for (const c of cols.values()) group(() => items.push(...c));
    return done();
  }
  const { mw, mh, ls, lh, hs, thumbs, top } = g;
  for (const e of list) group(() => {
    const s = mw / W, mini = thumbs && e.k;
    if (mini) {
      items.push(...miniPage(S.pages[e.k], e.x, e.y, s));
      for (const [num, , r] of e.caps) {
        const vis = intersect(r, { x: 0, y: 0, w: W, h: doc.h }) || r, bx = e.x + (vis.x + vis.w / 2) * s, by = e.y + (vis.y + vis.h / 2) * s, br = Math.max(1.6, 2.1 * f);
        items.push({ t: 'circle', x: bx, y: by, r: br, fill: 'white' });
        items.push({ ...T(bx, by + br * .42, String(num), 'bold', br * 1.15, 'black', 'middle'), onMini: true });
      }
    }
    const tx = e.x + (mini && !top ? mw + 4 * f : 0); let y = e.y + (mini && top ? mh + 2 * f : 0) + hs * .74;
    items.push(T(tx, y, e.label || pageLabelCal(e.k), 'bold', hs, col)); y += f;
    for (const [num, l, ind, spacer] of e.lines) {
      if (spacer) { y += lh * .4; continue; }
      y += lh;
      if (num != null) items.push(T(tx, y, String(num), 'bold', ls, col));
      items.push(T(tx + ind, y, l, 'regular', ls, col));
    }
  });
  return done();
}

/* ---------- SVG ---------- */
// Eigener Pastellton je Rahmen (nur im Editor), damit man bei Überlappungen sieht, welcher vorn liegt.
// Vorlagenrahmen nach Nummer (Goldener Winkel: Nachbarn unterscheiden sich deutlich), freie Rahmen nach Kennung.
function frameHue(key) {
  if (typeof key === 'number') return (key * 137.5 + 200) % 360;
  let h = 0; for (const c of String(key)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
const pastel = (key, l = 88) => `hsl(${Math.round(frameHue(key))} 55% ${l}%)`;
// Rahmen, die sich mit einem anderen überlappen (mehr als 1 mm²); ihre Kontur zeigt der Editor nur beim Darüberfahren oder ausgewählt
function overlappingFrames(items) {
  const fr = items.filter(i => (i.t === 'img' || i.t === 'empty') && !i.mini), out = new Set();
  for (let a = 0; a < fr.length; a++) for (let b = a + 1; b < fr.length; b++) {
    const x = intersect(fr[a].clip, fr[b].clip); if (x && x.w * x.h > 1) { out.add(fr[a].slot); out.add(fr[b].slot); }
  }
  return out;
}
// Bildschirmfarbe einer Druckfarbe; in der Druckansicht (Softproof) so, wie sie mit dem Druckprofil gedruckt aussieht
const cRGBraw = (id) => (COLORS[id] || COLORS.black).rgb;
const cRGB = (id) => (proofOn() && PROOF.colors && PROOF.colors[id]) || cRGBraw(id);
const imgAttrs = (pl) => `x="${pl.x}" y="${pl.y}" width="${pl.w}" height="${pl.h}"${pl.rot ? ` transform="rotate(${pl.rot} ${pl.fx} ${pl.fy})"` : ''}`;
/* Bilder, die der Dienst erst rechnet (Gegenlicht, Rauschen, örtliche Tonwerte, Softproof), brauchen einen Moment.
   Bis das neue Bild da ist, bleibt das zuletzt gezeigte stehen – statt einer leeren, dunklen Fläche. Angefragt wird
   erst, wenn sich die Adresse 200 ms nicht mehr ändert: Beim Ziehen eines Reglers rechnet der Dienst nicht jeden
   Zwischenschritt, sondern das, wo der Regler stehen bleibt. Ist es geladen, tauscht die Seite nur die Adresse aus. */
const IMG = { ready: new Set(), last: {}, want: {}, timers: {}, loading: new Set(), failed: {} };
function stableUrl(key, url, fallback) {
  if (!url || IMG.ready.has(url)) { if (url) IMG.last[key] = url; return url; }
  IMG.want[key] = url;
  clearTimeout(IMG.timers[key]);
  IMG.timers[key] = setTimeout(() => {
    if (IMG.loading.has(url) || Date.now() - (IMG.failed[url] || 0) < 30000) return;   // Fehlschlag: erst später neu versuchen
    IMG.loading.add(url);
    const im = new Image();
    im.onload = () => {
      IMG.loading.delete(url); IMG.ready.add(url);
      if (IMG.want[key] === url) IMG.last[key] = url;          // ein älteres, spät fertiges Bild verdrängt das neuere nicht
      for (const el of document.querySelectorAll('image[data-want]')) if (el.dataset.want === url) swapImage(el, url);
    };
    im.onerror = () => { IMG.loading.delete(url); IMG.failed[url] = Date.now(); };   // bisheriges Bild bleibt stehen
    im.src = url;
  }, 200);
  return IMG.last[key] || fallback;
}
// Neues Bild sanft über das alte blenden; ist noch nichts zu sehen (oder wenig Bewegung gewünscht), direkt tauschen
function swapImage(el, url) {
  el.removeAttribute('data-want');
  if (!el.getAttribute('href') || !el.isConnected || typeof reduceMotion === 'function' && reduceMotion()) { el.setAttribute('href', url); return; }
  const top = el.cloneNode(false); top.setAttribute('href', url); top.style.opacity = '0';
  el.after(top);
  top.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished
    .then(() => { top.style.opacity = ''; el.remove(); }, () => {});
}
// Adressen maskiert: Adressen vom Dienst enthalten „&“
const imgTag = (want, shown, attrs) => `<image href="${esc(shown || '')}"${shown !== want ? ` data-want="${esc(want)}"` : ''} ${attrs}/>`;
let svgN = 0;
function svgPage(p, o = {}) {
  // o.mode: 'editor' | 'thumb' | 'proof'
  const doc = S.doc, W = doc.w, H = doc.h, b = doc.bleed, ed = o.mode === 'editor';
  const id = 's' + (++svgN);
  const pad = ed ? Math.max(b + 2, 12) : 0;
  const vb = ed ? [-pad, -pad, W + 2 * pad, H + 2 * pad] : [0, 0, W, H];
  const defs = [], body = [];
  let cn = 0;
  const clipRect = (r) => { const cid = `${id}c${cn++}`; defs.push(`<clipPath id="${cid}"><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/></clipPath>`); return cid; };
  // Gegenlicht und Rauschen rechnet der Dienst ins Vorschaubild ein (fx); das Rezept kommt als SVG-Filter dazu
  const baseUrl = (pid, small) => (small ? RT.thumb[pid] : RT.prev[pid]) || RT.thumb[pid] || '';
  const plainUrl = (pid, small) => withFx(baseUrl(pid, small), fxOf(pid));
  // Bildanpassung als SVG-Filter; in der Druckansicht steckt sie schon im Bild vom Dienst, beim Vergleichen ist sie aus
  const fdone = new Set();
  const adjFilter = (pid, plain = false) => {
    if (ui.adjCompare || (!plain && proofOn() && proofUrl(pid, false))) return '';
    const c = compileAdjust(adjOf(pid)); if (!c) return '';
    const fid = `${id}${adjFilterId(c)}`;
    if (!fdone.has(fid)) { fdone.add(fid); defs.push(adjFilterDef(c, fid)); }
    return ` filter="url(#${fid})"`;
  };
  let live = ed;   // nur die bearbeitete Seite reagiert auf Zeiger, nicht die Partnerseite
  let overl = new Set();
  const emit = (it, small) => {
    switch (it.t) {
      case 'rect': return `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="${cRGB(it.fill)}"${it.opacity != null && it.opacity < 1 ? ` fill-opacity="${it.opacity}"` : ''}${it.role === 'ovb' && live ? ` data-slot="${it.slot}"` : ''}${it.veil ? ' pointer-events="none"' : ''}/>`;
      case 'circle': return `<circle cx="${it.x}" cy="${it.y}" r="${it.r}" fill="${cRGB(it.fill)}" fill-opacity="${it.opacity ?? 1}"/>`;
      case 'frame': return `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="none" stroke="#9aa3ad" stroke-width="0.25"/>`;
      case 'text': return `<text x="${it.x}" y="${it.y}" font-size="${it.size}" ${fontAttrs(it.font)} fill="${cRGB(it.fill)}" text-anchor="${it.anchor}"${it.ls ? ` letter-spacing="${it.ls}"` : ''}>${esc(it.text)}</text>`;
      case 'img': {
        const cid = clipRect(it.clip), pl = it.place, sm = small || it.mini, pu = proofOn() && proofUrl(it.photo, sm);
        const want = plainUrl(it.photo, sm), base = baseUrl(it.photo, sm);
        const plain = imgTag(want, want === base ? want : stableUrl(`${it.photo}:${sm ? 's' : 'l'}`, want, base), `${imgAttrs(pl)} preserveAspectRatio="none"${adjFilter(it.photo, true)}`);
        // Druckansicht: das Bild vom Dienst liegt über der normalen Vorschau. Solange es gerechnet wird (mit
        // Detailbearbeitung einige Sekunden) oder falls es fehlt, bleibt das Foto sichtbar statt einer leeren Fläche
        const c = it.clip, edge = live && overl.has(it.slot) ? `<rect x="${c.x + .35}" y="${c.y + .35}" width="${Math.max(0, c.w - .7)}" height="${Math.max(0, c.h - .7)}" fill="none" stroke="${pastel(it.slot, 62)}" stroke-width=".7" pointer-events="none" class="ovedge"/>` : '';
        return `<g clip-path="url(#${cid})"${live && !it.mini ? ` data-slot="${it.slot}"${ui.crop === it.slot ? ' class="cropping"' : ui.sel === it.slot ? ' class="selframe"' : ''}` : ''}>${plain}${pu ? imgTag(pu, stableUrl(`${it.photo}:p${sm ? 's' : 'l'}`, pu, ''), `${imgAttrs(pl)} preserveAspectRatio="none"`) : ''}${edge}</g>`;
      }
      case 'empty': {
        const r = it.clip;
        if (!live) return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="#dfe3e7"/>`;
        const vis = intersect(r, { x: 0, y: 0, w: W, h: H }) || r, cx = vis.x + vis.w / 2, cy = vis.y + vis.h / 2, s = Math.min(vis.w, vis.h) * .08;
        return `<g class="empty${ui.sel === it.slot ? ' selframe' : ''}" data-slot="${it.slot}"><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${pastel(it.slot)}"/>` +
          // feine, durchgezogene Kontur des sichtbaren Rahmens; gestrichelt sind nur Beschnitt- und Hilfslinien
          `<rect x="${vis.x + .3}" y="${vis.y + .3}" width="${Math.max(0, vis.w - .6)}" height="${Math.max(0, vis.h - .6)}" fill="none" stroke="${pastel(it.slot, 68)}" stroke-width="0.6"/>` +
          `<path d="M${cx - s} ${cy}h${2 * s}M${cx} ${cy - s}v${2 * s}" stroke="#7d8793" stroke-width="${s * .18}" stroke-linecap="round"/>` +
          (vis.w > 60 ? `<text x="${cx}" y="${cy + s * 2.2}" font-size="${Math.min(5, s * .7)}" fill="#6b7580" text-anchor="middle">${esc(_t('Foto hierher ziehen'))}</text>` : '') + `</g>`;
      }
      case 'block': {
        const inner = it.items.map(x => emit(x, small)).join('');
        if (!live) return inner;
        return `<g data-block="${it.kind}"><rect x="${it.x - 1.5}" y="${it.y - 1.5}" width="${it.w + 3}" height="${it.h + 3}" fill="transparent"/>${inner}</g>`;
      }
    }
    return '';
  };
  const items = pageItems(p);
  // Aufgeklappte Ansicht: Partnerseite oben oder unten daneben zeigen – blass mit Namen, in der Druckansicht wie gedruckt
  const partner = ed && o.partner && S.pages[o.partner], pdy = partner ? (viewOf(p.key).part === 'upper' ? H : -H) : 0;
  if (partner) {
    live = false;
    const asPrinted = proofOn(), pc = `${id}p`; defs.push(`<clipPath id="${pc}"><rect x="0" y="0" width="${W}" height="${H}"/></clipPath>`);
    body.push(`<g transform="translate(0 ${pdy})"${asPrinted ? '' : ' opacity=".5"'} pointer-events="none"><g clip-path="url(#${pc})">${pageItems(partner).map(x => emit(x, false)).join('')}</g>` +
      (asPrinted ? '' : `<text x="${W / 2}" y="${pdy < 0 ? H - 8 : 12}" font-size="${Math.min(W, H) * .022}" text-anchor="middle" fill="#fff" stroke="#000" stroke-width=".3" paint-order="stroke">${esc(pageLabel(o.partner))}</text>`) + `</g>`);
    live = ed;
    vb[1] = Math.min(vb[1], pdy - 4); vb[3] = H + Math.abs(pdy) + 2 * pad + 4;
  }
  const nPartner = body.length;               // die Partnerseite hat ihren eigenen Zuschnitt
  if (ed) overl = overlappingFrames(items);
  for (const it of items) body.push(emit(it, o.mode === 'thumb'));

  // Oben hängende Rückseiten haben die Lochung an ihrer Unterkante
  const flipBind = viewOf(p.key).part === 'upper';
  let over = '';
  if (ed) {
    // Auflösungswarnungen
    for (const it of items) if (it.t === 'img') {
      const d = dpiOf(S.photos[it.photo], it.place);
      if (d < DPI_WARN) {                      // dieselben Grenzen wie Auflösungsanzeige und Prüfliste
        const vis = intersect(it.clip, { x: 0, y: 0, w: W, h: H }) || it.clip, r = 3.2;
        over += `<g pointer-events="none"><circle cx="${vis.x + vis.w - 6}" cy="${vis.y + 6}" r="${r}" fill="${d < DPI_BAD ? '#c0392b' : '#d68910'}"/><text x="${vis.x + vis.w - 6}" y="${vis.y + 7.4}" font-size="4" font-weight="600" fill="#fff" text-anchor="middle">!</text></g>`;
      }
    }
    // Angeschnittene Gesichter: gestrichelter Rahmen um das Gesicht
    for (const f of pageFaces(p)) if (f.shown > .1 && f.shown < .9) {
      const r = intersect(f, f.vis);
      over += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${Math.min(r.w, r.h) * .2}" fill="none" stroke="#d68910" stroke-width=".5" stroke-dasharray="1.5 1" pointer-events="none"><title>${esc(_t('Gesicht am Rand angeschnitten'))}</title></rect>`;
    }
    if (o.showBleed) {
      over += `<path d="M${-b} ${-b}h${W + 2 * b}v${H + 2 * b}h${-(W + 2 * b)}zM0 0v${H}h${W}v${-H}z" fill-rule="evenodd" fill="#ffffff" fill-opacity="0.55" pointer-events="none"/>`;
      over += `<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="#c2185b" stroke-width="0.35" stroke-dasharray="2 1.5" pointer-events="none"/>`;
    }
    if (o.showGuides) {
      const sm = 5;
      over += `<rect x="${sm}" y="${sm}" width="${W - 2 * sm}" height="${H - 2 * sm}" fill="none" stroke="#00a0e3" stroke-width="0.3" stroke-dasharray="1 1.5" pointer-events="none"/>`;
    }
    if (o.showBind) over += bindingSvg(true, flipBind);
    // Ausschnitt-Modus: das ganze Foto blass zeigen, auch außerhalb des Rahmens
    const ci = ui.crop != null && items.find(i => i.t === 'img' && i.slot === ui.crop);
    if (ci) {
      const c = ci.clip, pl = ci.place, gid = `${id}g`;
      defs.push(`<clipPath id="${gid}"><path clip-rule="evenodd" d="M${-pad} ${-pad}h${W + 2 * pad}v${H + 2 * pad}h${-(W + 2 * pad)}zM${c.x} ${c.y}v${c.h}h${c.w}v${-c.h}z"/></clipPath>`);
      const gw = plainUrl(ci.photo, false), gb = baseUrl(ci.photo, false);
      over += `<g clip-path="url(#${gid})" data-slot="${ui.crop}" class="cropghost">${imgTag(gw, gw === gb ? gw : stableUrl(`${ci.photo}:l`, gw, gb), `${imgAttrs(pl)} opacity=".38" preserveAspectRatio="none"`)}</g>`;
    }
    if (ui.selBlock) {
      const bl = items.find(i => i.t === 'block' && i.kind === ui.selBlock);
      if (bl) over += `<rect x="${bl.x - 1.5}" y="${bl.y - 1.5}" width="${bl.w + 3}" height="${bl.h + 3}" fill="none" stroke="var(--accent)" stroke-width=".8" stroke-dasharray="2 1.5" pointer-events="none"/>`;
    }
    // Auswahl
    if (ui.sel != null) {
      const r = slotRects(p).find(r => r.i === ui.sel);
      if (r) {
        over += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="none" stroke="var(--accent)" stroke-width="1.1"${ui.crop === r.i ? ' stroke-dasharray="3 2"' : ''} pointer-events="none"/>`;
        if (ui.swapFrom != null) over += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="var(--accent)" fill-opacity=".18" pointer-events="none"/>`;
        if (ui.crop == null && ui.swapFrom == null) {
          // Eckpunkte zum Ändern der Größe, Griffe in der Mitte der Kanten für nur eine Richtung; ziehen im Rahmen verschiebt ihn
          const hs = Math.max(2.4, Math.min(W, H) * .011);
          // Unsichtbare Trefferfläche von etwa 40 Bildschirmpixeln, damit Ecke und Kante auch mit dem Daumen greifbar sind
          const hit = Math.min(Math.max(2 * hs, 40 / (ui.pxmm || 2)), Math.min(r.w, r.h) / 2.2);
          for (const [h, x, y] of [['n', r.x + r.w / 2, r.y], ['s', r.x + r.w / 2, r.y + r.h], ['w', r.x, r.y + r.h / 2], ['e', r.x + r.w, r.y + r.h / 2]]) {
            // Platz zwischen den Trefferflächen der Ecken (die reichen je hit/2 hinein)
            const across = h === 'n' || h === 's', len = across ? r.w : r.h, along = Math.min(len - hit, hit * 1.6);
            if (along < 3.4 * hs) continue;                         // zu kleiner Rahmen: nur die Ecken
            const cur = `cursor:${across ? 'ns' : 'ew'}-resize`, bw = across ? 3.2 * hs : 1.2 * hs, bh = across ? 1.2 * hs : 3.2 * hs;
            over += `<rect data-handle="${h}" data-slot-h="${r.i}" x="${x - (across ? along : hit) / 2}" y="${y - (across ? hit : along) / 2}" width="${across ? along : hit}" height="${across ? hit : along}" fill="transparent" style="${cur}"/>`;
            over += `<rect data-handle="${h}" data-slot-h="${r.i}" x="${x - bw / 2}" y="${y - bh / 2}" width="${bw}" height="${bh}" rx="${hs * .6}" fill="#fff" stroke="var(--accent)" stroke-width="${hs * .35}" style="${cur}"/>`;
          }
          for (const [h, x, y] of [['nw', r.x, r.y], ['ne', r.x + r.w, r.y], ['sw', r.x, r.y + r.h], ['se', r.x + r.w, r.y + r.h]])
          {
            const cur = `cursor:${h === 'nw' || h === 'se' ? 'nwse' : 'nesw'}-resize`;
            over += `<rect data-handle="${h}" data-slot-h="${r.i}" x="${x - hit / 2}" y="${y - hit / 2}" width="${hit}" height="${hit}" fill="transparent" style="${cur}"/>`;
            over += `<rect data-handle="${h}" data-slot-h="${r.i}" x="${x - hs}" y="${y - hs}" width="${2 * hs}" height="${2 * hs}" rx="${hs * .3}" fill="#fff" stroke="var(--accent)" stroke-width="${hs * .35}" style="${cur}"/>`;
          }
        }
      }
    }
  } else if (o.showBind) over += bindingSvg(false, flipBind);

  // Ohne Beschnitt nur die bearbeitete Seite aufs Endformat zuschneiden – die Partnerseite liegt daneben und bleibt sichtbar
  let content = body.slice(nPartner).join('');
  if (ed && !o.showBleed) { const cid = clipRect({ x: 0, y: 0, w: W, h: H }); content = `<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/><g clip-path="url(#${cid})">${content}</g>`; }
  content = body.slice(0, nPartner).join('') + content;
  return `<svg ${o.attrs || ''} viewBox="${vb.join(' ')}" xmlns="http://www.w3.org/2000/svg" style="font-family:CalText,sans-serif;font-kerning:none" role="img" aria-label="${esc(pageLabel(p.key))}"><defs>${defs.join('')}</defs>${content}<g data-over="1">${over}</g></svg>`;
}

// Ringbindung und Aufhänger-Ausschnitt
function bindingConf(type) {
  const B = S.doc.bind;
  if (type === 'custom') return { p: Math.max(3, B.p || 8.47), hw: B.hw || 4, hh: B.hh || 3.2, cy: B.cy || 5.5, round: false };
  return type === 'wire21' ? { p: 12.7, hw: 5.5, hh: 4.2, cy: 6.5, round: false }
    : type === 'spiral' ? { p: 8.47, hw: 4.5, hh: 4.5, cy: 6, round: true }
    : { p: 8.47, hw: 4, hh: 3.2, cy: 5.5, round: false };
}
function bindZoneDepth() {
  const B = S.doc.bind; if (B.type === 'none') return B.cut ? B.cutD : 0;
  const c = bindingConf(B.type); return Math.max(c.cy + c.hh / 2 + 2, B.cut ? B.cutD : 0);
}
function holePositions() {
  const B = S.doc.bind, W = S.doc.w; if (B.type === 'none') return [];
  const c = bindingConf(B.type), n = Math.floor((W - 16) / c.p), x0 = (W - n * c.p) / 2, out = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * c.p;
    if (B.cut && x > W / 2 - B.cutW / 2 - 3 && x < W / 2 + B.cutW / 2 + 3) continue;
    out.push(x);
  }
  return out;
}
function bindingSvg(ed, flip = false) {
  const B = S.doc.bind, W = S.doc.w, b = S.doc.bleed;
  let s = `<g pointer-events="none"${flip ? ` transform="translate(0 ${S.doc.h}) scale(1 -1)"` : ''}>`;
  if (ed && B.type !== 'none') s += `<rect x="0" y="0" width="${W}" height="${bindZoneDepth()}" fill="#c2185b" fill-opacity=".1"/>`;
  if (B.type !== 'none') {
    const c = bindingConf(B.type);
    for (const x of holePositions()) {
      s += c.round ? `<circle cx="${x}" cy="${c.cy}" r="${c.hw / 2}" fill="var(--desk)" stroke="#000" stroke-opacity=".25" stroke-width=".2"/>`
        : `<rect x="${x - c.hw / 2}" y="${c.cy - c.hh / 2}" width="${c.hw}" height="${c.hh}" rx=".7" fill="var(--desk)" stroke="#000" stroke-opacity=".25" stroke-width=".2"/>`;
      if (ed) s += `<rect x="${x - 1.5}" y="${-6}" width="3" height="${c.cy + 6 + c.hh / 2 - .8}" rx="1.5" fill="none" stroke="#8d969f" stroke-width=".7"/>`;
    }
  }
  if (B.cut) {
    const l = W / 2 - B.cutW / 2, r = W / 2 + B.cutW / 2, top = ed ? -b - 1 : -1;
    s += `<path d="M${l} ${top}L${l} 0A${B.cutW / 2} ${B.cutD} 0 0 0 ${r} 0L${r} ${top}Z" fill="var(--desk)"/>`;
    if (ed && B.type !== 'none') s += `<path d="M${l - 4} -1.2H${r + 4}M${W / 2 - 5} -1.2L${W / 2} ${B.cutD * .55}L${W / 2 + 5} -1.2" fill="none" stroke="#8d969f" stroke-width=".8" stroke-linejoin="round"/>`;
  }
  return s + '</g>';
}
