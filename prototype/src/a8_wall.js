/* ---------- On the wall: flip through the finished calendar as if hung up ---------- */
// A view is what you see when it hangs: the main page at the bottom; when “unfolded”, the back of the previous sheet on top.
function wallViews() {
  const mode = viewModeOf(), out = [];
  for (const k of pageKeys()) {
    const v = viewOf(k);
    if (mode === 'opened') {
      if (v.part === 'lower') out.push({ main: k, upper: partnerOf(k), label: `${MONTHS[v.month]} ${S.doc.year}` });
      else if (v.part === 'cover' || v.part === 'blank' || isIndex(k)) out.push({ main: k, upper: null, label: pageLabel(k) });
      continue;
    }
    if (isBack(k)) continue;
    const both = mode === 'alternative' && v.part === 'front' && S.pages[k + '-b'], month = `${MONTHS[v.month]} ${S.doc.year}`;
    out.push({ main: k, upper: null,
      label: v.month == null ? pageLabel(k) : v.part === 'more' ? _t('{month} {year}, extra photo', { month: MONTHS[v.month], year: S.doc.year }) : both ? `${month} · ${_t('Photo A')}` : month });
    // Two pictures per month: after picture A, paging shows the back of the same sheet (picture B), then the next month
    if (both) out.push({ main: k + '-b', upper: null, turn: k, label: `${month} · ${_t('Photo B')}` });
  }
  return out;
}
const wall = { el: null, i: 0, busy: false };
const WALL_SHADOW = '0 14px 28px rgba(0,0,0,.22), 0 2px 4px rgba(0,0,0,.18)', WALL_NO_SHADOW = '0 14px 28px rgba(0,0,0,0), 0 2px 4px rgba(0,0,0,0)';   // like .wall-sheet
const reduceMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function pageSvg(key) { return S.pages[key] ? svgPage(S.pages[key], { mode: 'proof', showBind: true }) : ''; }

function openWall() {
  const views = wallViews(); if (!views.length) return;
  const i = views.findIndex(v => v.main === ui.page || v.upper === ui.page);
  wall.i = i >= 0 ? i : Math.max(0, views.findIndex(v => pageMonth(v.main) != null));
  const el = document.createElement('div'); el.className = 'wall'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', _t('Calendar on the wall'));
  el.innerHTML = `<div class="wall-light" aria-hidden="true"></div>
    <button class="wall-close" data-wall="close" aria-label="${esc(_t('Close'))}">×</button>
    ${typeof proofAvailable === 'function' && proofAvailable() ? `<button class="wall-proof" data-wall="proof" aria-pressed="${!!ui.proof}" title="${esc(_t('Show colors the way they will look printed with the print profile (soft proof)'))}">${esc(_t('Print preview'))}</button>` : ''}
    <div class="wall-stage"><div class="wall-cal" id="wallCal"></div></div>
    <div class="wall-nav">
      <button class="wall-btn" data-wall="prev" aria-label="${esc(_t('Previous month'))}">‹</button>
      <div class="wall-label"><b id="wallLabel"></b><span id="wallCount"></span></div>
      <button class="wall-btn" data-wall="next" aria-label="${esc(_t('Next month'))}">›</button>
    </div>
    <div class="wall-hint">${esc(matchMedia('(pointer: coarse)').matches ? _t('Swipe or tap the sheet to turn the page') : _t('Click the sheet, swipe or use the arrow keys to turn the page · Esc closes'))}</div>`;
  document.body.appendChild(el); wall.el = el;
  document.documentElement.classList.add('wall-open');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wall]');
    if (b) { const a = b.dataset.wall; if (a === 'close') closeWall(); else if (a === 'proof') setProof({ proof: !ui.proof }).then(() => b.setAttribute('aria-pressed', !!ui.proof)); else flip(a === 'next' ? 1 : -1); return; }
    if (e.target.closest('.wall-cal') && !wall.swiped) flip(1);
  });
  // Swipe: up or left pages forward, down or right pages back
  let sx = 0, sy = 0;
  el.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; wall.swiped = false; });
  el.addEventListener('pointerup', (e) => {
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 40) { wall.swiped = true; flip((Math.abs(dy) > Math.abs(dx) ? dy : dx) < 0 ? 1 : -1); setTimeout(() => wall.swiped = false, 50); }
  });
  document.addEventListener('keydown', wallKey, true);
  window.addEventListener('resize', renderWall);
  renderWall();
  if (!reduceMotion()) $('#wallCal').animate([{ transform: 'rotate(-1.4deg)' }, { transform: 'rotate(.7deg)' }, { transform: 'rotate(-.25deg)' }, { transform: 'rotate(0)' }], { duration: 1600, easing: 'ease-out' });
  el.querySelector('[data-wall="next"]').focus();
}
function closeWall() {
  if (!wall.el) return;
  wall.el.remove(); wall.el = null;
  document.documentElement.classList.remove('wall-open');
  document.removeEventListener('keydown', wallKey, true);
  window.removeEventListener('resize', renderWall);
}
function wallKey(e) {
  if (!wall.el) return;
  if (e.key === 'Escape') { e.stopPropagation(); closeWall(); }
  else if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key) || (e.key === ' ' && !(e.target.closest && e.target.closest('button')))) { e.preventDefault(); e.stopPropagation(); flip(1); }
  else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); flip(-1); }
}
// Page size such that the view (one or two pages high) fits the screen
function wallSize(two) {
  const W = S.doc.w, H = S.doc.h, ah = innerHeight * (innerWidth < 600 ? .66 : .74), aw = innerWidth * .9;
  const ph = Math.min(two ? ah / 2 : ah, aw * H / W);
  return { pw: ph * W / H, ph };
}
function wallParts(v) {
  const two = viewModeOf() === 'opened' && v.upper != null;
  return { two, main: v.main, upper: v.upper };
}
function renderWall() {
  if (!wall.el) return;
  const views = wallViews(); wall.i = clamp(wall.i, 0, views.length - 1);
  const v = views[wall.i], { two, main, upper } = wallParts(v), { pw, ph } = wallSize(viewModeOf() === 'opened');
  const cal = $('#wallCal');
  cal.style.width = pw + 'px';
  cal.innerHTML = (two ? `<div class="wall-sheet" style="height:${ph}px">${pageSvg(upper)}</div>` : viewModeOf() === 'opened' ? `<div class="wall-sheet ghost" style="height:${ph}px"></div>` : '')
    + `<div class="wall-sheet" id="wallMain" style="height:${ph}px">${pageSvg(main)}</div>`
    + wireSvg(pw, ph, viewModeOf() === 'opened' ? ph : 0);
  { const l = $('#wallLabel'); l.textContent = v.label; l.title = v.label; }       // long names shortened, full in the tooltip
  $('#wallCount').textContent = ` ${wall.i + 1} / ${views.length}`;
  wall.el.querySelector('[data-wall="prev"]').disabled = wall.i === 0;
  wall.el.querySelector('[data-wall="next"]').disabled = wall.i === views.length - 1;
}
// Wire binding (Wire-O) over the row of holes; in the middle when “unfolded”
function wireSvg(pw, ph, y0) {
  const B = S.doc.bind; if (B.type === 'none') return '';
  const k = pw / S.doc.w, c = bindingConf(B.type), loopH = (c.cy + c.hh / 2 + 3) * k * (y0 ? 2 : 1);
  const top = y0 ? y0 - loopH / 2 : -3 * k;
  let s = `<svg class="wall-wire" style="top:${top}px;height:${loopH}px" width="${pw}" height="${loopH}" aria-hidden="true"><defs><linearGradient id="wireg" x1="0" x2="1"><stop offset="0" stop-color="#5d646b"/><stop offset=".45" stop-color="#e9edf0"/><stop offset="1" stop-color="#6d747b"/></linearGradient></defs>`;
  for (const x of holePositions()) {
    for (const dx of [-.9, .9]) s += `<rect x="${(x + dx) * k - .55 * k}" y="${.5 * k}" width="${1.1 * k}" height="${loopH - 1 * k}" rx="${.55 * k}" fill="url(#wireg)"/>`;
  }
  return s + '</svg>';
}
// Pictures A and B are on the same sheet: between them the sheet is turned over, not flipped up
function turnTo(j) {
  const main = $('#wallMain'), dir = j > wall.i ? 1 : -1;
  wall.busy = true;
  main.animate([{ transform: 'rotateY(0)' }, { transform: `rotateY(${90 * dir}deg)` }], { duration: 260, easing: 'ease-in' }).finished.then(() => {
    wall.i = j; renderWall(); const m2 = $('#wallMain');
    return m2.animate([{ transform: `rotateY(${-90 * dir}deg)` }, { transform: 'rotateY(0)' }], { duration: 260, easing: 'ease-out' }).finished;
  }).catch(() => {}).finally(() => { wall.busy = false; if (wall.queued) { const q = wall.queued; wall.queued = 0; flip(q); } });
}
// Flipping: the sheet rotates upwards around the binding.
// Unfolded: the back of the previous month page becomes the upper part of the next view.
async function flip(dir) {
  const views = wallViews(), j = wall.i + dir;
  if (wall.busy) { wall.queued = dir; return; }                  // don't swallow quick clicks
  if (j < 0 || j >= views.length) return;
  const cur = views[wall.i], nxt = views[j], opened = viewModeOf() === 'opened';
  if (reduceMotion()) { wall.i = j; renderWall(); return; }
  if (cur.turn === nxt.main || nxt.turn === cur.main) { turnTo(j); return; }
  wall.busy = true;
  const { pw, ph } = wallSize(opened), cal = $('#wallCal');
  const a = dir > 0 ? cur : nxt, b = dir > 0 ? nxt : cur;           // a comes before b
  // The sheet between a and b: on the front the main page of a, on the back (unfolded) the upper part of b.
  // Beneath it lie the upper part of a at the top and the main page of b at the bottom.
  const staticUpper = opened ? a.upper : null, leafFront = a.main, leafBack = opened ? b.upper : null;
  cal.innerHTML = (opened ? `<div class="wall-sheet${staticUpper ? '' : ' ghost'}" style="height:${ph}px">${staticUpper ? pageSvg(staticUpper) : ''}</div>` : '')
    + `<div class="wall-sheet" style="height:${ph}px">${pageSvg(b.main)}</div>`
    + wireSvg(pw, ph, opened ? ph : 0)
    + `<div class="wall-leaf" style="top:${opened ? ph : 0}px;height:${ph}px"><div class="face front">${pageSvg(leafFront)}<i class="shade"></i></div><div class="face back">${leafBack ? pageSvg(leafBack) : '<div class="paper-back"></div>'}<i class="shade"></i></div></div>`;
  const leaf = cal.querySelector('.wall-leaf'), shades = cal.querySelectorAll('.shade');
  const frames = dir > 0 ? [{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(180deg)' }] : [{ transform: 'rotateX(180deg)' }, { transform: 'rotateX(0deg)' }];
  const opts = { duration: 950, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'forwards' };   // hold the end state until redrawn
  const anim = [leaf.animate(frames, opts)];
  shades.forEach(sh => anim.push(sh.animate([{ opacity: 0 }, { opacity: .45 }, { opacity: 0 }], opts)));
  // Without a back (single-sided, or the view has no upper part) the sheet fades out or in, as does the upper part
  const fade = dir > 0 ? [{ opacity: 1 }, { opacity: 1, offset: .7 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1, offset: .3 }, { opacity: 1 }];
  const sheets = cal.querySelectorAll('.wall-sheet'), lower = sheets[sheets.length - 1], upperEl = opened ? sheets[0] : null;
  if (!opened || !leafBack) anim.push(leaf.animate(fade, opts));
  if (opened && !leafBack) anim.push(upperEl.animate(fade, opts));
  // Shadows: while the sheet lies on a page, only the sheet casts one. The page it lifts off gradually gets its shadow,
  // the page it falls onto gives its shadow up – otherwise two shadows would overlap at the start and at the end.
  const from = dir > 0 ? lower : upperEl, onto = dir > 0 ? upperEl : lower;
  if (from) anim.push(from.animate([{ boxShadow: WALL_NO_SHADOW }, { boxShadow: WALL_SHADOW }], opts));
  if (onto) anim.push(onto.animate([{ boxShadow: WALL_SHADOW }, { boxShadow: WALL_NO_SHADOW }], opts));
  await Promise.all(anim.map(x => x.finished)).catch(() => {});
  wall.i = j; wall.busy = false; renderWall();
  if (wall.queued) { const q = wall.queued; wall.queued = 0; flip(q); }
}

init();
