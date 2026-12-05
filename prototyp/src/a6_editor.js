/* ---------- Bedienung im Seiteneditor ---------- */
function svgPoint(svg, e) {
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const m = svg.getScreenCTM(); return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
}
// Vektor von Seiten- in Fotokoordinaten drehen (Foto ist um rot gedreht)
function unrotate(dx, dy, rot) {
  const t = -(rot || 0) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}
// Zoomen um einen Punkt: der Bildpunkt unter dem Finger/Mauszeiger bleibt stehen
function zoomAt(r, ph, sl, z, at) {
  const old = placeImage(r, ph, sl), d = unrotate(at.x - old.fx, at.y - old.fy, old.rot);
  const u = old.cx + d.x / old.w, v = old.cy + d.y / old.h;
  sl.zoom = clamp(z, ...zoomRange(sl));
  const nw = placeImage(r, ph, { ...sl, cx: .5, cy: .5 });
  sl.cx = u - d.x / nw.w; sl.cy = v - d.y / nw.h;
  const pl = placeImage(r, ph, sl); sl.cx = pl.cx; sl.cy = pl.cy;
}
// Zoomgrenzen: frei von 20 % bis 600 %; festgehalten bei Füllen nicht unter 100 %, bei Ganz zeigen nicht darüber
const zoomRange = (sl) => !sl.lock ? [.2, 6] : sl.fit === 'contain' ? [.2, 1] : [1, 6];
function liveImage(svg, key) {
  const p = curPage(), r = rectOf(p, key), sl = slotOf(p, key), ph = S.photos[sl.photo];
  const pl = placeImage(r, ph, sl);
  for (const img of svg.querySelectorAll(`g[data-slot="${key}"] image`)) {
    img.setAttribute('x', pl.x); img.setAttribute('y', pl.y); img.setAttribute('width', pl.w); img.setAttribute('height', pl.h);
    if (pl.rot) img.setAttribute('transform', `rotate(${pl.rot} ${pl.fx} ${pl.fy})`); else img.removeAttribute('transform');
  }
}
function selectSlot(i) {
  ui.sel = i; ui.selBlock = null; if (ui.crop !== i) ui.crop = null; if (ui.tune !== i) ui.tune = null;
  renderEditor(); renderFrameBar();
}
function setCrop(i) {
  const sl = i != null && slotOf(curPage(), i);
  ui.crop = sl && sl.photo && S.photos[sl.photo] ? i : null;
  if (ui.crop != null) { ui.sel = i; ui.selBlock = null; }
  renderEditor(); renderFrameBar();
}
const fitReset = { zoom: 1, cx: .5, cy: .5, rot: 0, fit: 'cover', lock: true };
/* Ausschnitt je Foto merken (S.doc.crops): Verlässt ein Foto einen Rahmen (ersetzen, tauschen, entfernen), bleibt
   sein Ausschnitt gespeichert; kommt es wieder in einen Rahmen, gilt er wieder. Drehung und Füllen/Ganz zeigen
   immer, Zoom und Lage nur bei ähnlichem Seitenverhältnis des Rahmens – sonst passt die Mitte (oder die Gesichter)
   besser. Ein unveränderter Ausschnitt löscht den gemerkten, dann richtet sich das Foto wieder nach Gesichtern. */
function rememberCrop(p, key) {
  const sl = slotOf(p, key), r = sl && sl.photo && rectOf(p, key); if (!r) return;
  const crops = (S.doc.crops ||= {}), old = crops[sl.photo];
  // In einem anders geformten Rahmen nur gedreht, nicht verschoben oder gezoomt: Zoom und Lage des anderen bleiben
  const moved = (sl.zoom || 1) !== 1 || (sl.cx ?? .5) !== .5 || (sl.cy ?? .5) !== .5;
  if (old && !moved && Math.abs(Math.log(r.w / r.h / old.ar)) >= .15) Object.assign(old, { rot: sl.rot || 0, fit: sl.fit || 'cover', lock: !!sl.lock });
  else if (defaultCrop(sl)) delete crops[sl.photo];
  else crops[sl.photo] = { zoom: sl.zoom || 1, cx: sl.cx ?? .5, cy: sl.cy ?? .5, rot: sl.rot || 0, fit: sl.fit || 'cover', lock: !!sl.lock, ar: r.w / r.h };
}
function recallCrop(p, key) {
  const sl = slotOf(p, key), m = sl && sl.photo && (S.doc.crops || {})[sl.photo], r = m && rectOf(p, key);
  if (!r) return false;
  Object.assign(sl, fitReset, { rot: m.rot, fit: m.fit, lock: !!m.lock });
  if (Math.abs(Math.log(r.w / r.h / m.ar)) < .15) Object.assign(sl, { zoom: m.zoom, cx: m.cx, cy: m.cy });
  return true;
}
// Foto aus einem Rahmen nehmen, Ausschnitt vorher merken
function vacate(p, key, extra = {}) { rememberCrop(p, key); Object.assign(slotOf(p, key), newSlot(), extra); }
function assignPhoto(slot, id) {
  const p = curPage();
  rememberCrop(p, slot);
  Object.assign(slotOf(p, slot), { photo: id, ...fitReset });
  const later = !recallCrop(p, slot) && !applyFaces(p, slot);
  ui.sel = slot; ui.armed = null;
  $('#toast').classList.remove('on');
  commit(); renderEditor(); renderFrameBar(); updateThumb(); renderPanelKeepScroll();
  if (later) applyFacesLater(p.key, slot);
}
// Fotos zweier Rahmen tauschen; jedes Foto nimmt seinen Ausschnitt mit, soweit er in den anderen Rahmen passt
function swapSlots(a, b) {
  const p = curPage(), A = slotOf(p, a), B = slotOf(p, b);
  rememberCrop(p, a); rememberCrop(p, b);
  [A.photo, B.photo] = [B.photo, A.photo];
  Object.assign(A, fitReset); Object.assign(B, fitReset);
  if (!recallCrop(p, a)) applyFaces(p, a);
  if (!recallCrop(p, b)) applyFaces(p, b);
  ui.sel = b; ui.swapFrom = null; ui.crop = null;
  commit(); renderEditor(); renderFrameBar(); updateThumb();
}
// Rahmen bekommt eine eigene Lage; ab jetzt gilt für ihn die Vorlage nicht mehr
function setBox(p, key, box) { slotOf(p, key).box = { x: box.x, y: box.y, w: box.w, h: box.h }; }
/* Gelöschter Rahmen D hinterlässt keine Lücke: Nachbarn, die zusammen genau eine seiner Kanten bedecken (ein einzelner
   bevorzugt, sonst eine ganze Reihe), wachsen hinein. Einleger bleiben, wie sie sind; findet sich keine passende
   Kante, bleibt die Lücke (Rückgängig holt den Rahmen in jedem Fall zurück). */
function closeGap(p, D) {
  const g = p.gap ?? S.doc.gap, near = (a, b) => Math.abs(a - b) < .6;
  const rs = slotRects(p).filter(isTile);
  const touches = { w: r => near(r.x + r.w + g, D.x), e: r => near(D.x + D.w + g, r.x), n: r => near(r.y + r.h + g, D.y), s: r => near(D.y + D.h + g, r.y) };
  let best = null;
  for (const side of ['w', 'e', 'n', 's']) {
    const [a, l] = side === 'w' || side === 'e' ? ['y', 'h'] : ['x', 'w'];
    const ns = rs.filter(r => touches[side](r) && r[a] > D[a] - .6 && r[a] + r[l] < D[a] + D[l] + .6).sort((u, v) => u[a] - v[a]);
    if (!ns.length || !near(ns[0][a], D[a]) || !near(ns[ns.length - 1][a] + ns[ns.length - 1][l], D[a] + D[l])) continue;
    if (ns.some((r, i) => i && !near(ns[i - 1][a] + ns[i - 1][l] + g, r[a]))) continue;    // lückenlos aneinander
    if (!best || ns.length < best.ns.length) best = { side, ns };
  }
  if (!best) return false;
  for (const r of best.ns) {
    const b = { x: r.x, y: r.y, w: r.w, h: r.h };
    if (best.side === 'w') b.w = D.x + D.w - b.x;
    if (best.side === 'e') { b.w += b.x - D.x; b.x = D.x; }
    if (best.side === 'n') b.h = D.y + D.h - b.y;
    if (best.side === 's') { b.h += b.y - D.y; b.y = D.y; }
    setBox(p, r.i, b);
  }
  return true;
}
/* Rahmen per Zahl setzen (field: w, h, x, y; mm im Endformat). Breite und Höhe verschieben die rechte bzw. untere
   Kante – außer sie liegt am Seitenrand, dann die andere. Nachbarn an dieser Kante gehen mit, der Bildabstand bleibt;
   würde ein Nachbar zu klein, ändert sich nichts (false). Kanten am Seitenrand laufen wie in der Vorlage in den Beschnitt. */
function setFrameGeometry(p, key, field, v) {
  const d = S.doc, b = d.bleed, r = rectOf(p, key), gap = p.gap ?? d.gap, horiz = field === 'w' || field === 'x';
  const P = horiz ? 'x' : 'y', L = horiz ? 'w' : 'h', full = horiz ? d.w : d.h;
  let a0 = Math.max(0, r[P]), a1 = Math.min(full, r[P] + r[L]), edge = null;
  if (field === 'x' || field === 'y') { const size = a1 - a0; a0 = clamp(v, 0, full - size); a1 = a0 + size; }
  else {
    v = clamp(v, MIN_FRAME, full);
    if (a1 >= full - .01 && a0 > .01) { a0 = a1 - v; edge = horiz ? 'w' : 'n'; }
    else { a1 = Math.min(full, a0 + v); edge = horiz ? 'e' : 's'; }
  }
  const lo = a0 <= .01 ? -b : a0, hi = a1 >= full - .01 ? full + b : a1;
  const box = { x: r.x, y: r.y, w: r.w, h: r.h }; box[P] = lo; box[L] = hi - lo;
  const moves = [];
  if (edge) for (const n of neighbours(p, key, edge)) {
    const nb = { ...n.r }, R = nb.x + nb.w, B = nb.y + nb.h;
    if (n.with) {                                            // gleiche Kante auf derselben Linie: geht mit
      if (edge === 'e') nb.w = hi - nb.x;
      if (edge === 'w') { nb.x = lo; nb.w = R - lo; }
      if (edge === 's') nb.h = hi - nb.y;
      if (edge === 'n') { nb.y = lo; nb.h = B - lo; }
    } else {
      if (edge === 'e') { nb.x = hi + gap; nb.w = R - nb.x; }
      if (edge === 'w') nb.w = lo - gap - nb.x;
      if (edge === 's') { nb.y = hi + gap; nb.h = B - nb.y; }
      if (edge === 'n') nb.h = lo - gap - nb.y;
    }
    if (nb.w < MIN_FRAME || nb.h < MIN_FRAME) return false;
    moves.push([n.key, nb]);
  }
  for (const [k, nb] of moves) setBox(p, k, nb);
  setBox(p, key, box);
  return true;
}
/* Rahmen dieser Seite als Layout: Kanten am Rand werden 0 bzw. 1, innere Kanten werden um den halben Bildabstand
   zurückgerechnet, damit das Layout auch mit anderem Abstand, Außenrand oder Format passt. Einleger bleiben Einleger. */
function layoutFromPage(p) {
  const d = S.doc, m = d.margin, g = p.gap ?? d.gap, cw = d.w - 2 * m, ch = d.h - 2 * m;
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const lo = (v, size) => v <= m + .5 ? 0 : r4((v - g / 2 - m) / size);
  const hi = (v, full, size) => v >= full - m - .5 ? 1 : r4((v + g / 2 - m) / size);
  const rs = slotRects(p), tiles = rs.filter(isTile), ovs = rs.filter(r => !isTile(r));
  const slots = tiles.map(r => { const x0 = lo(r.x, cw), y0 = lo(r.y, ch), x1 = hi(r.x + r.w, d.w, cw), y1 = hi(r.y + r.h, d.h, ch); return [x0, y0, x1 - x0, y1 - y0]; });
  const ov = ovs.map(r => [r4((r.x - m) / cw), r4((r.y - m) / ch), r4(r.w / cw), r4(r.h / ch)]);
  return { slots, ov, order: [...tiles, ...ovs] };
}

/* Einrasten an Seitenrändern, Beschnitt, Außenrand, Mitte und an anderen Rahmen (auch mit Bildabstand) */
function snapTargets(p, key) {
  const d = S.doc, W = d.w, H = d.h, b = d.bleed, m = d.margin, gap = p.gap ?? d.gap;
  const xs = [-b, 0, W / 2, W, W + b], ys = [-b, 0, H / 2, H, H + b];
  if (m > 0) { xs.push(m, W - m); ys.push(m, H - m); }
  for (const r of slotRects(p)) if (r.i !== key) {
    xs.push(r.x, r.x + r.w, r.x - gap, r.x + r.w + gap, r.x + r.w / 2);
    ys.push(r.y, r.y + r.h, r.y - gap, r.y + r.h + gap, r.y + r.h / 2);
  }
  return { xs, ys };
}
function nearest(vals, list, tol) {
  let best = null;
  vals.forEach((v, k) => { for (const t of list) { const d = t - v; if (Math.abs(d) < tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t, k }; } });
  return best;
}
function showGuides(svg, xs, ys) {
  let g = svg.querySelector('#snapguide');
  if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'path'); g.id = 'snapguide'; g.setAttribute('stroke', '#00a0e3'); g.setAttribute('stroke-width', '.4'); g.setAttribute('pointer-events', 'none'); svg.appendChild(g); }
  const W = S.doc.w, H = S.doc.h, b = S.doc.bleed + 6;
  g.setAttribute('d', xs.map(x => `M${x} ${-b}V${H + b}`).join('') + ys.map(y => `M${-b} ${y}H${W + b}`).join(''));
}
const MIN_FRAME = 8;
/* Freie Fläche um einen Punkt: bis zu den Nachbarn (mit Bildabstand) und zum Seitenrand bzw. Beschnitt. Erst
   waagerecht, dann senkrecht begrenzen und umgekehrt; die größere Fläche gewinnt. null, wenn dort ein Rahmen liegt. */
function freeRectAt(p, pt) {
  const d = S.doc, m = d.margin, g = p.gap ?? d.gap, b = d.bleed, rs = slotRects(p);
  if (pt.x < 0 || pt.y < 0 || pt.x > d.w || pt.y > d.h) return null;
  if (rs.some(r => pt.x > r.x && pt.x < r.x + r.w && pt.y > r.y && pt.y < r.y + r.h)) return null;
  const P = m > 0 ? { x0: m, y0: m, x1: d.w - m, y1: d.h - m } : { x0: -b, y0: -b, x1: d.w + b, y1: d.h + b };
  // Begrenzen in einer Richtung durch die Rahmen, die quer dazu im Bereich [lo, hi] liegen
  const limitX = (q, lo, hi) => { for (const r of rs) if (r.y < hi && r.y + r.h > lo) { if (r.x + r.w <= pt.x) q.x0 = Math.max(q.x0, r.x + r.w + g); else if (r.x >= pt.x) q.x1 = Math.min(q.x1, r.x - g); } };
  const limitY = (q, lo, hi) => { for (const r of rs) if (r.x < hi && r.x + r.w > lo) { if (r.y + r.h <= pt.y) q.y0 = Math.max(q.y0, r.y + r.h + g); else if (r.y >= pt.y) q.y1 = Math.min(q.y1, r.y - g); } };
  const grow = (xFirst) => {
    const q = { ...P };
    if (xFirst) { limitX(q, pt.y - .01, pt.y + .01); limitY(q, q.x0, q.x1); } else { limitY(q, pt.x - .01, pt.x + .01); limitX(q, q.y0, q.y1); }
    return { x: q.x0, y: q.y0, w: q.x1 - q.x0, h: q.y1 - q.y0 };
  };
  const ok = (r) => r.w >= MIN_FRAME && r.h >= MIN_FRAME && !rs.some(x => { const i = intersect(x, r); return i && i.w * i.h > .01; });
  const c = [grow(true), grow(false)].filter(ok).sort((u, v) => v.w * v.h - u.w * u.h);
  return c[0] || null;
}
// Neuen freien Rahmen anlegen und auswählen; leer, damit man gleich ein Foto hineinzieht
function createFrame(box, border) {
  if (viewOnly()) { viewOnlyHint(); return; }
  const p = curPage(), sl = { ...newSlot(), id: 'f' + uid(), box: { x: box.x, y: box.y, w: box.w, h: box.h }, border };
  (p.extra ||= []).push(sl);
  ui.sel = sl.id; ui.crop = null; ui.selBlock = null; commit(); renderStage(); updateThumb();
  if (ui.tab !== 'photos' && window.innerWidth > 980) { ui.tab = 'photos'; renderPanel(); }
}
function addFrameAt(pt) {
  const r = freeRectAt(curPage(), pt);
  if (r) createFrame(r, 0);
  else toast(coarse() ? _t('Hier ist kein freier Platz für einen neuen Rahmen.') : _t('Hier ist kein freier Platz. Mit Strg (Mac: ⌘) ziehen legt einen Rahmen auch über andere.'));
}

// Bedienung:
// - Rahmen antippen wählt ihn aus (Eckpunkte erscheinen). Ausgewählten Rahmen ziehen verschiebt ihn.
// - Doppelklick bzw. doppeltes Antippen: Ausschnitt-Modus. Dort Foto ziehen, Mausrad und zwei Finger zoomen.
// - Mit der Maus einen nicht ausgewählten Rahmen mit Foto auf einen anderen ziehen: Fotos tauschen.
function bindEditor(svg) {
  if (!svg) return;
  svg.classList.toggle('locked', ui.crop != null || ui.selBlock != null || ui.sel != null);
  const pointers = new Map();
  let g = null; // laufende Geste
  const tol = () => 7 / (svg.getScreenCTM() ? svg.getScreenCTM().a : 2);

  svg.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const pt = svgPoint(svg, e);
    pointers.set(e.pointerId, pt);
    const p = curPage();
    if (pointers.size === 2 && g && g.type === 'pan') {
      const [a, b] = [...pointers.values()];
      g.type = 'pinch'; g.d0 = Math.max(15, Math.hypot(a.x - b.x, a.y - b.y)); g.z0 = slotOf(p, g.slot).zoom || 1;
      return;
    }
    const handle = e.target.closest('[data-handle]');
    const block = e.target.closest('[data-block]');
    const slotEl = e.target.closest('[data-slot]');
    const key = slotEl ? keyOf(slotEl.dataset.slot) : null;
    svg.setPointerCapture(e.pointerId);
    if ((e.ctrlKey || e.metaKey) && e.pointerType === 'mouse' && !handle) {
      g = { type: 'draw', start: pt, moved: false };          // Strg-Ziehen: neuen Rahmen aufziehen
    } else if (handle) {
      const k = keyOf(handle.dataset.slotH);
      g = { type: 'resize', corner: handle.dataset.handle, slot: k, start: pt, r0: { ...rectOf(p, k) }, nb: e.altKey ? [] : neighbours(p, k, handle.dataset.handle) };
    } else if (slotEl && ui.crop != null && key === ui.crop) {
      const sl = slotOf(p, key);
      g = { type: 'pan', slot: key, start: pt, cx: sl.cx, cy: sl.cy, moved: false, ghost: !!e.target.closest('.cropghost') };
    } else if (block) {
      // Mit der Maus direkt ziehen; mit dem Finger erst antippen, dann ziehen
      const kind = block.dataset.block;
      const it = pageItems(p).find(x => x.t === 'block' && x.kind === kind);
      g = e.pointerType === 'mouse' || ui.selBlock === kind ? { type: 'block', kind, start: pt, it, el: block, moved: false } : { type: 'selblock', kind, start: pt };
    } else if (slotEl && key === ui.sel && ui.swapFrom == null) {
      // Maus: ausgewählten Rahmen direkt ziehen. Finger: erst lange drücken, damit nichts versehentlich wandert.
      g = { type: e.pointerType === 'mouse' ? 'move' : 'pendmove', slot: key, start: pt, r0: { ...rectOf(p, key) }, moved: false };
    } else if (slotEl) {
      const sl = slotOf(p, key), filled = sl && sl.photo && S.photos[sl.photo], free = filled && ui.swapFrom == null && !ui.armed;
      g = { type: free ? (e.pointerType === 'mouse' ? 'swapdrag' : 'pendswap') : 'tap', slot: key, start: pt, client: { x: e.clientX, y: e.clientY }, moved: false };
    } else { g = { type: 'none', start: pt }; }
    if (g.type === 'pendmove' || g.type === 'pendswap') {
      const gg = g;
      setTimeout(() => {
        if (g !== gg || gg.moved) return;
        gg.type = gg.type === 'pendmove' ? 'move' : 'swapdrag'; gg.lifted = true;
        drag.block = true; svg.classList.add('dragging');
        if (navigator.vibrate) try { navigator.vibrate(12); } catch (err) { /* egal */ }
        if (gg.type === 'move') { const el = svg.querySelector(`g[data-slot="${gg.slot}"]`); if (el) el.style.opacity = '.75'; }
      }, 380);
    }
  });

  svg.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !g) return;
    const pt = svgPoint(svg, e); pointers.set(e.pointerId, pt);
    const p = curPage(), dx = pt.x - g.start.x, dy = pt.y - g.start.y;
    if (!g.moved && Math.hypot(dx, dy) > tol() * .5) {
      g.moved = true;
      if (viewOnly() && g.type !== 'none' && g.type !== 'tap') { g.type = 'cancel'; viewOnlyHint(); return; }   // nur ansehen: nichts verschieben
      if (g.type === 'pendmove' || g.type === 'pendswap') { g.type = 'cancel'; return; }   // vor dem langen Drücken bewegt: scrollen statt ziehen
      if (!['tap', 'none', 'selblock', 'cancel'].includes(g.type)) svg.classList.add('dragging');
    }
    if (g.type === 'cancel') return;
    if (!g.moved && g.type !== 'resize') return;
    if (g.type === 'pan') {
      const r = rectOf(p, g.slot), sl = slotOf(p, g.slot), ph = S.photos[sl.photo], pl = placeImage(r, ph, sl);
      const d = unrotate(dx, dy, pl.rot);
      sl.cx = g.cx - d.x / pl.w; sl.cy = g.cy - d.y / pl.h;
      const c = placeImage(r, ph, sl); sl.cx = c.cx; sl.cy = c.cy;
      liveImage(svg, g.slot);
    } else if (g.type === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()], d = Math.max(15, Math.hypot(a.x - b.x, a.y - b.y));
      const r = rectOf(p, g.slot), sl = slotOf(p, g.slot), ph = S.photos[sl.photo];
      zoomAt(r, ph, sl, g.z0 * d / g.d0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      liveImage(svg, g.slot);
    } else if (g.type === 'move') {
      const r0 = g.r0, T = snapTargets(p, g.slot), t = tol();
      let x = r0.x + dx, y = r0.y + dy;
      const sx = nearest([x, x + r0.w / 2, x + r0.w], T.xs, t), sy = nearest([y, y + r0.h / 2, y + r0.h], T.ys, t);
      if (sx) x += sx.d; if (sy) y += sy.d;
      setBox(p, g.slot, { x, y, w: r0.w, h: r0.h });
      renderEditorKeepGesture(svg);
      showGuides(svg, sx ? [sx.t] : [], sy ? [sy.t] : []);
    } else if (g.type === 'resize') {
      if (!g.moved) return;
      const r0 = g.r0, T = snapTargets(p, g.slot), t = tol(), c = g.corner;
      let x0 = r0.x, y0 = r0.y, x1 = r0.x + r0.w, y1 = r0.y + r0.h; const gx = [], gy = [];
      if (c.includes('w')) { x0 = Math.min(x1 - MIN_FRAME, x0 + dx); const s = nearest([x0], T.xs, t); if (s && x1 - s.t >= MIN_FRAME) { x0 = s.t; gx.push(s.t); } }
      if (c.includes('e')) { x1 = Math.max(x0 + MIN_FRAME, x1 + dx); const s = nearest([x1], T.xs, t); if (s && s.t - x0 >= MIN_FRAME) { x1 = s.t; gx.push(s.t); } }
      if (c.includes('n')) { y0 = Math.min(y1 - MIN_FRAME, y0 + dy); const s = nearest([y0], T.ys, t); if (s && y1 - s.t >= MIN_FRAME) { y0 = s.t; gy.push(s.t); } }
      if (c.includes('s')) { y1 = Math.max(y0 + MIN_FRAME, y1 + dy); const s = nearest([y1], T.ys, t); if (s && s.t - y0 >= MIN_FRAME) { y1 = s.t; gy.push(s.t); } }
      // Nachbarn an gemeinsamen Kanten gehen mit, der Bildabstand bleibt gleich (Alt: allein ändern)
      // erst so begrenzen, dass jeder Rahmen an der Linie seine Mindestgröße behält, dann alle setzen
      const gap = p.gap ?? S.doc.gap;
      for (const { r: b, edge: e, with: w } of g.nb) {
        if (e === 'e') x1 = w ? Math.max(x1, b.x + MIN_FRAME) : Math.min(x1, b.x + b.w - MIN_FRAME - gap);
        if (e === 'w') x0 = w ? Math.min(x0, b.x + b.w - MIN_FRAME) : Math.max(x0, b.x + MIN_FRAME + gap);
        if (e === 's') y1 = w ? Math.max(y1, b.y + MIN_FRAME) : Math.min(y1, b.y + b.h - MIN_FRAME - gap);
        if (e === 'n') y0 = w ? Math.min(y0, b.y + b.h - MIN_FRAME) : Math.max(y0, b.y + MIN_FRAME + gap);
      }
      const boxes = new Map();
      for (const n of g.nb) {
        const b = boxes.get(n.key) || { ...n.r }, R = b.x + b.w, B = b.y + b.h;
        if (n.edge === 'e') { if (n.with) b.w = x1 - b.x; else { b.x = x1 + gap; b.w = R - b.x; } }
        if (n.edge === 'w') { if (n.with) { b.x = x0; b.w = R - x0; } else b.w = x0 - gap - b.x; }
        if (n.edge === 's') { if (n.with) b.h = y1 - b.y; else { b.y = y1 + gap; b.h = B - b.y; } }
        if (n.edge === 'n') { if (n.with) { b.y = y0; b.h = B - y0; } else b.h = y0 - gap - b.y; }
        boxes.set(n.key, b);
      }
      for (const [k, b] of boxes) setBox(p, k, b);
      setBox(p, g.slot, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      renderEditorKeepGesture(svg);
      showGuides(svg, gx, gy);
    } else if (g.type === 'draw') {
      const T = snapTargets(p, null), t = tol(), gx = [], gy = [];
      const snap = (v, list, out) => { const s = nearest([v], list, t); if (s) { out.push(s.t); return s.t; } return v; };
      const x0 = snap(Math.min(g.start.x, pt.x), T.xs, gx), x1 = snap(Math.max(g.start.x, pt.x), T.xs, gx);
      const y0 = snap(Math.min(g.start.y, pt.y), T.ys, gy), y1 = snap(Math.max(g.start.y, pt.y), T.ys, gy);
      g.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      let rb = svg.querySelector('#drawframe');
      if (!rb) { rb = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); rb.id = 'drawframe'; rb.setAttribute('fill', 'rgba(194,24,91,.12)'); rb.setAttribute('stroke', '#c2185b'); rb.setAttribute('stroke-width', '.5'); rb.setAttribute('stroke-dasharray', '2 1.2'); rb.setAttribute('pointer-events', 'none'); svg.appendChild(rb); }
      for (const k of ['x', 'y']) rb.setAttribute(k, g.box[k]);
      rb.setAttribute('width', Math.max(0, g.box.w)); rb.setAttribute('height', Math.max(0, g.box.h));
      showGuides(svg, gx, gy);
    } else if (g.type === 'swapdrag') {
      if (!drag.ghost) {
        const sl = slotOf(p, g.slot), gh = document.createElement('div'); gh.className = 'ghost';
        gh.innerHTML = `<img src="${RT.thumb[sl.photo]}" alt="">`; document.body.appendChild(gh); drag.ghost = gh;
      }
      drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
      const el = document.elementFromPoint(e.clientX, e.clientY), tgt = el && el.closest('#editor [data-slot]');
      const tk = tgt ? keyOf(tgt.dataset.slot) : null;
      g.target = tk != null && tk !== g.slot ? tk : null;
      highlightSlot(g.target, slotOf(p, g.slot).photo, 'swap');
    } else if (g.type === 'block') {
      const W = S.doc.w, H = S.doc.h, it = g.it;
      let x = clamp(it.x + dx, 0, W - it.w), y = clamp(it.y + dy, 0, H - it.h);
      const gx = [], gy = [];
      if (Math.abs(x + it.w / 2 - W / 2) < 2.5) { x = W / 2 - it.w / 2; gx.push(W / 2); }
      for (const m of [10, 15]) {
        if (Math.abs(x - m) < 1.5) { x = m; gx.push(m); }
        if (Math.abs(x + it.w - (W - m)) < 1.5) { x = W - m - it.w; gx.push(W - m); }
        if (Math.abs(y + it.h - (H - m)) < 1.5) { y = H - m - it.h; gy.push(H - m); }
      }
      g.x = x; g.y = y;
      g.el.setAttribute('transform', `translate(${x - it.x} ${y - it.y})`);
      showGuides(svg, gx, gy);
    }
  });

  const end = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size > 0) { if (g && g.type === 'pinch') { const [rest] = [...pointers.values()]; const sl = slotOf(curPage(), g.slot); g = { type: 'pan', slot: g.slot, start: rest, cx: sl.cx, cy: sl.cy, moved: true }; } return; }
    svg.classList.remove('dragging'); drag.block = false;
    const p = curPage(), gg = g; g = null;
    if (!gg || gg.type === 'cancel') return;
    if (gg.type === 'pendmove') gg.type = 'move';
    if (gg.type === 'pendswap') gg.type = 'tap';
    const cancelled = e.type === 'pointercancel';
    if (gg.type === 'draw') {
      const bx = gg.box, ok = gg.moved && !cancelled && bx && bx.w >= MIN_FRAME && bx.h >= MIN_FRAME;
      if (!ok) { if (gg.moved) { renderEditor(); if (bx) toast(_t('Zu klein für einen Rahmen.')); } return; }
      const over = slotRects(p).some(r => { const i = intersect(r, bx); return i && i.w * i.h > 1; });
      createFrame(bx, over ? S.doc.ovBorder : 0);                 // über anderen Rahmen: Einleger mit Rand
      return;
    }
    if (gg.type === 'swapdrag' && gg.moved) {
      if (drag.ghost) { drag.ghost.remove(); drag.ghost = null; }
      highlightSlot(null);
      if (gg.target != null && !cancelled) swapSlots(gg.slot, gg.target);
      return;
    }
    if (gg.type === 'block' && gg.moved) {
      const it = gg.it, W = S.doc.w, H = S.doc.h;
      const a = { ax: W - it.w > 0 ? gg.x / (W - it.w) : 0, ay: H - it.h > 0 ? gg.y / (H - it.h) : 0 };
      if (gg.kind === 'cal') { const st = calSettings(p).style; p.cal ||= {}; p.cal.pos ||= {}; p.cal.pos[st] = a; }
      else Object.assign(p.title, a);
      commit(); renderEditor(); updateThumb(); if (ui.tab === 'cal') renderPanelKeepScroll();
      return;
    }
    if ((gg.type === 'block' || gg.type === 'selblock') && !gg.moved) {
      ui.selBlock = gg.kind; ui.sel = null; ui.crop = null; renderEditor(); renderFrameBar();
      if (ui.tab !== (gg.kind === 'cal' ? 'cal' : 'title')) { ui.tab = gg.kind === 'cal' ? 'cal' : 'title'; renderPanel(); }
      return;
    }
    if ((gg.type === 'pan' || gg.type === 'pinch') && gg.moved) { commit(); updateThumb(); renderFrameBarMeta(); return; }
    if ((gg.type === 'move' || gg.type === 'resize') && gg.moved) { commit(); renderEditor(); updateThumb(); renderFrameBar(); renderPanelKeepScroll(); return; }
    if (gg.moved) { if (gg.type === 'move' && gg.lifted) renderEditor(); return; }
    // Doppeltippen (Finger) öffnet den Ausschnitt; ein einfacher Klick auf den ausgewählten Rahmen ändert nichts
    const now = Date.now(), dbl = e.pointerType !== 'mouse' && bindEditor._last && bindEditor._last.key === gg.slot && now - bindEditor._last.t < 380;
    bindEditor._last = { key: gg.slot, t: now };
    if (dbl && gg.slot != null) { setCrop(gg.slot); return; }
    if (gg.type === 'move') { if (gg.lifted) renderEditor(); return; }
    if (gg.type === 'tap' || gg.type === 'pan' || gg.type === 'swapdrag') {
      if (ui.swapFrom != null && ui.swapFrom !== gg.slot) { swapSlots(ui.swapFrom, gg.slot); return; }
      if (ui.armed) { placePhoto(gg.slot, ui.armed); return; }
      if (gg.type === 'pan') { if (gg.ghost) setCrop(null); return; } // Antippen außerhalb beendet den Ausschnitt-Modus
      selectSlot(gg.slot);
      const sl = slotOf(p, gg.slot);
      if (!(sl && sl.photo && S.photos[sl.photo]) && ui.tab !== 'photos' && window.innerWidth > 980) { ui.tab = 'photos'; renderPanel(); }
      return;
    }
    // Doppeltippen (Finger) auf eine freie Stelle legt dort einen Rahmen an
    if (gg.type === 'none' && e.pointerType !== 'mouse') {
      const lt = bindEditor._lastFree, near = lt && Math.hypot(lt.x - gg.start.x, lt.y - gg.start.y) < 6;
      bindEditor._lastFree = { x: gg.start.x, y: gg.start.y, t: now };
      if (near && now - lt.t < 380 && !viewOnly()) { bindEditor._lastFree = null; addFrameAt(gg.start); return; }
    }
    if (gg.type === 'none' && (ui.sel != null || ui.selBlock != null || ui.crop != null)) { ui.sel = null; ui.crop = null; ui.selBlock = null; ui.swapFrom = null; renderEditor(); renderFrameBar(); }
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('dblclick', (e) => {
    // Wegen der Zeigerbindung ist das Ziel oft das SVG selbst; daher das Element unter dem Zeiger suchen
    const hit = document.elementFromPoint(e.clientX, e.clientY), slotEl = hit && hit.closest('#editor [data-slot]');
    if (!slotEl) { if (!(hit && hit.closest('#editor [data-block]')) && !viewOnly()) addFrameAt(svgPoint(svg, e)); return; }   // freie Stelle: neuer Rahmen
    setCrop(keyOf(slotEl.dataset.slot));
  });
  svg.addEventListener('wheel', (e) => {
    if (ui.crop == null || viewOnly()) return;               // ohne Ausschnitt-Modus (oder beim Ansehen) scrollt die Seite normal
    const slotEl = e.target.closest('[data-slot]'); if (!slotEl || keyOf(slotEl.dataset.slot) !== ui.crop) return;
    const p = curPage(), k = ui.crop, sl = slotOf(p, k), ph = sl && S.photos[sl.photo]; if (!ph) return;
    e.preventDefault();
    zoomAt(rectOf(p, k), ph, sl, (sl.zoom || 1) * Math.exp(-e.deltaY * .0015), svgPoint(svg, e));
    liveImage(svg, k);
    clearTimeout(bindEditor._w); bindEditor._w = setTimeout(() => { commit(); renderEditor(); renderFrameBar(); updateThumb(); }, 350);
  }, { passive: false });
}
// Während einer Geste neu zeichnen, ohne die Zeigerbindung am SVG zu verlieren. Gelesen wird wie bei renderEditor
// als HTML: Der XML-Leser bricht bei einem einzigen unmaskierten Zeichen ab, und die Seite wäre beim Ziehen leer.
function renderEditorKeepGesture(svg) {
  const t = document.createElement('template');
  t.innerHTML = svgPage(curPage(), { mode: 'editor', showBleed: ui.showBleed, showBind: ui.showBind, showGuides: ui.showGuides, partner: ui.showPartner ? partnerOf(ui.page) : null });
  const fresh = t.content.firstElementChild; if (fresh) svg.replaceChildren(...fresh.childNodes);
}

// Strg bzw. ⌘ gedrückt: Fadenkreuz über der Seite, Ziehen legt einen Rahmen an
for (const ev of ['keydown', 'keyup']) document.addEventListener(ev, (e) => { const ed = document.getElementById('editor'); if (ed) ed.classList.toggle('drawmode', e.ctrlKey || e.metaKey); });
window.addEventListener('blur', () => { const ed = document.getElementById('editor'); if (ed) ed.classList.remove('drawmode'); });

/* ---------- Fotos ziehen (Leiste rechts und Monatsübersicht) ---------- */
const drag = { pend: null, active: false, ghost: null, ids: [], over: null };
document.addEventListener('pointerdown', (e) => {
  const t = e.target.closest('.thumb[data-photo]'); if (!t || e.button > 0 || e.target.closest('[data-lb]')) return;
  const id = t.dataset.photo;
  drag.pend = { x: e.clientX, y: e.clientY, id, el: t, type: e.pointerType, t0: Date.now(), pid: e.pointerId };
  clearTimeout(drag.lb);
  // Maus lange gedrückt halten, ohne zu ziehen: Foto groß ansehen (Finger: lange drücken zieht, dafür gibt es die Lupe)
  if (e.pointerType === 'mouse') drag.lb = setTimeout(() => { if (drag.pend && drag.pend.id === id && !drag.active) { drag.pend = null; openLightbox(id, t); } }, 550);
  if (e.pointerType !== 'mouse') {
    clearTimeout(drag.lp);
    drag.lp = setTimeout(() => { if (drag.pend && drag.pend.id === id) startDrag(e.clientX, e.clientY); }, 380);
  }
});
document.addEventListener('pointermove', (e) => {
  if (drag.active) { moveDrag(e.clientX, e.clientY); return; }
  if (drag.pend && Math.hypot(e.clientX - drag.pend.x, e.clientY - drag.pend.y) > 6) clearTimeout(drag.lb);
  const p = drag.pend; if (!p) return;
  const d = Math.hypot(e.clientX - p.x, e.clientY - p.y);
  if (p.type === 'mouse' && d > 6) startDrag(e.clientX, e.clientY);
  else if (p.type !== 'mouse' && d > 10) { clearTimeout(drag.lp); drag.pend = null; }
});
document.addEventListener('touchmove', (e) => { if (drag.active || drag.block) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => { if (e.target.closest('.thumb')) e.preventDefault(); });
function startDrag(x, y) {
  const p = drag.pend; if (!p) return;
  if (viewOnly()) { drag.pend = null; viewOnlyHint(); return; }
  drag.active = true;
  drag.ids = ui.view === 'photos' && ui.photoSel.has(p.id) ? [...ui.photoSel] : [p.id];
  const g = document.createElement('div'); g.className = 'ghost';
  g.innerHTML = `<img src="${RT.thumb[p.id]}" alt="">${drag.ids.length > 1 ? `<span>${drag.ids.length}</span>` : ''}`;
  document.body.appendChild(g); drag.ghost = g;
  if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) { /* egal */ }
  moveDrag(x, y);
}
function moveDrag(x, y) {
  drag.ghost.style.left = x + 'px'; drag.ghost.style.top = y + 'px';
  const el = document.elementFromPoint(x, y);
  const tgt = el && (el.closest('#editor [data-slot]') || el.closest('[data-bucket]'));
  if (drag.over && drag.over !== tgt) drag.over.classList && drag.over.classList.remove('over');
  drag.over = tgt;
  if (tgt && tgt.dataset.bucket != null) tgt.classList.add('over');
  if (tgt && tgt.dataset.slot != null) { if (drag.hl !== tgt.dataset.slot) { drag.hl = tgt.dataset.slot; highlightSlot(keyOf(tgt.dataset.slot), drag.ids[0]); } }
  else if (drag.hl != null) { drag.hl = null; highlightSlot(null); }
}
// Ziel beim Ziehen zeigen: das neue Foto erscheint als Vorschau im Rahmen
function highlightSlot(key, photoId, mode = 'place') {
  const svg = $('#editor'); if (!svg) return;
  const old = svg.querySelector('#drophl'); if (old) old.remove();
  if (key == null) return;
  const p = curPage(), r = rectOf(p, key); if (!r) return;
  const ph = photoId && S.photos[photoId], sl = slotOf(p, key), replaces = sl && sl.photo && S.photos[sl.photo] && sl.photo !== photoId;
  const NS = 'http://www.w3.org/2000/svg', gEl = document.createElementNS(NS, 'g');
  gEl.id = 'drophl'; gEl.setAttribute('pointer-events', 'none');
  let h = `<clipPath id="drophlc"><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/></clipPath>`;
  if (ph) h += `<g clip-path="url(#drophlc)"><image href="${esc(RT.prev[ph.id] || RT.thumb[ph.id])}" ${imgAttrs(placeImage(r, ph, newSlot()))} preserveAspectRatio="none" opacity=".9"/></g>`;
  h += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="none" stroke="#c2185b" stroke-width="1.4"/>`;
  const vis = intersect(r, { x: 0, y: 0, w: S.doc.w, h: S.doc.h }) || r, fs = Math.max(3.5, Math.min(7, vis.w / 14));
  const label = esc(mode === 'swap' ? _t('Fotos tauschen') : replaces ? _t('Ersetzt das Foto') : _t('Hier einsetzen'));
  h += `<rect x="${vis.x + vis.w / 2 - fs * 4.6}" y="${vis.y + vis.h / 2 - fs * .95}" width="${fs * 9.2}" height="${fs * 1.6}" rx="${fs * .3}" fill="#c2185b"/><text x="${vis.x + vis.w / 2}" y="${vis.y + vis.h / 2 + fs * .2}" font-size="${fs}" fill="#fff" text-anchor="middle" font-weight="600">${label}</text>`;
  gEl.innerHTML = h; svg.appendChild(gEl);
}
document.addEventListener('pointerup', (e) => {
  clearTimeout(drag.lp); clearTimeout(drag.lb);
  if (drag.active) {
    const tgt = drag.over;
    drag.ghost.remove(); drag.ghost = null; drag.active = false; drag.hl = null;
    if (tgt && tgt.classList) tgt.classList.remove('over');
    if (tgt && tgt.dataset.slot != null) { highlightSlot(null); placePhoto(keyOf(tgt.dataset.slot), drag.ids[0]); }
    else if (tgt && tgt.dataset.bucket != null) moveToMonth(drag.ids, +tgt.dataset.bucket);
    else highlightSlot(null);
    drag.pend = null; drag.over = null;
    return;
  }
  const p = drag.pend; drag.pend = null;
  if (p && e.target.closest('.thumb[data-photo]') === p.el) photoTap(p.id, e);
});
document.addEventListener('pointercancel', () => { clearTimeout(drag.lp); if (drag.active) { drag.ghost.remove(); drag.ghost = null; drag.active = false; highlightSlot(null); } drag.pend = null; drag.over = null; });
/* ---------- Monat in der Seitenleiste ziehen: auf einen anderen Monat fallen lassen verschiebt ihn dorthin ----------
   Maus: einfach ziehen. Finger: lange drücken, dann ziehen (vorher bewegt heißt scrollen). */
const pgDrag = { pend: null, active: false, ghost: null, over: null, from: null, done: 0 };
const stripMonth = (k) => { const v = viewOf(k); return v.month != null && v.part !== 'more' ? v.month : null; };
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('#strip .pg'); if (!b || e.button > 0 || viewOnly()) return;
  const m = stripMonth(b.dataset.v); if (m == null) return;
  pgDrag.pend = { x: e.clientX, y: e.clientY, m, el: b, touch: e.pointerType !== 'mouse' };
  if (pgDrag.pend.touch) { clearTimeout(pgDrag.lp); pgDrag.lp = setTimeout(() => { if (pgDrag.pend) startPgDrag(pgDrag.pend.x, pgDrag.pend.y); }, 420); }
});
document.addEventListener('pointermove', (e) => {
  const p = pgDrag.pend; if (!p) return;
  if (!pgDrag.active) {
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) return;
    if (p.touch) { clearTimeout(pgDrag.lp); pgDrag.pend = null; return; }
    startPgDrag(e.clientX, e.clientY);
  }
  movePgDrag(e.clientX, e.clientY);
});
document.addEventListener('pointerup', () => endPgDrag(true));
document.addEventListener('pointercancel', () => endPgDrag(false));
// Der Klick nach dem Loslassen ist kein Seitenwechsel
document.addEventListener('click', (e) => { if (Date.now() - pgDrag.done < 400 && e.target.closest('#strip')) { e.stopPropagation(); e.preventDefault(); } }, true);
function startPgDrag(x, y) {
  const p = pgDrag.pend; pgDrag.active = true; pgDrag.from = p.m; drag.block = true;
  const g = document.createElement('div'); g.className = 'ghost pg-ghost';
  g.innerHTML = `${p.el.querySelector('svg').outerHTML}<span></span>`; document.body.appendChild(g); pgDrag.ghost = g;
  p.el.classList.add('pg-dragging');
  if (p.touch && navigator.vibrate) try { navigator.vibrate(12); } catch (err) { /* egal */ }
  movePgDrag(x, y);
}
function movePgDrag(x, y) {
  const g = pgDrag.ghost; g.style.left = x + 'px'; g.style.top = y + 'px';
  const hit = document.elementFromPoint(x, y), t = hit && hit.closest('#strip .pg'), m = t ? stripMonth(t.dataset.v) : null;
  const over = m != null && m !== pgDrag.from ? t : null;
  if (pgDrag.over !== over) { if (pgDrag.over) pgDrag.over.classList.remove('pg-drop'); if (over) over.classList.add('pg-drop'); pgDrag.over = over; }
  g.querySelector('span').textContent = over ? `${MONTHS[pgDrag.from]} → ${MONTHS[m]}` : MONTHS[pgDrag.from];
  // am Rand der Leiste weiterscrollen
  const s = $('#strip'), r = s.getBoundingClientRect(), wide = s.scrollWidth > s.clientWidth + 1;
  if (wide) s.scrollLeft += x < r.left + 40 ? -14 : x > r.right - 40 ? 14 : 0;
  else s.scrollTop += y < r.top + 40 ? -14 : y > r.bottom - 40 ? 14 : 0;
}
function endPgDrag(drop) {
  clearTimeout(pgDrag.lp);
  const was = pgDrag.active, over = pgDrag.over, from = pgDrag.from, src = pgDrag.pend && pgDrag.pend.el;
  pgDrag.pend = null;
  if (!was) return;
  pgDrag.ghost.remove(); pgDrag.ghost = null; pgDrag.active = false; pgDrag.over = null; drag.block = false; pgDrag.done = Date.now();
  if (src) src.classList.remove('pg-dragging');
  if (over) over.classList.remove('pg-drop');
  if (drop && over) moveMonth(from, stripMonth(over.dataset.v));
}
function photoTap(id, e) {
  if (ui.view === 'photos') {
    if (ui.photoSel.has(id)) { ui.photoSel.delete(id); if (ui.photoFocus === id) ui.photoFocus = [...ui.photoSel].pop() || null; }
    else { ui.photoSel.add(id); ui.photoFocus = id; }
    renderPhotos();
  } else if (ui.view === 'design') {
    if (ui.sel != null && slotOf(curPage(), ui.sel) && !ui.armed) { placePhoto(ui.sel, id); return; }
    ui.armed = ui.armed === id ? null : id;
    renderPanelKeepScroll(); renderFrameBar();
    if (ui.armed) toast(_t('Jetzt auf einen Rahmen tippen.'));
  }
}

/* ---------- Tastatur ---------- */
document.addEventListener('keydown', (e) => {
  if (document.querySelector('[aria-modal="true"]')) return;   // Dialog oder Wand offen: die Tasten gehören dorthin
  const ae = document.activeElement, inField = /INPUT|TEXTAREA|SELECT/.test(ae && ae.tagName) && !(ae.type === 'range' && e.key === 'Escape');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inField) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !inField) { e.preventDefault(); redo(); return; }
  if (inField || ui.view !== 'design') return;
  if (e.key === 'Escape') {
    if (ui.crop != null) ui.crop = null; else { ui.sel = null; ui.selBlock = null; ui.swapFrom = null; ui.armed = null; }
    renderEditor(); renderFrameBar();
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && ui.sel != null) { ACTIONS.unslot(); }
  // Pfeiltasten verschieben den ausgewählten Rahmen (mit Umschalt in 5-mm-Schritten)
  if (ui.sel != null && ui.crop == null && e.key.startsWith('Arrow') && !e.altKey) {
    e.preventDefault();
    const p = curPage(), r = rectOf(p, ui.sel), st = e.shiftKey ? 5 : .5;
    const dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, dy = e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0;
    setBox(p, ui.sel, { x: r.x + dx, y: r.y + dy, w: r.w, h: r.h });
    renderEditor(); clearTimeout(bindEditor._k); bindEditor._k = setTimeout(() => { commit(); updateThumb(); renderFrameBar(); }, 400);
  }
  // Blättern; die Taste scrollt dabei nicht noch nebenbei die Seitenleiste oder die Seite
  if (e.key === 'PageDown' || (e.key === 'ArrowRight' && e.altKey)) { e.preventDefault(); ACTIONS.nextpage(); }
  if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && e.altKey)) { e.preventDefault(); ACTIONS.prevpage(); }
});

// Rahmen, die an der gezogenen Kante im Bildabstand anliegen (nur Rahmen, die nicht über anderen liegen)
/* Nachbarn beim Ändern der Größe: Die gezogene Kante wirkt wie eine Trennlinie. Rahmen jenseits der Linie (im Abstand
   des Bildabstands) und Rahmen, deren Kante auf derselben Linie liegt, gehen mit – auch über Eck (links ein hoher
   Rahmen, rechts zwei übereinander). So entstehen weder Überlappungen noch Lücken. edge: Seite der Linie,
   with: true für Rahmen auf derselben Seite wie der gezogene. */
function neighbours(p, key, corner) {
  const r0 = rectOf(p, key), gap = p.gap ?? S.doc.gap, out = [], tol = .8;
  if (!isTile(r0)) return out;
  const all = slotRects(p).filter(r => r.i !== key && isTile(r));
  const vov = (a, b) => a.y < b.y + b.h - .5 && a.y + a.h > b.y + .5, hov = (a, b) => a.x < b.x + b.w - .5 && a.x + a.w > b.x + .5;
  const edge = { e: r => r.x + r.w, w: r => r.x, s: r => r.y + r.h, n: r => r.y }, opp = { e: 'w', w: 'e', s: 'n', n: 's' };
  for (const side of ['e', 'w', 's', 'n']) {
    if (!corner.includes(side)) continue;
    const ov = side === 'e' || side === 'w' ? vov : hov, L = edge[side](r0), M = L + (side === 'e' || side === 's' ? gap : -gap);
    const same = [r0], other = [];
    for (let grew = true; grew;) {
      grew = false;
      for (const r of all) {
        if (same.includes(r) || other.includes(r)) continue;
        if (Math.abs(edge[opp[side]](r) - M) < tol && same.some(x => ov(r, x))) { other.push(r); grew = true; }
        else if (Math.abs(edge[side](r) - L) < tol && other.some(x => ov(r, x))) { same.push(r); grew = true; }
      }
    }
    // ohne Nachbarn jenseits der Linie bleibt es beim gezogenen Rahmen allein
    for (const r of other) out.push({ key: r.i, r: { ...r }, edge: side });
    for (const r of same.slice(1)) out.push({ key: r.i, r: { ...r }, edge: side, with: true });
  }
  return out;
}
