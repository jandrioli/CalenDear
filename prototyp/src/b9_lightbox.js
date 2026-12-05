/* ---------- Große Ansicht eines Fotos ----------
   Öffnen: Lupe am Vorschaubild, mit der Maus lange drücken oder Leertaste auf einem Vorschaubild.
   ←/→ blättert durch die Fotos derselben Liste, F merkt als Favorit, X sortiert aus (Rückgängig möglich),
   Esc oder Leertaste schließt. So lässt sich ein voller Monat zügig sichten; Würfel und Automatik bevorzugen Favoriten. */
const LB = { el: null, ids: [], i: 0, ret: null };
const LB_ZOOM = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="6.5" cy="6.5" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 10l4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const lbButton = (id) => `<span class="b zoom" data-lb="${id}" title="${esc(_t('Groß ansehen (Leertaste)'))}">${LB_ZOOM}</span>`;

function openLightbox(id, from) {
  const scope = (from && from.closest('#v-photos, #tabBody, [role="dialog"]')) || document.body;
  const ids = [...new Set([...scope.querySelectorAll('.thumb[data-photo]')].map(t => t.dataset.photo))].filter(x => S.photos[x]);
  LB.ids = ids.includes(id) ? ids : [id]; LB.i = LB.ids.indexOf(id);
  if (!LB.el) {
    const el = document.createElement('div'); el.className = 'lightbox'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', _t('Foto groß ansehen'));
    el.innerHTML = `<button class="lb-close" data-lb-act="close" aria-label="${esc(_t('Schließen'))}">×</button>
      <button class="lb-nav prev" data-lb-act="prev" aria-label="${esc(_t('Voriges Foto'))}">‹</button>
      <figure class="lb-fig"><img class="lb-img" alt=""></figure>
      <button class="lb-nav next" data-lb-act="next" aria-label="${esc(_t('Nächstes Foto'))}">›</button>
      <div class="lb-bar"></div>`;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lb-act]');
      if (b) { lbAct(b.dataset.lbAct); return; }
      if (e.target === el || e.target.classList.contains('lb-fig')) closeLightbox();   // daneben klicken schließt
    });
    let sx = null;
    el.addEventListener('pointerdown', (e) => { sx = e.pointerType === 'mouse' ? null : e.clientX; });
    el.addEventListener('pointerup', (e) => { if (sx != null && Math.abs(e.clientX - sx) > 50) lbAct(e.clientX < sx ? 'next' : 'prev'); sx = null; });
    LB.ret = document.activeElement;
    document.body.appendChild(el); LB.el = el;
    document.addEventListener('keydown', lbKey, true);
  }
  drawLightbox();
  LB.el.querySelector('[data-lb-act="next"]').focus();
}
function drawLightbox() {
  const id = LB.ids[LB.i], ph = S.photos[id]; if (!ph) { closeLightbox(); return; }
  const img = LB.el.querySelector('.lb-img'), big = RT.prev[id] || RT.thumb[id] || '';
  // erst das kleine Bild (sofort da), dann das große, sobald es geladen ist
  if (img.dataset.id !== id) { img.src = RT.thumb[id] || big; img.dataset.id = id; }
  if (big && img.src !== big) { const im = new Image(); im.onload = () => { if (img.dataset.id === id) img.src = big; }; im.src = big; }
  const pages = usage()[id] || [], date = ph.date ? localDate(ph.date).toLocaleDateString(locale()) : '';
  const facts = [ph.month >= 0 ? MONTHS[ph.month] : _t('ohne Monat'), date, ph.w && ph.h ? `${ph.w} × ${ph.h} px` : '',
    pages.length ? _t('auf {pages}', { pages: pages.map(pageLabel).join(', ') }) : _t('noch nicht im Kalender')].filter(Boolean);
  LB.el.querySelector('.lb-bar').innerHTML = `<div class="lb-info"><b>${esc(ph.caption || ph.name)}</b><span>${esc(facts.join(' · '))}</span></div>
    <div class="lb-tools"><span class="muted">${LB.i + 1} / ${LB.ids.length}</span>
      <button class="btn small ${ph.fav ? 'primary' : ''}" data-lb-act="fav" aria-pressed="${!!ph.fav}" title="${esc(_t('Taste F'))}">${ph.fav ? _t('★ Favorit') : _t('☆ Favorit')}</button>
      <button class="btn small" data-lb-act="aside" title="${esc(_t('Taste X'))}" ${pages.length ? 'disabled' : ''}>${_t('Aussortieren')}</button></div>`;
  LB.el.querySelector('.prev').disabled = LB.i === 0;
  LB.el.querySelector('.next').disabled = LB.i === LB.ids.length - 1;
}
function lbAct(a) {
  const id = LB.ids[LB.i], ph = S.photos[id];
  if (a === 'close') { closeLightbox(); return; }
  if (a === 'prev' && LB.i > 0) { LB.i--; drawLightbox(); }
  if (a === 'next' && LB.i < LB.ids.length - 1) { LB.i++; drawLightbox(); }
  if (a === 'fav' && ph) { if (viewOnly()) { viewOnlyHint(); return; } ph.fav = !ph.fav; commit(); drawLightbox(); }
  if (a === 'aside' && ph) {
    if (viewOnly()) { viewOnlyHint(); return; }
    if ((usage()[id] || []).length) { toast(_t('Das Foto steht im Kalender; erst dort herausnehmen.')); return; }
    delete S.photos[id]; if (S.doc.crops) delete S.doc.crops[id];
    commit();
    LB.ids.splice(LB.i, 1); LB.i = Math.min(LB.i, LB.ids.length - 1);
    toast(_t('„{name}“ aussortiert.', { name: ph.name }), 5000, { label: _t('Rückgängig'), fn: () => { undo(); if (LB.el) { LB.ids.splice(LB.i, 0, id); drawLightbox(); } } });
    if (!LB.ids.length) closeLightbox(); else drawLightbox();
  }
}
function lbKey(e) {
  if (!LB.el) return;
  const k = e.key, map = { Escape: 'close', ' ': 'close', ArrowLeft: 'prev', ArrowRight: 'next', f: 'fav', F: 'fav', x: 'aside', X: 'aside', Delete: 'aside' };
  if (!map[k] || (k === ' ' && e.target.closest && e.target.closest('.lb-tools'))) return;
  e.preventDefault(); e.stopPropagation(); lbAct(map[k]);
}
function closeLightbox() {
  if (!LB.el) return;
  document.removeEventListener('keydown', lbKey, true);
  LB.el.remove(); LB.el = null;
  if (ui.view === 'photos') renderPhotos(); else if (ui.view === 'design') renderPanelKeepScroll();
  const back = LB.ret && LB.ret.dataset && LB.ret.dataset.photo && document.querySelector(`.thumb[data-photo="${LB.ret.dataset.photo}"]`);
  if (back) back.focus({ preventScroll: true });
}
// Lupe am Vorschaubild; Leertaste auf einem Vorschaubild
document.addEventListener('click', (e) => {
  const z = e.target.closest('[data-lb]'); if (!z) return;
  e.preventDefault(); e.stopPropagation(); openLightbox(z.dataset.lb, z);
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key !== ' ' || LB.el || document.querySelector('[aria-modal="true"]')) return;
  const t = document.activeElement && document.activeElement.closest && document.activeElement.closest('.thumb[data-photo]');
  if (t) { e.preventDefault(); openLightbox(t.dataset.photo, t); }
});
