/* ---------- Print PDF via the local service ----------
   Choose a print profile (bundled or the print shop's ICC file), have the print PDF generated and show the
   check report. The UI lays out the pages, the service converts the photos with LittleCMS, writes
   PDF/X-1a or PDF/X-4 and checks the result. Plus the print view (soft proof): editor, light table
   and wall show photos and colours as they will look when printed with the print profile.
   Only available when the app is served by the service. */
const PRN = { list: [], loaded: false, result: null, tune: {} };
// Print compensation (paper doesn't glow, less contrast): curve and sharpening per profile from the service
const tuneOn = () => S.doc.printTune !== false;
async function loadTune(pr) {
  if (!pr || PRN.tune[pr.id]) return PRN.tune[pr && pr.id];
  try { PRN.tune[pr.id] = await api(`printers/${encodeURIComponent(pr.id)}/tune`); } catch (e) { PRN.tune[pr.id] = null; }
  return PRN.tune[pr.id];
}
const printTuneLut = () => { const pr = printerOf(), t = pr && tuneOn() && PRN.tune[pr.id]; return t ? t.lut : null; };

async function loadPrinters() {
  try { PRN.list = await api('printers'); } catch (e) { PRN.list = []; }
  PRN.loaded = true;
}
const usablePrinters = () => PRN.list.filter(p => p.available);
const printerOf = () => usablePrinters().find(p => p.id === S.doc.printer) || usablePrinters()[0] || null;
// PDF/X standard of the print PDF; ICC v4 profiles only work with PDF/X-4
const pdfxOf = (pr = printerOf()) => (pr && pr.iccVersion >= 4) ? 'x4' : (S.doc.pdfx === 'x4' ? 'x4' : 'x1a');

/* ----- Print view (soft proof) ----- */
const PROOF = { colors: null, key: '' };
const proofAvailable = () => !!(SVC.pid && PRN.loaded && printerOf());
const proofOn = () => !!(ui.proof && proofAvailable());
const proofLabel = () => { const pr = printerOf(); return pr ? _t('Print preview: {profile}', { profile: pr.condition || pr.name }) + (ui.proofPaper !== false ? ' · ' + _t('paper white') : '') : ''; };
// Image URL for the print view; copies share the file with the original
function proofUrl(id, small) {
  const pr = printerOf(), ph = S.photos[id];
  const a = SVC.assets[id] || (ph && ph.copyOf && SVC.assets[ph.copyOf]);
  if (!pr || !a) return null;
  const adj = compileAdjust(adjOf(id)), aq = adj ? '&adj=' + encodeURIComponent(adj.m.map(v => +v.toFixed(4)).join(',') + ';' + adj.lut.map(v => +v.toFixed(4)).join(',')) : '';
  const fx = fxOf(id, false);
  return `api/${PP(`/assets/${a.id}/proof`)}?printer=${encodeURIComponent(pr.id)}&size=${small ? 360 : 1600}&paper=${ui.proofPaper !== false ? 1 : 0}&gamut=${ui.proofGamut ? 1 : 0}${tuneOn() ? '&tune=1' : ''}${aq}${fx ? '&fx=' + fx : ''}&v=${a.contentHash.slice(0, 12)}${SVC.token ? '&token=' + encodeURIComponent(SVC.token) : ''}`;
}
// Vector colours (calendar grid, panels, background) via the profile; “white” becomes paper white
async function loadProofColors() {
  const pr = printerOf(); if (!pr) return;
  const key = pr.id + (ui.proofPaper !== false ? ':paper' : '');
  if (PROOF.key === key && PROOF.colors) return;
  const colors = Object.fromEntries(Object.keys(COLORS).map(k => [k, inkOf(k)]));
  try { PROOF.colors = await api(`printers/${encodeURIComponent(pr.id)}/proof-colors`, { method: 'POST', body: { colors, paper: ui.proofPaper !== false } }); PROOF.key = key; }
  catch (e) { PROOF.colors = null; PROOF.key = ''; }
}
async function setProof(patch) {
  Object.assign(ui, patch);
  if (proofOn()) await loadProofColors();
  renderAll();
  if (typeof wall !== 'undefined' && wall.el && typeof renderWall === 'function') renderWall();
  if (patch.proof === true) toast(_t('Print preview on: photos and colors as they will look printed with “{profile}”.', { profile: printerOf().name }), 5000);
}

const intentLabel = (i) => i === 'perceptual' ? _t('Perceptual') : _t('Relative colorimetric with black point compensation');

function printCard() {
  if (!PRN.loaded) { loadPrinters().then(() => { if (ui.view === 'print') renderPrint(); }); return `<section class="card"><header><h2>${_t('Print PDF')}</h2><p>${_t('Loading print profiles …')}</p></header></section>`; }
  const pr = printerOf(), list = usablePrinters(), d = S.doc;
  const exportDir = `<code>${esc((typeof svcFolders === 'function' ? svcFolders().export : 'Export') + '/')}</code>`;
  const head = `<header><h2>${_t('Print PDF')}</h2><p>${_t('For the print shop: photos converted to CMYK with its color profile, checked as PDF/X and saved in {folder}.', { folder: exportDir })}</p></header>`;
  if (!pr) return `<section class="card print-card">${head}
    <p class="hint">${_t('For this, CalenDear needs your print shop’s ICC color profile. You’ll usually find it on their website under “print data” or “color profiles”; it’s often called {pso} (FOGRA51) or {iso} (FOGRA39).', { pso: '<i>PSO Coated v3</i>', iso: '<i>ISO Coated v2</i>' })}</p>
    <div class="row"><button class="btn primary" data-act="printeradd">${_t('Add ICC profile')}</button></div></section>`;
  const res = PRN.result;
  return `<section class="card print-card">${head}
    <div class="field"><label for="prn">${_t('Print profile')}</label><select id="prn" data-act-change="printer">
      ${list.map(p => `<option value="${esc(p.id)}" ${p.id === pr.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
      <option value="__add">${_t('Add your own ICC profile …')}</option></select></div>
    <dl class="specs">
      <dt>${_t('Printing condition')}</dt><dd>${esc(pr.condition)}${pr.info && pr.info !== pr.name ? ` <span class="muted">· ${esc(pr.info.length > 70 ? pr.info.slice(0, 70) + '…' : pr.info)}</span>` : ''}</dd>
      <dt>${_t('Conversion')}</dt><dd>${intentLabel(pr.intent)}</dd>
      <dt>${_t('Ink coverage')}</dt><dd>${_t('max. {tac}%', { tac: pr.tac })}</dd>
      ${pr.richBlack ? `<dt>${_t('Rich black')}</dt><dd>${cmykText(pr.richBlack.cmyk)} <span class="muted">· ${_t('L* {l} instead of {k} with plain black', { l: fmt1(pr.richBlack.L), k: fmt1(pr.richBlack.kOnlyL) })}</span></dd>` : ''}
      <dt>${_t('Bleed')}</dt><dd>${pr.bleed} mm ${d.bleed + 1e-6 < pr.bleed ? `<span class="bad-text">${_t('(currently set: {bleed} mm)', { bleed: fmt1(d.bleed) })}</span>` : '✓'}</dd>
    </dl>
    ${pr.note ? `<p class="hint">${esc(pr.note)}</p>` : ''}
    <div class="field"><label for="pdfx">${_t('Standard')}</label><select id="pdfx" data-act-change="pdfx">
      <option value="x1a" ${pdfxOf(pr) === 'x1a' ? 'selected' : ''} ${pr.iccVersion >= 4 ? 'disabled' : ''}>PDF/X-1a:2001</option>
      <option value="x4" ${pdfxOf(pr) === 'x4' ? 'selected' : ''}>PDF/X-4</option></select>
      <span class="hint">${pr.iccVersion >= 4 ? _t('The profile is ICC version 4, which needs PDF/X-4.') : pdfxOf(pr) === 'x4' ? _t('Newer standard with XMP metadata; also takes ICC version 4 profiles. Best to ask first whether your print shop accepts it.') : _t('Accepted by almost every print shop.')}</span></div>
    <div class="field proof-opts"><span class="lbl">${_t('For print')}</span>
      <label class="check"><input type="checkbox" data-act-change="printtune" ${tuneOn() ? 'checked' : ''}><span>${_t('Adapt photos to paper and print')}<span class="hint">${tuneText(pr)}</span></span></label></div>
    <div class="field proof-opts"><span class="lbl">${_t('Check on screen')}</span>
      <label class="check"><input type="checkbox" data-act-change="proof" ${ui.proof ? 'checked' : ''}><span>${_t('Print preview (soft proof)')}<span class="hint">${_t('The editor, light table and wall show photos and colors the way they will look printed with this profile.')}</span></span></label>
      <label class="check"><input type="checkbox" data-act-change="proofpaper" ${ui.proofPaper !== false ? 'checked' : ''}><span>${_t('Simulate paper white')}<span class="hint">${_t('White takes on the tone of the paper and contrast gets slightly flatter, as on the printed sheet.')}</span></span></label>
      <label class="check"><input type="checkbox" data-act-change="proofgamut" ${ui.proofGamut ? 'checked' : ''}><span>${_t('Mark colors outside the printable range')}<span class="hint">${_t('Gray hatching marks areas that will look noticeably different in print, such as vivid blue or neon colors.')}</span></span></label>
    </div>
    <div class="row"><button class="btn primary" data-act="printexport">${_t('Create Print PDF')}</button>${pr.builtin ? '' : `<button class="btn small" data-act="printerdel" data-v="${esc(pr.id)}">${_t('Remove profile')}</button>`}</div>
    <div id="printOut">${res ? reportHtml(res) : ''}</div>
  </section>`;
}

// Explanation of the print compensation, with the profile's values once they are available
function tuneText(pr) {
  const t = pr && PRN.tune[pr.id];
  if (pr && t === undefined) loadTune(pr).then(() => { if (ui.view === 'print') renderPrint(); });
  const base = _t('Paper doesn’t glow like a screen. So midtones get a little lighter, shadows are opened up and the photos are sharpened for print, matched to the profile. The print preview shows the result; better switch off any automatic image correction at the print shop then.');
  return t ? `${base} ${_t('For this profile: midtones {mid}% lighter.', { mid: t.midtones })}` : base;
}
function reportHtml(res) {
  const r = res.report, mb = fmt1(res.size / 1048576);
  const href = `api/${PP(`/export/${encodeURIComponent(res.name)}`)}${SVC.token ? '?token=' + encodeURIComponent(SVC.token) : ''}`;
  const lvl = (l) => l === 'ok' ? '' : l === 'warn' ? 'warn' : l === 'info' ? 'info' : 'bad';
  const details = r.items.filter(i => i.level !== 'info');
  return `<div class="report ${r.ok ? 'ok' : 'bad'}">
    <b>${r.ok ? _t('Check passed: {pdfx}', { pdfx: esc(r.pdfx || 'PDF/X-1a') }) : _t('Check failed')}</b>
    <span class="muted small">${esc(res.path)} · ${mb} MB · ${_tn('{n} page', '{n} pages', r.pages)}</span>
    <ul class="checks">${r.summary.map(s => `<li><span class="dot ${lvl(s.level)}"></span><span>${esc(s.text)}</span></li>`).join('')}</ul>
    ${details.length ? `<details><summary>${_tn('{n} detail', '{n} details', details.length)}</summary><ul class="checks">${details.slice(0, 60).map(i => `<li><span class="dot ${lvl(i.level)}"></span><span>${i.page ? esc(_t('Page {n}: {text}', { n: i.page, text: i.text })) : esc(i.text)}</span></li>`).join('')}</ul></details>` : ''}
    ${r.ok ? `<p class="hint">${_t('Please double-check the format, page count and binding against your print shop’s requirements.')}</p>` : ''}
    <div class="row"><a class="btn small" href="${href}" download="${esc(res.name)}">${_t('Download')}</a><button class="btn small primary" data-act="wall">${_t('View on the wall')}</button></div>
  </div>`;
}

async function printExport(blob, name, bar) {
  const pr = printerOf();
  bar.update(1, _t('Converting colors with the profile and checking …'));
  try {
    const fd = new FormData();
    fd.append('file', blob, name); fd.append('printer', pr.id); fd.append('title', _tc('Family Calendar {year}', { year: S.doc.year }));
    fd.append('standard', pdfxOf(pr));
    fd.append('tune', tuneOn() ? 'true' : 'false');
    const r = await serial(() => api(PP('/export/print'), { method: 'POST', form: fd }));
    PRN.result = { ...r, name };
    bar.close();
    if (ui.view === 'print') renderPrint();
    if (r.report.ok) celebrate();
    toast(r.report.ok ? _t('Print PDF ready, check passed: {path}', { path: r.path }) : _t('Print PDF created, but the check report still lists problems.'), 7000);
  } catch (e) {
    bar.close();
    if (e.status === 423) { lockLost(); return; }
    toast(_t('Print PDF failed: {error}', { error: e.message }), 9000);
  }
}

// Custom profile: choose an ICC file, then name and the print shop's specifications
function askPrinter(file) {
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.className = 'busy'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<form class="card prn-form"><h2>${_t('Create print profile')}</h2>
      <p class="hint">${_t('From {file}. You’ll find the values on your print shop’s data sheet; if in doubt, the defaults usually fit.', { file: `<code>${esc(file.name)}</code>` })}</p>
      <div class="field"><label for="pa-name">${_t('Name')} <span class="muted">${_t('(optional)')}</span></label><input type="text" id="pa-name" name="name" placeholder="${esc(_t('e.g. print shop, paper – otherwise taken from the profile'))}"></div>
      <div class="row"><div class="field" style="flex:1"><label for="pa-tac">${_t('Max. ink coverage %')}</label><input type="number" id="pa-tac" name="tac" min="200" max="400" step="10" value="300"></div>
      <div class="field" style="flex:1"><label for="pa-bleed">${_t('Bleed mm')}</label><input type="number" id="pa-bleed" name="bleed" min="0" max="10" step=".5" value="3"></div></div>
      <div class="field"><label for="pa-intent">${_t('Conversion')}</label><select id="pa-intent" name="intent"><option value="perceptual">${_t('Perceptual (usual for photos)')}</option><option value="relative">${_t('Relative colorimetric')}</option></select></div>
      <div class="row"><button class="btn primary" type="submit">${_t('Create')}</button><button class="btn" type="button" data-cancel>${_t('Cancel')}</button></div></form>`;
    const done = (v) => { document.removeEventListener('keydown', key, true); el.remove(); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    el.addEventListener('click', (e) => { if (e.target.closest('[data-cancel]')) done(null); });
    el.addEventListener('submit', (e) => { e.preventDefault(); done(Object.fromEntries(new FormData(e.target))); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(el); el.querySelector('input').focus();
  });
}
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'iccIn') return;
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const v = await askPrinter(f);
  if (!v) return;
  const fd = new FormData(); fd.append('file', f, f.name);
  for (const k of ['name', 'tac', 'bleed', 'intent']) if (v[k] !== '') fd.append(k, v[k]);
  try {
    const p = await api('printers', { method: 'POST', form: fd });
    await loadPrinters(); S.doc.printer = p.id; commit(); renderPrint();
    toast(_t('Print profile “{name}” created ({condition}).', { name: p.name, condition: p.condition }), 5000);
  } catch (err) { toast(_t('Profile not added: {error}', { error: err.message }), 9000); }
});

CHANGE_ACTIONS.printer = (el) => {
  if (el.value === '__add') { el.value = (printerOf() || {}).id || ''; $('#iccIn').click(); return; }
  S.doc.printer = el.value; PRN.result = null; PROOF.key = ''; commit();
  if (proofOn()) setProof({}); else renderPrint();
};
CHANGE_ACTIONS.pdfx = (el) => { S.doc.pdfx = el.value; PRN.result = null; commit(); renderPrint(); };
CHANGE_ACTIONS.printtune = (el) => { S.doc.printTune = el.checked; PRN.result = null; commit(); renderPrint(); };
CHANGE_ACTIONS.proof = (el) => setProof({ proof: el.checked });
CHANGE_ACTIONS.proofpaper = (el) => setProof({ proofPaper: el.checked });
CHANGE_ACTIONS.proofgamut = (el) => setProof({ proofGamut: el.checked });
Object.assign(ACTIONS, {
  proof: () => setProof({ proof: !ui.proof }),
  printeradd: () => $('#iccIn').click(),
  printerdel: async (el) => {
    const p = PRN.list.find(x => x.id === el.dataset.v); if (!p) return;
    const ok = await ask({ title: _t('Remove print profile “{name}”?', { name: p.name }), text: _t('The ICC file will be removed from CalenDear. The project and any PDFs you created stay untouched.'), buttons: [{ label: _t('Remove'), value: true, primary: true }, { label: _t('Cancel'), value: false }] });
    if (!ok) return;
    try { await api(`printers/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); } catch (e) { toast(e.message); return; }
    await loadPrinters(); if (S.doc.printer === p.id) { S.doc.printer = (printerOf() || {}).id || null; commit(); }
    renderPrint();
  },
  fixbleed: () => { const pr = printerOf(); if (pr) { S.doc.bleed = pr.bleed; commit(); renderAll(); toast(_t('Bleed set to {mm} mm.', { mm: pr.bleed })); } },
  printexport: async () => {
    if (SVC.readOnly) { toast(_t('View only: you can export once the project is free.')); return; }
    const bad = checks().filter(c => c[0] === 'bad');
    if (bad.length) {
      const pages = [...new Set(bad.map(c => c[2]).filter(Boolean))];
      const r = await ask({ title: _tn('{n} problem before printing', '{n} problems before printing', bad.length),
        text: `${bad.slice(0, 3).map(c => c[1]).join(' · ')}${bad.length > 3 ? ' …' : ''}`,
        buttons: [...(pages.length ? [{ label: _t('Go to {page}', { page: pageLabel(pages[0]) }), value: 'go', primary: true }] : []), { label: _t('Create anyway'), value: 'export' }, { label: _t('Cancel'), value: null }] });
      if (r === 'go') { ui.page = pages[0]; setView('design'); return; }
      if (r !== 'export') return;
    }
    await flushSave();
    exportPDF('print');
  },
});
