/* ---------- Oberfläche ---------- */
// Meldung, optional mit einer Aktion (z. B. „Rückgängig“)
function toast(msg, ms = 3200, action = null) {
  const t = $('#toast'); t.innerHTML = '';
  const span = document.createElement('span'); span.textContent = msg; t.appendChild(span);
  if (action) {
    const b = document.createElement('button'); b.className = 'toast-act'; b.textContent = action.label;
    b.onclick = () => { t.classList.remove('on'); action.fn(); }; t.appendChild(b); ms = Math.max(ms, 6000);
  }
  t.classList.toggle('has-act', !!action); t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), ms);
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const coarse = () => window.matchMedia && matchMedia('(pointer: coarse)').matches;
function busy(title, sub) {
  const el = document.createElement('div'); el.className = 'busy'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.innerHTML = `<div class="card"><h2>${esc(title)}</h2><div class="progress" role="progressbar" aria-label="${esc(title)}"><i></i></div><p class="hint" data-sub>${esc(sub || '')}</p></div>`;
  document.body.appendChild(el);
  return {
    update(f, s) { el.querySelector('i').style.width = Math.round(f * 100) + '%'; if (s != null) el.querySelector('[data-sub]').textContent = s; },
    close() { el.remove(); },
  };
}
// Die Zurück-Taste des Browsers wechselt zwischen den Schritten, statt die App zu verlassen
const VIEW_HASH = { project: 'projekt', photos: 'fotos', design: 'gestalten', print: 'pdf' };
function setView(v, fromHistory = false) {
  ui.view = v; ui.sel = null; ui.crop = null; ui.selBlock = null; ui.swapFrom = null;
  try { localStorage.setItem('kw-view', v); } catch (e) { /* egal */ }
  try { if (!fromHistory && location.hash !== '#' + VIEW_HASH[v]) history.pushState({ view: v }, '', '#' + VIEW_HASH[v]); } catch (e) { /* egal */ }
  renderAll();
  window.scrollTo(0, 0);
}
/* Kompakte Ansicht (nur am Bildschirm ab 981 px wirksam, auf dem Handy ist alles schon knapp): kleinere Kopfleiste,
   Schrift, Abstände und Seitenleisten, damit die Seite mehr Platz bekommt. Gilt für diesen Browser, nicht fürs Projekt. */
let COMPACT = false;
try { COMPACT = localStorage.getItem('cd-compact') === '1'; } catch (e) { /* egal */ }
function applyCompact() {
  document.documentElement.classList.toggle('compact', COMPACT);
  const b = $('#compactBtn'); if (!b) return;
  const label = COMPACT ? _t('Normal view') : _t('Compact view');
  b.innerHTML = COMPACT ? ICON.roomy : ICON.compact;
  b.setAttribute('aria-pressed', COMPACT); b.setAttribute('aria-label', label);
  b.title = COMPACT ? _t('Normal view: larger bars and spacing') : _t('Compact view: smaller bars and spacing, more room for the page');
}
function renderAll() {
  ensurePages();
  ensureFonts();                                   // lädt geänderte Schriften und zeichnet dann noch einmal
  document.body.dataset.view = ui.view;
  $$('.steps button').forEach(b => b.setAttribute('aria-selected', b.dataset.view === ui.view));
  $$('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + ui.view));
  $('#banner').hidden = !(S.demo && ui.banner);
  const ls = $('#langSlot'); if (ls) ls.innerHTML = langPicker('small');
  applyCompact();
  // Höhe von Kopfleiste und Hinweis, damit der Editor genau in den Bildschirm passt
  const sb = $('#svcBanner');
  document.documentElement.style.setProperty('--top-h', ($('.bar').offsetHeight + ($('#banner').hidden ? 0 : $('#banner').offsetHeight) + (sb && !sb.hidden ? sb.offsetHeight : 0)) + 'px');
  if (ui.view === 'project') renderProject();
  if (ui.view === 'photos') renderPhotos();
  if (ui.view === 'design') renderDesign();
  if (ui.view === 'print') renderPrint();
  updateUndo();
}
// Tiefschwarz: Werte für das gewählte Druckprofil (vom Dienst) oder die feste Mischung
const cmykText = (v) => ['C', 'M', 'Y', 'K'].map((n, i) => n + Math.round(v[i] * 100)).join(' ');
function richBlackHint() {
  const pr = typeof PRN !== 'undefined' && PRN.loaded ? printerOf() : null, rb = pr && pr.richBlack;
  return rb ? _t('Rich black for “{profile}”: {cmyk} ({total} % ink coverage), the darkest neutral black the print profile allows. Text stays plain black.', { profile: pr.name, cmyk: cmykText(rb.cmyk), total: rb.total })
    : _t('Rich black {cmyk}. With the local service and a print profile, CalenDear uses the darkest neutral black the print shop’s profile allows.', { cmyk: cmykText(COLORS.rich.cmyk) });
}
const swatches = (ids, cur, act) => `<div class="swatches">${ids.map(c => `<button class="swatch" style="background:${COLORS[c].rgb}" title="${COLORS[c].name}" aria-label="${COLORS[c].name}" aria-pressed="${c === cur}" data-act="${act}" data-v="${c}"></button>`).join('')}</div>`;
const seg = (opts, cur, act) => `<div class="seg">${opts.map(([v, l]) => `<button aria-pressed="${v === cur}" data-act="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;
const range = (id, bind, val, min, max, step, unit, label, scale = 1) =>
  `<div class="field"><label for="${id}">${label}</label><div class="range"><input type="range" id="${id}" data-bind="${bind}" data-unit="${unit}" data-scale="${scale}" min="${min}" max="${max}" step="${step}" value="${val}">${numIn(val * scale, unit, label)}</div></div>`;
// Zahlenfeld neben einem Regler: zeigt den Wert und nimmt eine getippte Zahl an (beim Bestätigen, siehe numInChange)
const numIn = (v, unit, label) => `<input class="num-in" type="text" inputmode="decimal" aria-label="${esc(label)}" value="${fmt1(v)}"><span class="unit">${esc(String(unit).trim())}</span>`;

/* ----- Projekt ----- */
// Datum aus der Quellenangabe (TT.MM.JJJJ) in der Sprache der Oberfläche
const fmtSourceDate = (s) => { const [dd, mm, yy] = String(s).split('.').map(Number); return yy ? new Date(yy, mm - 1, dd).toLocaleDateString(locale()) : s; };
function renderProject() {
  const d = S.doc, sheets = allSheets(), n = pageKeys().length, mode = viewModeOf();
  const extras = (d.extraSheets || []).map(x => ({ ...x, label: x.month != null ? _t('{month}, another photo', { month: MONTHS[x.month] }) : _t('Free sheet'), afterLabel: pageLabel(sheetList().find(s => s.id === x.after)?.front || x.after) }));
  $('#v-project').innerHTML = `<div class="project">
    <div class="cards">
      ${SVC.pid ? serviceCard() : ''}
      <section class="card"><header><h2>${_t('Size')}</h2><p>${_t('Trim size after cutting. You can change it later; the pages adapt.')}</p></header>
        <div class="formats">${FORMATS.map(f => {
          const w = f.w || d.w, h = f.h || d.h, s = 34 / Math.max(w, h);
          return `<button class="fmt" aria-pressed="${d.format === f.id}" data-act="format" data-v="${f.id}"><i style="width:${w * s}px;height:${h * s}px"></i><span><b>${f.name}</b><br><span class="muted">${f.sub}</span></span></button>`;
        }).join('')}</div>
        ${d.format === 'custom' ? `<div class="row"><div class="field"><label for="cw">${_t('Width mm')}</label><input type="number" id="cw" data-bind="doc.w" min="100" max="600" value="${d.w}"></div><div class="field"><label for="ch">${_t('Height mm')}</label><input type="number" id="ch" data-bind="doc.h" min="100" max="600" value="${d.h}"></div></div>` : ''}
      </section>
      <section class="card"><header><h2>${_t('Sheets')}</h2><p>${_t('{sheets} sheets, {pages} printed pages.', { sheets: sheets.length, pages: n })}</p></header>
        <div class="field"><label for="yr">${_t('Calendar year')}</label><input type="number" id="yr" data-bind="doc.year" min="2000" max="2100" value="${d.year}"></div>
        <div class="field"><span class="lbl">${_t('Printing')}</span>${seg([['single', _t('Single-sided')], ['double', _t('Double-sided')]], d.duplex ? 'double' : 'single', 'duplex')}</div>
        ${d.duplex ? `<div class="field"><span class="lbl">${_t('Use the backs for')}</span>${seg([['opened', _t('Opened')], ['alternative', _t('Second photo')], ['free', _t('Free photo pages')]], mode, 'viewmode')}
          <p class="hint">${mode === 'opened' ? _t('When hung up, the back of the previous sheet is on top and the month page below. One calendar grid for both; the binding is in the middle. This needs the cover, whose back is the upper half of January.') : mode === 'alternative' ? _t('Front and back show two photos of the same month, both with a calendar grid. When hanging it up, you pick the nicer one.') : _t('The backs are extra photo pages without a calendar grid.')}</p></div>
          <label class="check"><input type="checkbox" id="br" data-bind="doc.backRotate" ${d.backRotate ? 'checked' : ''}><span>${_t('Backs upside down in the PDF (rotated 180°)')}<span class="hint">${_t('Depends on how the print shop turns the sheets. Only turn this on if their spec sheet says so.')}</span></span></label>` : ''}
        <label class="check"><input type="checkbox" id="cv" data-bind="doc.cover" ${d.cover || mode === 'opened' ? 'checked' : ''} ${mode === 'opened' ? 'disabled' : ''}><span>${_t('Separate cover')}<span class="hint">${_t('Before January, with a title instead of a calendar grid.')}</span></span></label>
        <label class="check"><input type="checkbox" id="ix" data-bind="doc.index" ${d.index ? 'checked' : ''}><span>${_t('Photo index at the end')}<span class="hint">${_t('Describes the photos, as a list or free text.')}</span></span></label>
        ${extras.length ? `<div class="field"><span class="lbl">${_t('Additional sheets')}</span>${extras.map(x => `<div class="row"><span style="flex:1">${esc(x.label)} <span class="muted small">${_t('after {page}', { page: esc(x.afterLabel) })}</span></span><button class="btn small danger" data-act="delsheet" data-v="${x.id}">${_t('Remove')}</button></div>`).join('')}</div>` : ''}
        <p class="hint">${_t('Add more sheets, such as a second photo for a month, under Design in the “Layout” tab.')}</p>
      </section>
      <section class="card"><header><h2>${_t('Photos and spacing')}</h2><p>${_t('Applies to all pages.')}</p></header>
        ${range('gp', 'doc.gap', d.gap, 0, 5, .5, ' mm', _t('Gap between photos'))}
        ${range('mg', 'doc.margin', d.margin, 0, 20, 1, ' mm', _t('Outer margin (0 = full bleed)'))}
        ${range('ob', 'doc.ovBorder', d.ovBorder, 0, 6, .5, ' mm', _t('Border around inset photos'))}
        <div class="field"><span class="lbl">${_t('Paper / background')}</span>${swatches(BG_COLORS, d.bg, 'bg')}${d.bg === 'rich' ? `<p class="hint">${richBlackHint()}</p>` : ''}</div>
      </section>
      <section class="card"><header><h2>${_t('Font')}</h2><p>${_t('Applies to the whole calendar: Google Fonts or your own fonts.')}</p></header>
        ${fontRow('head')}${fontRow('text')}${fontPairs()}
      </section>
      <section class="card"><header><h2>${_t('Calendar grid')}</h2><p>${_t('Default for all months. Each page can differ.')}</p></header>
        <div class="field"><span class="lbl">${_t('Style')}</span>${seg([['h', _t('Strip')], ['v', _t('Column')], ['g', _t('Grid')], ['w', _t('Double grid')]], d.cal.style, 'defstyle')}</div>
        <div class="field"><label for="cl">${_t('Calendar language')}</label><select id="cl" data-bind="doc.calLang">${Object.entries(LANGS).sort((a, b) => a[1].localeCompare(b[1])).map(([v, l]) => `<option value="${v}" lang="${v}" ${calLang() === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <p class="hint">${_t('Month names, weekdays, public holidays and photo index in the printed calendar.')}</p></div>
        <div class="field"><label for="rg">${_t('Public holidays (Germany)')}</label><select id="rg" data-bind="doc.region">${REGIONS.map(([v, l]) => `<option value="${v}" ${d.region === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <label class="check"><input type="checkbox" id="hn" data-bind="doc.cal.names" ${d.cal.names ? 'checked' : ''}><span>${_t('Show holiday names')}</span></label>
        <div class="field"><span class="lbl">${_t('Sundays and holidays')}</span>${seg([['red', _t('Red')], ['bold', _t('Bold')], ['none', _t('Regular')]], d.cal.hi, 'defhi')}</div>
        <label class="check"><input type="checkbox" id="sch" data-bind="doc.cal.school" ${d.cal.school ? 'checked' : ''} ${hasSchoolData() ? '' : 'disabled'}><span>${_t('Mark school holidays')}<span class="hint">${hasSchoolData() ? _t('A fine line under the school holidays. Data: {source} ({license}), as of {date}, 2025–2028. Double-check with the state’s ministry of education before printing.', { source: SCHOOL_SOURCE.name, license: SCHOOL_SOURCE.license, date: fmtSourceDate(SCHOOL_SOURCE.fetched) }) : _t('Choose a German state above first.')}</span></span></label>
        ${d.cal.school && hasSchoolData() ? `<label class="check sub"><input type="checkbox" id="schn" data-bind="doc.cal.schoolNames" ${d.cal.schoolNames ?? d.cal.names ? 'checked' : ''}><span>${_t('Name the school holidays')}<span class="hint">${_t('Otherwise the holiday days are only underlined.')}</span></span></label>` : ''}
        <label class="check"><input type="checkbox" id="kw" data-bind="doc.cal.kw" ${d.cal.kw ? 'checked' : ''}><span>${_t('Week numbers')}</span></label>
      </section>
      <section class="card"><header><h2>${_t('Birthdays')}</h2><p>${_t('Shown subtly in the calendar grid and with names in the photo index.')}</p></header>
        <div class="bdlist">${(d.birthdays || []).map(b => `<div class="bdrow">
          <input type="text" aria-label="${_t('Name')}" placeholder="${_t('Name')}" value="${esc(b.name)}" data-bd="${b.id}" data-f="name">
          <input type="number" aria-label="${_t('Day')}" placeholder="${_t('Day')}" min="1" max="31" value="${esc(b.d)}" data-bd="${b.id}" data-f="d">
          <select aria-label="${_t('Month')}" data-bd="${b.id}" data-f="m">${MONTHS.map((mn, i) => `<option value="${i + 1}" ${+b.m === i + 1 ? 'selected' : ''}>${mn}</option>`).join('')}</select>
          <input type="number" aria-label="${_t('Year of birth (optional)')}" placeholder="${_t('Year')}" min="1900" max="2100" value="${esc(b.y || '')}" data-bd="${b.id}" data-f="y">
          <button class="icon-btn" data-act="delbd" data-v="${b.id}" aria-label="${_t('Remove birthday of {name}', { name: esc(b.name || _t('unnamed')) })}">×</button></div>`).join('') || `<p class="empty-note">${_t('No birthdays yet.')}</p>`}</div>
        <div class="row"><button class="btn small" data-act="addbd">${_t('Add birthday')}</button><button class="btn small" data-act="vcf">${_t('Import from contacts (.vcf)')}</button></div>
        <div class="field"><span class="lbl">${_t('In the calendar grid')}</span>${seg([['dot', _t('Dot')], ['names', _t('With names')], ['off', _t('Hide')]], d.cal.bd || 'dot', 'bdmode')}</div>
        ${d.cal.bd === 'names' ? `<label class="check sub"><input type="checkbox" id="bddot" data-bind="doc.cal.bdDot" ${d.cal.bdDot !== false ? 'checked' : ''}><span>${_t('Also a dot at the day number')}</span></label>` : ''}
        <label class="check"><input type="checkbox" id="ixbd" data-bind="doc.indexBirthdays" ${d.indexBirthdays !== false ? 'checked' : ''}><span>${_t('List in the photo index')}<span class="hint">${_t('With age, if a year of birth is given.')}</span></span></label>
      </section>
      <section class="card"><header><h2>${_t('Binding and bleed')}</h2><p>${_t('Only shown on screen, not printed. The defaults are general guidelines, not taken from a print shop’s spec sheet.')}</p></header>
        <div class="field"><label for="bt">${_t('Binding at the top')}</label><select id="bt" data-bind="doc.bind.type">
          ${[['wire31', _t('Wire-O 3:1, typical values')], ['wire21', _t('Wire-O 2:1, typical values')], ['spiral', _t('Spiral, typical values')], ['custom', _t('Custom values from the spec sheet')], ['none', _t('No binding holes')]].map(([v, l]) => `<option value="${v}" ${d.bind.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        ${d.bind.type === 'custom' ? `<div class="row">${[['bp', 'p', _t('Hole pitch mm')], ['bhw', 'hw', _t('Hole width mm')], ['bhh', 'hh', _t('Hole height mm')], ['bcy', 'cy', _t('Hole center from edge mm')]].map(([id, k, l]) => `<div class="field" style="flex:1;min-width:110px"><label for="${id}">${l}</label><input type="number" id="${id}" data-bind="doc.bind.${k}" min="1" max="30" step="0.1" value="${d.bind[k]}"></div>`).join('')}</div>` : ''}
        <label class="check"><input type="checkbox" id="bc" data-bind="doc.bind.cut" ${d.bind.cut ? 'checked' : ''}><span>${_t('Half-round cutout for the hanger')}</span></label>
        ${d.bind.cut ? range('bw', 'doc.bind.cutW', d.bind.cutW, 20, 70, 1, ' mm', _t('Cutout width')) + range('bd', 'doc.bind.cutD', d.bind.cutD, 3, 20, .5, ' mm', _t('Cutout depth')) : ''}
        ${range('bl', 'doc.bleed', d.bleed, 0, 5, .5, ' mm', _t('Bleed'))}
        <p class="hint">${_t('Most print shops require 3 mm bleed. Photos at the edge extend into the bleed.')}</p>
      </section>
      ${SVC.pid ? '' : `<section class="card"><header><h2>${_t('Project')}</h2><p>${_t('Everything is stored only in this browser. With the local service, you work in a project folder with month folders instead (see README).')}</p></header>
        <div class="row"><button class="btn" data-act="newdemo">${_t('Reload sample project')}</button><button class="btn danger" data-act="reset">${_t('Start an empty project')}</button></div>
      </section>`}
      <section class="card"><header><h2>${_t('Language')}</h2><p>${_t('Language of the app, remembered in this browser. The language of the printed calendar is set under “Calendar grid”.')}</p></header>
        <div class="row">${langPicker()}</div>
      </section>
    </div>
    <aside class="card preview"><header><h2>${_t('Preview')}</h2><p>${esc(pageLabel(ui.page))} · ${fmt1(d.w / 10)} × ${fmt1(d.h / 10)} cm</p></header>
      <div class="prev-svg">${svgPage(curPage(), { mode: 'proof', showBind: true })}</div>
      <button class="btn" data-act="go" data-v="design">${_t('Continue to Design')}</button>
    </aside>
  </div>`;
}

/* ----- Fotos ----- */
function photoThumb(ph, u, extra = '') {
  const pages = u[ph.id];
  const lo = ph.w * ph.h < 4e6;
  return `<button class="thumb ${ui.photoSel.has(ph.id) ? 'sel' : ''} ${ui.armed === ph.id ? 'armed' : ''}" data-photo="${ph.id}" ${extra} title="${esc(ph.name)}${ph.caption ? ' – ' + esc(ph.caption) : ''}">
    <img src="${RT.thumb[ph.id] || ''}" alt="" loading="lazy">
    ${ph.fav ? '<span class="b fav">★</span>' : ''}${ph.missing ? `<span class="b lo" title="${_t('The file is missing from the project folder')}">${_t('missing')}</span>` : lo ? `<span class="b lo" title="${_t('Low resolution')}">${_t('small')}</span>` : ''}
    ${pages ? `<span class="b use">${pages.map(pageShort).join(', ')}</span>` : ''}${lbButton(ph.id)}</button>`;
}
function renderPhotos() {
  const u = usage(), pf = ui.personFilter, all = Object.values(S.photos).filter(ph => !pf || pf.has(ph.id));
  const byM = Array.from({ length: 13 }, () => []);
  for (const ph of all) byM[ph.month < 0 ? 12 : ph.month].push(ph);
  byM.forEach(l => l.sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.name.localeCompare(b.name)));
  const photosN = (k) => _tn('{n} photo', '{n} photos', k);
  const bucket = (m, list) => `<section class="bucket ${m === 12 ? 'unassigned' : ''}" data-bucket="${m === 12 ? -1 : m}">
      <h3>${m === 12 ? _t('Not assigned to a month yet') : MONTHS[m]} <span class="muted">${photosN(list.length)}${m < 12 ? ' · ' + _t('{n} used', { n: list.filter(p => u[p.id]).length }) : ''}</span>${m === 12 && list.some(p => p.suggested != null) ? ` <button class="btn small" data-act="svcsuggest">${_t('Sort {photos} by capture date', { photos: photosN(list.filter(p => p.suggested != null).length) })}</button>` : ''}</h3>
      <div class="thumbs">${list.map(ph => photoThumb(ph, u)).join('') || `<p class="empty-note">${_t('Drag photos here')}</p>`}</div></section>`;
  const sel = [...ui.photoSel].filter(id => S.photos[id]);
  const focus = S.photos[ui.photoFocus] && ui.photoSel.has(ui.photoFocus) ? S.photos[ui.photoFocus] : null;
  const exN = SVC.pid ? excludedCount() : 0;
  $('#v-photos').innerHTML = `<div class="photos">
    <div class="ph-tools">
      <button class="btn primary" data-act="addfiles">${_t('Add photos')}</button>
      <button class="btn" data-act="adddir">${_t('Add folder')}</button>
      ${S.demo ? `<button class="btn" data-act="cleardemo">${_t('Remove sample photos')}</button>` : ''}
      ${SVC.pid && !SVC.readOnly ? `<button class="btn" data-act="immichalbum">${_t('Import Immich album')}</button>` : ''}
      ${SVC.pid ? `<button class="btn" data-act="svcscan" title="${_t('Pick up new, moved and missing files in the month folders')}">${_t('Sync folders')}</button>${exN ? `<button class="btn" data-act="svcrestore">${_tn('Restore {n} set-aside photo', 'Restore {n} set-aside photos', exN)}</button>` : ''}` : ''}
      <span class="grow"></span>
      <span class="muted small">${_t('{photos} · {n} without a month', { photos: photosN(all.length), n: byM[12].length })}</span>
    </div>
    ${(ui.importErrors || []).length ? `<section class="card notice"><header><h2>${_t('Could not open {files}', { files: _tn('{n} file', '{n} files', ui.importErrors.length) })}</h2>
      <p>${ui.importErrors.slice(0, 6).map(esc).join(', ')}${ui.importErrors.length > 6 ? ' …' : ''}</p></header>
      <p class="hint">${ui.importErrors.some(n => /\.hei[cf]$/i.test(n)) ? (SVC.pid ? _t('For HEIC photos, the local service needs its extension: pip install "calendear[heic]".') : _t('This browser can’t read HEIC photos from an iPhone. With the local service they work directly, usually in Safari too; otherwise go to Settings → Camera → Formats on the iPhone and choose “Most Compatible”, or share the photos as JPEG.')) + ' ' : ''}${_t('Other files are probably damaged or not photos.')}</p>
      <div class="row"><button class="btn small" data-act="clearerr">${_t('Got it')}</button></div></section>` : ''}
    ${all.length && pageKeys().some(k => pageMonth(k) != null && visibleSlots(S.pages[k]).some(s => !s.photo || !S.photos[s.photo])) ? `<section class="card cta"><div><h2>${_t('Put photos on the pages')}</h2><p class="hint">${_t('The app picks a layout for empty pages, fills in photos from their month and places the calendar grids in calm spots. Everything stays editable afterwards.')}</p></div><button class="btn primary" data-act="autodesign">${_t('Design calendar automatically')}</button></section>` : ''}
    ${pf ? `<div class="person-filter">${_t('Only photos with {name}', { name: esc(ui.personName || '') })} <button class="btn small" data-act="personclear">${_t('Show all photos')}</button></div>` : seriesCard() + peopleCard()}
    <div class="dropzone" id="dropzone"><span>${SVC.pid ? _t('Drag photos or whole folders here; they are copied into the project’s month folders.') : _t('Drag photos or whole folders here.')} ${_t('The month is read from the <b>folder name</b> (e.g. “03 March” or “2026-03”), the <b>capture date</b> or the <b>file name</b> (e.g. IMG_20260314).')}${SVC.pid ? ' ' + _t('You can also put files directly into the month folders and then sync.') : ''}</span></div>
    ${focus ? `<section class="card"><div class="detail"><img src="${RT.prev[focus.id] || RT.thumb[focus.id]}" alt="">
      <div style="display:grid;gap:10px;min-width:0">
        <dl><dt>${_t('File')}</dt><dd>${esc(focus.name)}</dd><dt>${_t('Taken')}</dt><dd>${focus.date ? localDate(focus.date).toLocaleDateString(locale()) : _t('unknown')}</dd>
        <dt>${_t('Month from')}</dt><dd>${esc(photoSourceLabel(focus.src))}</dd><dt>${_t('Resolution')}</dt><dd class="num">${focus.w} × ${focus.h} px (${fmt1(focus.w * focus.h / 1e6)} MP)</dd>
        <dt>${_t('Largest print')}</dt><dd>${_t('{w} × {h} cm at 300 dpi', { w: fmt1(focus.w / 300 * 2.54), h: fmt1(focus.h / 300 * 2.54) })}</dd></dl>
        <div class="field"><label for="capf">${_t('Caption for the photo index')}</label><input type="text" id="capf" data-photo-cap="${focus.id}" value="${esc(focus.caption)}" placeholder="${_t('e.g. Sledding on the hill')}"></div>
      </div></div></section>` : ''}
    <div class="board">${byM[12].length ? bucket(12, byM[12]) : ''}${MONTHS.map((_, m) => bucket(m, byM[m])).join('')}</div>
  </div>
  ${sel.length ? `<div class="selbar"><b>${_t('{n} selected', { n: sel.length })}</b>
    <select id="moveTo" data-act-change="moveto" aria-label="${_t('Move to')}"><option value="">${_t('Move to …')}</option>${MONTHS.map((n, i) => `<option value="${i}">${n}</option>`).join('')}<option value="-1">${_t('No month')}</option></select>
    <button class="btn small" data-act="fav">${_t('★ Favorite')}</button>
    <button class="btn small" data-act="delphotos">${ui.confirmDel ? _t('Really remove?') : _t('Remove')}</button>
    <button class="btn small" data-act="clearsel">${_t('Done')}</button></div>` : ''}`;
}

/* ----- Gestalten ----- */
function renderDesign() {
  if (!$('#v-design .strip')) {
    $('#v-design').innerHTML = `<nav class="strip" id="strip" aria-label="${_t('Pages')}"></nav>
      <div class="stage"><div class="stage-tools" id="stageTools"></div><div class="canvas-wrap" id="canvasWrap"></div><div class="framebar" id="frameBar"></div></div>
      <aside class="panel"><div class="tabs" id="tabs"></div><div class="tab-body" id="tabBody"></div></aside>`;
  }
  renderStrip(); renderStage(); renderPanel();
}
function pageWarn(k) {
  const p = S.pages[k];
  return visibleSlots(p).some(s => !s.photo || !S.photos[s.photo]) || pageItems(p, { noBlocks: true }).some(it => it.t === 'img' && dpiOf(S.photos[it.photo], it.place) < DPI_BAD);
}
// Seitenleiste neu aufbauen; Scrollstand und Fokus bleiben, damit nichts springt
function renderStrip() {
  const s = $('#strip'), top = s.scrollTop, left = s.scrollLeft, ae = document.activeElement, focus = s.contains(ae) && ae.dataset.v;
  s.innerHTML = pageKeys().map(k => `<button class="pg" data-act="page" data-v="${k}" aria-current="${k === ui.page}">
    ${svgPage(S.pages[k], { mode: 'thumb' })}<span>${esc(pageShort(k))} ${pageWarn(k) ? `<span class="warnmark" title="${_t('Empty frames')}">•</span>` : ''}</span></button>`).join('');
  s.scrollTop = top; s.scrollLeft = left;
  if (focus) { const f = s.querySelector(`[data-v="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
  showStripPage(false);
}
// Aktuelle Seite in der Leiste markieren; scrollen nur, wenn sie nicht ganz zu sehen ist (beim Blättern sanft)
function showStripPage(smooth = true) {
  const s = $('#strip'); if (!s) return;
  for (const b of s.querySelectorAll('.pg')) b.setAttribute('aria-current', b.dataset.v === ui.page);
  const cur = s.querySelector('[aria-current="true"]'); if (!cur) return;
  const r = cur.getBoundingClientRect(), sr = s.getBoundingClientRect();
  if (r.top >= sr.top - 1 && r.bottom <= sr.bottom + 1 && r.left >= sr.left - 1 && r.right <= sr.right + 1) return;
  const calm = !smooth || (typeof reduceMotion === 'function' && reduceMotion());
  cur.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' });
}
function updateThumb(k = ui.page) {
  const b = $(`#strip [data-v="${k}"]`); if (!b) return;
  b.innerHTML = `${svgPage(S.pages[k], { mode: 'thumb' })}<span>${esc(pageShort(k))} ${pageWarn(k) ? '<span class="warnmark">•</span>' : ''}</span>`;
}
function renderStage() {
  const keys = pageKeys(), i = keys.indexOf(ui.page);
  $('#stageTools').innerHTML = `<h2>${esc(pageLabel(ui.page))} <span class="muted">${i + 1} / ${keys.length}</span></h2>
    <button class="icon-btn" data-act="prevpage" aria-label="${_t('Previous page')}" ${i <= 0 ? 'disabled' : ''}>${ICON.left}</button>
    <button class="icon-btn" data-act="nextpage" aria-label="${_t('Next page')}" ${i >= keys.length - 1 ? 'disabled' : ''}>${ICON.right}</button>
    <span class="row vz" style="gap:4px"><button class="icon-btn" data-act="vzoom" data-v="out" aria-label="${_t('Zoom out')}" ${ui.viewZoom <= 1 ? 'disabled' : ''}>−</button><button class="btn small" data-act="vzoom" data-v="fit" title="${_t('Fit to window')}">${Math.round(ui.viewZoom * 100)} %</button><button class="icon-btn" data-act="vzoom" data-v="in" aria-label="${_t('Zoom in')}" ${ui.viewZoom >= 6 ? 'disabled' : ''}>+</button></span>
    <button class="btn small primary" data-act="autodesign" title="${_t('Fill empty pages with layouts and photos from their month, place calendar grids in calm spots')}">${_t('Auto design')}</button>
    ${isIndex(ui.page) ? '' : `<button class="icon-btn dice-btn" data-act="dice" title="${esc(_t('Roll a new variant for this page'))}" aria-label="${esc(_t('Roll a new variant for this page'))}">🎲</button>`}
    <button class="btn small mobile-only" data-act="wall">${_t('On the wall')}</button>
    <button class="toggle" data-act="tg" data-v="showBleed" aria-pressed="${ui.showBleed}">${_t('Bleed')}</button>
    <button class="toggle" data-act="tg" data-v="showBind" aria-pressed="${ui.showBind}">${_t('Binding')}</button>
    <button class="toggle" data-act="tg" data-v="showGuides" aria-pressed="${ui.showGuides}">${_t('Guides')}</button>
    ${partnerOf(ui.page) ? `<button class="toggle" data-act="tg" data-v="showPartner" aria-pressed="${ui.showPartner}">${_t('Opened')}</button>` : ''}
    ${proofAvailable() ? `<button class="toggle" data-act="proof" aria-pressed="${!!ui.proof}" title="${esc(_t('Show colors the way they will look printed with the print profile (soft proof)'))}">${_t('Print preview')}</button>` : ''}`;
  renderEditor(); renderFrameBar();
}
function renderEditor() {
  const wrap = $('#canvasWrap'), sx = wrap.scrollLeft, sy = wrap.scrollTop;
  wrap.dataset.proof = proofOn() ? proofLabel() : '';
  wrap.innerHTML = svgPage(curPage(), { mode: 'editor', showBleed: ui.showBleed, showBind: ui.showBind, showGuides: ui.showGuides, partner: ui.showPartner ? partnerOf(ui.page) : null, attrs: 'id="editor"' });
  const svg = $('#editor');
  // Ansichtszoom: unabhängig vom Bildzoom im Rahmen
  wrap.classList.toggle('zoomed', ui.viewZoom > 1);
  if (ui.viewZoom > 1) {
    const vb = svg.viewBox.baseVal, cs = getComputedStyle(wrap);
    const aw = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const ah = window.innerWidth > 980 ? wrap.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) : Infinity;
    const k = Math.min(aw / vb.width, ah / vb.height) * ui.viewZoom;
    svg.style.width = vb.width * k + 'px'; svg.style.height = vb.height * k + 'px'; svg.style.maxWidth = 'none'; svg.style.maxHeight = 'none';
    wrap.scrollLeft = sx; wrap.scrollTop = sy;
  }
  const m = svg.getScreenCTM(); if (m && m.a) ui.pxmm = m.a;     // Bildschirmpixel pro mm, z. B. für Trefferflächen
  bindEditor(svg);
  if (ui.loupe) loupeRefresh();
}
const dpiPill = (ph, r, sl) => {
  const d = Math.round(dpiOf(ph, placeImage(r, ph, sl))), cls = d < DPI_BAD ? 'bad' : d < DPI_WARN ? 'warn' : 'ok';
  return `<span class="pill ${cls}" id="dpiPill">${d < DPI_BAD ? _t('{d} dpi · too low', { d }) : d < DPI_WARN ? _t('{d} dpi · borderline', { d }) : `${d} dpi`}</span>`;
};
// Bild verbessern: Regler direkt unter dem Bild, wie beim Ausschnitt; gedrückt halten zeigt das Original
const ADJ_SLIDERS = () => [['exposure', _t('Brightness')], ['contrast', _t('Contrast')], ['warmth', _t('Warmth')], ['saturation', _t('Color')]];
const ADJ_MORE = () => [['highlights', _t('Highlights')], ['shadows', _t('Shadows')], ['tint', _t('Tint')], ...(detailOn() ? [['clarity', _t('Clarity')], ['texture', _t('Texture')]] : [])];
// Detailbearbeitung im Dienst (0–100 %); der Wert gilt erst beim Loslassen, weil der Dienst das Bild neu rechnet
const DETAIL_SLIDERS = () => [['fusion', _t('Fix backlight')], ['denoise', _t('Reduce noise')]];
function detailSliders(ph) {
  if (!detailOn()) return '';
  refreshQuality([ph.id], () => { if (ui.tune != null) renderFrameBar(); });
  const r = adjOf(ph.id) || {}, q = qualityOf(ph.id) || {};
  // nur unter „mehr Regler“: so ändert das Eintreffen der Messung nichts an der Höhe der Leiste
  const show = ui.adjMore ? DETAIL_SLIDERS() : [];
  return show.map(([k, l]) => { const v = r[k] || 0; return `<label class="adj strength"><span>${l}<output>${Math.round(v * 100)} %</output></span><input type="range" min="0" max="1" step="0.05" value="${v}" data-act-input="adjdetail" data-act-change="adjdetail" data-k="${k}" data-photo="${ph.id}"></label>`; }).join('');
}
const LOOK_NAMES = () => [['', _t('No look')], ['vivid', _t('Vivid')], ['warm', _t('Warm')], ['soft', _t('Soft')], ['film', _t('Film')], ['bw', _t('Black & white')], ['bwstrong', _t('B&W strong')]];
// Kachel: das eigene Foto mit diesem Look (und allem anderen, was schon eingestellt ist)
function lookThumb(ph, look) {
  const c = compileAdjust(adjOf(ph.id, { look })), fid = c ? `lk${look || 'x'}${adjFilterId(c)}` : '';
  return `<svg viewBox="0 0 64 48" aria-hidden="true">${c ? `<defs>${adjFilterDef(c, fid)}</defs>` : ''}<image href="${esc(RT.thumb[ph.id])}" width="64" height="48" preserveAspectRatio="xMidYMid slice"${c ? ` filter="url(#${fid})"` : ''}/></svg>`;
}
const adjSlider = (ph, r, [k, l]) => `<label class="adj"><span>${l}<output>${adjFmt(r[k] || 0)}</output></span><input type="range" min="-1" max="1" step="0.05" value="${r[k] || 0}" data-act-input="adj"${LOCAL_KEYS.includes(k) ? ' data-act-change="adjtone"' : ''} data-k="${k}" data-photo="${ph.id}"></label>`;
// Stärke von Automatik und Look: der Platz ist immer reserviert (unsichtbar, wenn aus), damit ein Klick auf „Auto“
// oder einen Look die Leiste nicht höher macht und das Bild nicht schrumpft – sonst sieht man den Unterschied nicht
const strengthSlot = (cls, on, label, val, act, ph) => `<label class="adj strength ${cls}"${on ? '' : ' style="visibility:hidden" aria-hidden="true"'}><span>${label}<output>${Math.round(val * 100)} %</output></span><input type="range" min="0" max="1" step="0.05" value="${val}" data-act-input="${act}" data-photo="${ph.id}"${on ? '' : ' tabindex="-1"'}></label>`;
function tuneBar(ph) {
  const r = (S.doc.adjust && S.doc.adjust[ph.id]) || {}, auto = !!r.auto;
  return `<div class="tune-head"><img src="${RT.thumb[ph.id]}" alt=""><b>${_t('Enhance photo')}</b>
      <button class="btn small auto-btn" data-act="adjauto" data-v="${ph.id}" aria-pressed="${auto}" title="${esc(detailOn() ? _t('Exposure, white balance, contrast, color, backlight and noise automatically, with priority for faces') : _t('Exposure, white balance, contrast and color automatically, with priority for faces'))}">✦ ${_t('Auto')}</button>
      ${strengthSlot('auto-strength', auto, _t('Strength'), r.strength ?? .7, 'adjstrength', ph)}
      <button class="linkbtn" data-act="adjall" data-v="${ph.id}">${_t('All photos automatically')}</button>
      <button class="linkbtn" data-act="matchmonths">${_t('Match months')}</button><span class="sp"></span>
      <button class="btn small" data-hold="compare" title="${esc(_t('Press and hold to see the original'))}">${_t('Original')}</button>
      ${loupeAvailable(ph) ? loupeButton() : ''}
      <button class="btn small" data-act="adjreset" data-v="${ph.id}" ${adjOf(ph.id) ? '' : 'disabled'}>${_t('Reset')}</button>
      <button class="btn small primary" data-act="tune">${_t('Done')}</button></div>
    <div class="looks-row"><div class="looks" role="group" aria-label="${esc(_t('Looks'))}">${LOOK_NAMES().map(([k, l]) => `<button class="look" data-act="adjlook" data-v="${k}" data-photo="${ph.id}" aria-pressed="${(r.look || '') === k}">${lookThumb(ph, k)}<span>${l}</span></button>`).join('')}</div>
      ${strengthSlot('look-strength', !!r.look, _t('Look strength'), r.lookAmt ?? 1, 'adjlookamt', ph)}</div>
    <div class="tune-sliders">${ADJ_SLIDERS().map(x => adjSlider(ph, r, x)).join('')}${ui.adjMore ? ADJ_MORE().map(x => adjSlider(ph, r, x)).join('') : ''}${detailSliders(ph)}
      <button class="linkbtn adj-more" data-act="adjmore">${ui.adjMore ? _t('Fewer sliders') : detailOn() ? _t('Highlights, shadows, backlight …') : _t('Highlights, shadows, tint …')}</button></div>`;
}
const adjFmt = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.round(Math.abs(v) * 100);
// Hinweis in der Fotoübersicht, wenn es Serien fast gleicher Fotos gibt (im Hintergrund gesucht)
function seriesCard() {
  refreshSeries(() => { if (ui.view === 'photos' && seriesReady() && SERIES.groups.length) renderPhotos(); });
  if (!seriesReady() || !SERIES.groups.length) return '';
  const g = SERIES.groups, extra = g.reduce((n, x) => n + x.ids.length - 1, 0);
  return `<section class="card cta"><div><h2>${_tn('{n} series of near-identical photos', '{n} series of near-identical photos', g.length)}</h2>
    <p class="hint">${_t('CalenDear suggests the best photo of each series; the other {n} can be set aside with one click.', { n: extra })}</p></div>
    <button class="btn primary" data-act="series">${_t('Compare')}</button></section>`;
}
// Lage und Größe eines Rahmens als Zahlen, bezogen aufs Endformat (der Teil im Beschnitt zählt nicht mit)
function geoFields(r) {
  const W = S.doc.w, H = S.doc.h, x0 = Math.max(0, r.x), y0 = Math.max(0, r.y), x1 = Math.min(W, r.x + r.w), y1 = Math.min(H, r.y + r.h);
  const f = (k, l, v, t) => `<label class="geo" title="${esc(t)}"><span class="small muted">${l}</span><input class="geo-in" type="text" inputmode="decimal" data-geo="${k}" aria-label="${esc(t)}" value="${fmt1(v)}"></label>`;
  return `<span class="geo-row">${f('w', _t('W'), x1 - x0, _t('Width in mm'))}${f('h', _t('H'), y1 - y0, _t('Height in mm'))}${f('x', 'X', x0, _t('Distance from the left edge in mm'))}${f('y', 'Y', y0, _t('Distance from the top edge in mm'))}<span class="small muted">mm</span></span>`;
}
function renderFrameBar() {
  const fb = $('#frameBar'), p = curPage(), { html, tuning } = frameBarHtml(p);
  fb.classList.toggle('tuning', !!tuning); fb.innerHTML = html;
  reserveFrameBar(fb, p);
}
/* Die Leiste unter der Seite hält so viel Platz frei, wie ihr größter gewöhnlicher Zustand bei dieser Breite braucht
   (Foto gewählt, Ausschnitt, leerer Rahmen). Sonst wäre die Seite beim Anklicken eines Fotos kleiner geworden, weil
   die Leiste umbricht. „Bild verbessern“ mit seinen Reglern darf größer werden. Auf dem Handy ist die Leiste einzeilig. */
const FBR = { key: '', h: 0 };
function reserveFrameBar(fb, p) {
  if (window.innerWidth <= 980) { fb.style.minHeight = ''; return; }
  const key = [fb.clientWidth, LANG, p.key, !!SVC.pid, Object.keys(S.photos).length > 0].join('|');
  if (FBR.key !== key) {
    const probe = document.createElement('div'); probe.className = 'framebar';
    probe.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${fb.offsetWidth}px`;
    document.body.appendChild(probe);
    const save = { sel: ui.sel, crop: ui.crop, tune: ui.tune, swapFrom: ui.swapFrom }, r = slotRects(p)[0];
    let h = 0;
    if (r) {
      const sl = slotOf(p, r.i), had = sl ? sl.photo : null, any = had || Object.keys(S.photos).find(id => RT.thumb[id]);
      Object.assign(ui, { sel: r.i, crop: null, tune: null, swapFrom: null });
      const states = [() => {}, () => { if (sl && any) sl.photo = any; }, () => { ui.crop = r.i; }];
      try {
        for (const st of states) { st(); probe.innerHTML = frameBarHtml(p).html; h = Math.max(h, probe.offsetHeight); }
      } finally { if (sl) sl.photo = had; Object.assign(ui, save); }
    }
    probe.remove();
    FBR.key = key; FBR.h = h;
  }
  fb.style.minHeight = FBR.h ? FBR.h + 'px' : '';
}
function frameBarHtml(p) {
  if (ui.swapFrom != null) return { html: `<span>${_t('Tap the frame to swap with.')}</span><button class="btn small" data-act="swapcancel">${_t('Cancel')}</button>` };
  if (ui.sel == null || (p.layout === 'index' && !p.bgLayout)) {
    return { html: `<span class="hint">${p.layout === 'index' && !ui.armed ? _t('The index is created automatically from all pages. Captions on the right under “Index”, photos behind it under “Background”.') : ui.armed ? _t('Photo selected: tap a frame to place it.') : (coarse() ? _t('Tap a frame to select it. Double-tap to edit the crop. Long-press and drag to move a selected frame or swap photos. Double-tap an empty spot to add a frame there.') : _t('Drag a photo into a frame. Click a frame to select it, then drag it or resize it by its corners and edges. Double-click to edit the crop. Drag a photo onto another frame to swap the two. New frame: double-click an empty spot, or drag with Ctrl (Mac: ⌘).'))}</span>` };
  }
  const r = rectOf(p, ui.sel), sl = slotOf(p, ui.sel), ph = sl && S.photos[sl.photo];
  if (!r) return { html: '' };
  const crop = ui.crop === ui.sel && ph, tune = ui.tune === ui.sel && ph && !crop;
  let h = '';
  if (tune) return { html: tuneBar(ph), tuning: true };
  if (ph) {
    h += `<img src="${RT.thumb[ph.id]}" alt=""><div class="meta"><b>${esc(ph.caption || ph.name)}</b>${dpiPill(ph, r, sl)}</div>
      <button class="btn small ${crop ? 'primary' : ''}" data-act="crop" aria-pressed="${!!crop}">${crop ? _t('Done cropping') : _t('Edit crop')}</button>
      ${crop ? '' : `<button class="btn small" data-act="tune">${adjOf(ph.id) ? _t('Photo enhanced ✓') : _t('Enhance photo')}</button>`}
      ${!crop && loupeAvailable(ph) ? loupeButton() : ''}`;
    if (crop) h += `<div class="range"><span class="small muted">${_t('Zoom')}</span><input type="range" id="zm" aria-label="${_t('Zoom')}" min="${zoomRange(sl)[0]}" max="${Math.min(5, zoomRange(sl)[1])}" step="0.01" value="${sl.zoom || 1}" data-act-input="zoom" data-scale="100">${numIn((sl.zoom || 1) * 100, '%', _t('Zoom'))}</div>
      <div class="range"><span class="small muted">${_t('Rotate')}</span><input type="range" id="rt" aria-label="${_t('Rotate photo')}" min="-180" max="180" step="0.5" value="${sl.rot || 0}" data-act-input="rot">${numIn(sl.rot || 0, '°', _t('Rotate photo'))}</div>
      <button class="btn small" data-act="rot90" title="${_t('Rotate 90°')}">↻ 90°</button>
      ${seg([['cover', _t('Fill')], ['contain', _t('Show whole')]], sl.fit || 'cover', 'fitmode')}
      <label class="check" title="${_t('Hold while zooming and moving')}"><input type="checkbox" data-act="croplock" ${sl.lock ? 'checked' : ''}><span>${sl.fit === 'contain' ? _t('Always show the whole photo') : _t('Always fill the frame')}</span></label>
      <button class="btn small" data-act="fit">${_tp('photo in frame', 'Reset')}</button>
      <span class="hint">${coarse() ? _t('Drag the photo, pinch to zoom.') : _t('Drag the photo, scroll to zoom. Esc to finish.')}</span>`;
    else h += `<input type="text" id="capi" data-photo-cap="${ph.id}" value="${esc(ph.caption)}" placeholder="${_t('Caption for the photo index')}">
      <button class="btn small" data-act="swap">${_t('Swap')}</button>
      <button class="btn small danger" data-act="unslot">${_t('Remove photo')}</button>`;
  } else h += `<span class="hint">${coarse() ? _t('Empty frame: tap a photo in the list below to place it here.') : _t('Empty frame: drag in a photo from the list on the right, or click one.')}</span>`;
  if (!crop && SVC.pid && !SVC.readOnly) h += `<button class="btn small" data-act="immichphoto">${_t('Place Immich photo')}</button>`;
  if (!crop) h += `<span class="fb-sep" aria-hidden="true"></span>${geoFields(r)}<span class="small muted">${r.custom ? '' : _t('template')}</span>
    <button class="btn small" data-act="split" data-v="v" title="${_t('Split into two frames side by side')}">${_t('Split ◫')}</button><button class="btn small" data-act="split" data-v="h" title="${_t('Split into two frames on top of each other')}">${_t('Split ⊟')}</button>
    <button class="btn small" data-act="dupframe">${_t('Duplicate')}</button>
    <button class="btn small" data-act="front" title="${_t('Bring forward')}">${_t('Bring forward')}</button><button class="btn small" data-act="back" title="${_t('Send backward')}">${_t('Send backward')}</button>
    <div class="range" style="max-width:190px"><span class="small muted">${_t('Border')}</span><input type="range" id="bd" aria-label="${_t('Border around the frame')}" min="0" max="8" step="0.1" value="${r.ownBorder}" data-act-input="border">${numIn(r.ownBorder, 'mm', _t('Border around the frame'))}</div>
    ${r.ownBorder > 0 && !r.border ? `<span class="small muted">${_t('only shows when the frame lies on top of another')}</span>` : ''}
    <button class="btn small danger" data-act="delframe">${_t('Delete frame')}</button>`;
  return { html: h };
}
function renderPanel() {
  const p = curPage();
  const third = p.key === 'cover' ? ['title', _t('Title')] : p.layout === 'index' ? ['index', _t('Index')] : ['cal', _t('Calendar')];
  const tabs = p.layout === 'index' ? [['layout', _t('Background')], ...(p.bgLayout ? [['photos', _t('Photos')]] : []), third]
    : [['layout', _t('Layout')], ['photos', _t('Photos')], third];
  if (p.layout === 'index' && !p.bgLayout) ui.sel = null;
  if (!tabs.some(t => t[0] === ui.tab)) ui.tab = tabs[0][0];
  $('#tabs').innerHTML = tabs.map(([k, l]) => `<button data-act="tab" data-v="${k}" aria-selected="${ui.tab === k}">${l}</button>`).join('');
  const body = $('#tabBody');
  if (ui.tab === 'layout') body.innerHTML = p.layout === 'index' ? panelIndexBg(p) : panelLayout(p);
  else if (ui.tab === 'photos') body.innerHTML = panelPhotos(p);
  else if (ui.tab === 'cal') body.innerHTML = panelCal(p);
  else if (ui.tab === 'title') body.innerHTML = panelTitle(p);
  else body.innerHTML = panelIndex(p);
}
function layoutIcon(l) {
  const W = S.doc.w, H = S.doc.h, s = 60 / Math.max(W, H), w = W * s, h = H * s, g = Math.max(1, S.doc.gap * s * 1.5);
  let r = `<svg viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="var(--surface)" stroke="var(--line)" stroke-width="1"/>`;
  l.slots.forEach(([x, y, ww, hh]) => r += `<rect x="${x * w + (x > 0 ? g / 2 : 1)}" y="${y * h + (y > 0 ? g / 2 : 1)}" width="${ww * w - (x > 0 ? g / 2 : 1) - (x + ww < .999 ? g / 2 : 1)}" height="${hh * h - (y > 0 ? g / 2 : 1) - (y + hh < .999 ? g / 2 : 1)}" fill="var(--muted)" fill-opacity=".55"/>`);
  (l.ov || []).forEach(([x, y, ww, hh]) => r += `<rect x="${x * w}" y="${y * h}" width="${ww * w}" height="${hh * h}" fill="var(--accent)" stroke="var(--surface)" stroke-width="1.5"/>`);
  return r + '</svg>';
}
// Würfeln: Fotoquelle wählen und eine neue Variante der Seite erzeugen
function diceField(p) {
  const m = pageMonth(p.key), src = diceSource(p), u = usage();
  const free = (f) => Object.values(S.photos).filter(ph => f(ph) && !(u[ph.id] || []).some(k => k !== p.key)).length;
  const opt = (v, label, n) => `<option value="${v}" ${String(src) === String(v) ? 'selected' : ''}>${esc(label)} (${n})</option>`;
  const own = m != null ? _t('Own month ({month})', { month: MONTHS[m] }) : _t('Favorites');
  return `<div class="field"><span class="lbl">${_t('This page automatically')}</span>
    <label class="small muted" for="dicefrom">${_t('Photos from')}</label>
    <div class="row dice-row"><select id="dicefrom" data-act-change="dicefrom">
      ${opt('own', own, free(ph => m != null ? ph.month === m : ph.fav))}
      ${MONTHS.map((n, i) => i === m ? '' : opt(i, n, free(ph => ph.month === i))).join('')}
      ${m != null ? opt('fav', _t('Favorites'), free(ph => ph.fav)) : ''}${opt('all', _t('All photos'), free(() => true))}</select>
      <button class="btn small primary" data-act="dice">${_t('🎲 New variant')}</button></div>
    <p class="hint">${_t('Every roll: another layout, other photos, the calendar grid in a calm spot. Favorites come up more often; Undo brings back the previous variant. In brackets: free photos.')}</p></div>`;
}
function panelLayout(p) {
  const changed = visibleSlots(p).filter(s => s.box).length + p.slots.slice(0, slotCount(p.layout)).filter(s => s.hidden).length;
  const tile = (l) => `<button class="lay" data-act="layout" data-v="${l.id}" aria-pressed="${p.layout === l.id}">${layoutIcon(l)}<span>${esc(l.name)}</span></button>`;
  const own = userLayouts(), mine = isUserLayout(p.layout);
  return `${diceField(p)}${own.length ? `<div class="field"><span class="lbl">${_t('Your layouts')}</span><div class="layouts">${own.map(tile).join('')}</div>
      ${mine ? `<div class="row"><button class="btn small" data-act="layoutall">${_t('For all months')}</button><button class="btn small" data-act="renamelayout">${_t('Rename')}</button><button class="btn small danger" data-act="dellayout">${_t('Delete')}</button></div>` : ''}</div>` : ''}
    <div class="field"><span class="lbl">${_t('Page layout')}</span><div class="layouts">${LAYOUTS.map(tile).join('')}</div>
    <p class="hint">${_t('The template is the starting point. Afterwards, frames can be freely moved, resized, overlapped, duplicated and deleted; a deleted frame leaves no gap, its neighbours grow into the space. When you switch layouts, the photos keep their order.')}</p></div>
    <div class="row"><button class="btn" data-act="addframe">${_t('Add frame')}</button>${changed || (p.extra || []).length ? `<button class="btn" data-act="resetframes">${_t('Reset frames to template')}</button>` : ''}</div>
    <div class="field"><div class="row"><button class="btn" data-act="savelayout">${_t('Save as your own layout')}</button></div>
      <p class="hint">${_t('Your own layout: arrange the frames on this page – split, move, resize, delete – and save. It is then available on every page.')}</p></div>
    ${changed ? `<p class="hint">${_tn('{n} frame has been changed by hand. If you change the gap, CalenDear asks whether it should follow; it does not take on the outer margin.', '{n} frames have been changed by hand. If you change the gap, CalenDear asks whether they should follow; they do not take on the outer margin.', changed)}</p>` : ''}
    ${range('gp2', 'doc.gap', S.doc.gap, 0, 10, .1, ' mm', _t('Gap between photos (all pages)'))}
    <label class="check"><input type="checkbox" id="pgo" data-act="pagegapon" ${p.gap != null ? 'checked' : ''}><span>${_t('Custom gap for this page only')}</span></label>
    ${p.gap != null ? `<div class="field"><label for="pg">${_t('Gap on this page')}</label><div class="range"><input type="range" id="pg" min="0" max="10" step="0.1" value="${p.gap}" data-act-input="pagegap">${numIn(p.gap, 'mm', _t('Gap on this page'))}</div></div>` : ''}
    ${range('mg2', 'doc.margin', S.doc.margin, 0, 30, .5, ' mm', _t('Outer margin (all pages)'))}
    <div class="row"><button class="btn" data-act="autofill">${_t('Fill empty frames')}</button><button class="btn" data-act="clearpage">${_t('Clear page')}</button></div>
    ${sheetTools(p)}`;
}
// Hintergrund des Registers: Fotos in einer Seitenvorlage hinter dem Text, darüber ein Schleier für die Lesbarkeit
function panelIndexBg(p) {
  const v = p.veil || {}, tone = v.tone ?? 'light', op = v.opacity ?? .78;
  const lays = [layoutById('blank'), ...userLayouts().filter(l => l.slots.length), ...LAYOUTS.filter(l => l.slots.length)];
  return `<div class="field"><span class="lbl">${_t('Index background')}</span><div class="layouts">${lays.map(l => `<button class="lay" data-act="ixbg" data-v="${l.id === 'blank' ? '' : l.id}" aria-pressed="${(p.bgLayout || 'blank') === l.id}">${layoutIcon(l)}<span>${l.id === 'blank' ? _t('No photos') : esc(l.name)}</span></button>`).join('')}</div>
    <p class="hint">${_t('Photos lie behind the text of the index. The layout applies to all index pages; you choose the photos per page.')}</p></div>
    ${p.bgLayout ? `<div class="field"><span class="lbl">${_t('Behind the text')}</span>${seg([['light', _t('Light')], ['dark', _t('Dark')], ['none', _t('Nothing')]], tone, 'ixveil')}
      ${tone !== 'none' ? seg([['page', _t('Veil over the page')], ['box', _t('Box behind the text')]], v.mode === 'box' ? 'box' : 'page', 'ixveilmode') : ''}
      ${tone !== 'none' ? `<div class="range"><input type="range" id="ixva" aria-label="${esc(_t('Veil strength'))}" min="0.3" max="0.95" step="0.05" value="${op}" data-act-input="ixveilamt"><output>${Math.round(op * 100)} %</output></div>
      <p class="hint">${tone === 'light' ? _t('Light veil with dark text.') : _t('Dark veil with light text.')} ${op < .5 ? _t('Below 50 % the text may be hard to read.') : ''}</p>` : `<p class="hint">${_t('Without a veil the text may be hard to read on busy photos.')}</p>`}</div>
    <div class="row"><button class="btn" data-act="autofill">${_t('Fill empty frames')}</button><button class="btn" data-act="clearpage">${_t('Clear page')}</button></div>` : ''}`;
}
// Blätter einfügen und entfernen
function sheetTools(p) {
  const sh = sheetOf(p.key); if (!sh || sh.role === 'index') return '';
  const m = pageMonth(p.key);
  return `<div class="field"><span class="lbl">${_t('Sheet')}</span>
    <div class="row">${m != null ? `<button class="btn small" data-act="addsheet" data-v="month">${_t('Another photo for {month}', { month: MONTHS[m] })}</button>` : ''}
    <button class="btn small" data-act="addsheet" data-v="blank">${_t('Free sheet after this')}</button>
    ${sh.extra ? `<button class="btn small danger" data-act="delsheet">${_t('Remove this sheet')}</button>` : ''}</div>
    ${m != null ? `<div class="row"><button class="btn small" data-act="movemonth">${_t('Move or swap {month} …', { month: MONTHS[m] })}</button></div>
      <p class="hint">${coarse() ? _t('Or long-press it in the page strip and drag it onto another month.') : _t('Or drag it onto another month in the page strip.')}</p>` : ''}
    <p class="hint">${_t('Another photo is an extra sheet with the same calendar grid, so you can pick the nicer one when hanging it up.')}</p></div>`;
}
function poolPhotos(p) {
  const m = pageMonth(p.key);
  const f = ui.pool ?? (m != null ? String(m) : Object.values(S.photos).some(x => x.fav) ? 'fav' : 'all');
  const all = Object.values(S.photos);
  const list = f === 'all' ? all : f === 'fav' ? all.filter(x => x.fav) : f === 'free' ? all.filter(x => !usage()[x.id]) : all.filter(x => x.month === +f);
  return { f, list: list.sort((a, b) => (b.fav - a.fav) || (a.date || '').localeCompare(b.date || '')) };
}
function panelPhotos(p) {
  const u = usage(), { f, list } = poolPhotos(p);
  return `<div class="field"><label for="poolf">${_t('Photos from')}</label><select id="poolf" data-act-change="pool">
      ${MONTHS.map((n, i) => `<option value="${i}" ${f === String(i) ? 'selected' : ''}>${n} (${Object.values(S.photos).filter(x => x.month === i).length})</option>`).join('')}
      <option value="fav" ${f === 'fav' ? 'selected' : ''}>${_t('Favorites')}</option><option value="free" ${f === 'free' ? 'selected' : ''}>${_t('Not used yet')}</option><option value="all" ${f === 'all' ? 'selected' : ''}>${_t('All photos')}</option></select></div>
    <div class="pool">${list.map(ph => photoThumb(ph, u)).join('') || `<p class="empty-note">${_t('No photos in this selection. Add some under “Photos”.')}</p>`}</div>
    <p class="hint">${coarse() ? _t('Tap a photo, then tap the frame. Or long-press and drag it onto the frame.') : _t('Drag a photo into a frame, or click it and then click the frame.')}${pageMonth(p.key) != null ? ' ' + _t('A photo from another month will be moved to {month}.', { month: MONTHS[pageMonth(p.key)] }) : ''}</p>`;
}
// Vorschau einer Gestaltungsvariante: das Kalendarium dieses Monats, klein und angeschnitten
function miniCal(style, design, m) {
  const c = { ...calSettings(curPage()), ...CAL_DESIGNS[design], style, color: 'black', names: false, kw: false, school: false, bd: 'off', width: 'auto', maxW: 0 };
  const lay = calFn(style)(S.doc.year, m, 1, c);
  const vw = Math.min(lay.w, style === 'h' || style === 'w' ? 74 : 62), vh = Math.min(lay.h, style === 'v' ? 46 : 46);
  const el = lay.items.map(it => it.t === 'text'
    ? `<text x="${it.x}" y="${it.y}" font-size="${it.size}" ${fontAttrs(it.font)} fill="${cRGBraw(it.fill)}" text-anchor="${it.anchor}"${it.ls ? ` letter-spacing="${it.ls}"` : ''}>${esc(it.text)}</text>`
    : it.t === 'rect' ? `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="${cRGBraw(it.fill)}"/>` : it.t === 'circle' ? `<circle cx="${it.x}" cy="${it.y}" r="${it.r}" fill="${cRGBraw(it.fill)}"/>` : '').join('');
  return `<svg viewBox="-2 -2 ${vw + 4} ${vh + 4}" xmlns="http://www.w3.org/2000/svg" style="font-family:CalText,sans-serif;font-kerning:none" aria-hidden="true">${el}</svg>`;
}
const CAL_DESIGN_NAMES = () => ({ classic: _t('Classic'), modern: _t('Modern'), minimal: _t('Calm'), bold: _t('Bold') });
// Gestaltung des Kalendariums: vier Varianten als Vorschau, Feinheiten aufklappbar. Gilt für alle Monate.
function calDesignBox(p, c) {
  const o = calOpts(c), m = pageMonth(p.key) ?? 0, names = CAL_DESIGN_NAMES();
  const cur = Object.keys(CAL_DESIGNS).find(k => Object.entries(CAL_DESIGNS[k]).every(([x, v]) => o[x] === v));
  const tiles = Object.keys(CAL_DESIGNS).map(k => `<button class="caltile" data-act="caldesign" data-v="${k}" aria-pressed="${k === cur}">${miniCal(c.style, k, m)}<span>${names[k]}</span></button>`).join('');
  return `<div class="field"><span class="lbl">${_t('Design')}</span><div class="caltiles">${tiles}</div>
    <details class="caldetails" id="calDetails" ${ui.calDetails ? 'open' : ''}><summary>${_t('Details')}</summary>
      <div class="field"><span class="lbl">${_t('Month name')}</span>${seg([['classic', _t('Bold')], ['caps', _t('Capitals')], ['light', _tp('font weight', 'Light')], ['number', _t('With number')]], o.title, 'caltitle')}</div>
      <div class="field"><span class="lbl">${_t('Weekdays')}</span>${seg([['2', weekdays2(calLang())[1]], ['1', weekdays2(calLang())[1].slice(0, 1)], ['0', _t('Off')]], String(o.wd), 'calwd')}</div>
      <div class="field"><span class="lbl">${_t('Separate weeks')}</span>${seg([['gap', _t('Space')], ['line', _t('Line')], ['none', _t('No')]], o.weeks, 'calweeks')}</div>
      <div class="field"><span class="lbl">${_t('Day numbers')}</span>${seg([['regular', _t('Regular')], ['bold', _t('Bold')]], o.num, 'calnum')}</div>
      ${c.style === 'h' ? `<div class="field"><span class="lbl">${_t('Strip width')}</span>${seg([['auto', _t('Fitted')], ['full', _t('Full page width')]], o.width, 'calwidth')}</div>` : ''}
    </details>
    <p class="hint">${_t('Applies to all months. The app takes care of spacing, minimum sizes and equal-width figures, so it always looks tidy.')}</p></div>`;
}
function panelCal(p) {
  const c = calSettings(p);
  const custom = p.cal && p.cal.pos && p.cal.pos[c.style];
  const v = viewOf(p.key), opened = v.part === 'upper' || v.part === 'lower';
  const where = opened ? `<div class="field"><span class="lbl">${_t('Calendar grid for the {month} view', { month: MONTHS[v.month] })}</span>${seg([['upper', _t('Top')], ['lower', _t('Bottom')]], (S.doc.viewCal || {})[(sheetOf(v.part === 'upper' ? v.lower : p.key) || {}).id] === 'upper' ? 'upper' : 'lower', 'viewcal')}
    <p class="hint">${_t('Top and bottom together form one month view and share one calendar grid.')}</p></div>` : '';
  if (opened && c.style === 'off' && !(p.cal && p.cal.style)) return where + `<p class="hint">${v.part === 'upper' ? _t('This page has no calendar grid because it is on the lower page.') : _t('This page has no calendar grid because it is on the upper page.')}</p>`;
  const m = pageMonth(p.key), bds = m != null ? (S.doc.birthdays || []).filter(b => +b.m === m + 1 && b.name) : [];
  const bdBox = m != null ? `<div class="field"><span class="lbl">${_t('Birthdays in {month}', { month: MONTHS[m] })}</span>
    ${bds.length ? `<p class="hint">${bds.sort((a, b) => a.d - b.d).map(b => _t('{d} {name}', { d: +b.d, name: esc(b.name) })).join(' · ')}</p>` : ''}
    <div class="row bdquick"><input type="text" id="bdqn" placeholder="${_t('Name')}" aria-label="${_t('Name')}"><input type="number" id="bdqd" min="1" max="31" placeholder="${_t('Day')}" aria-label="${_t('Day')}"><button class="btn small" data-act="bdquick" data-v="${m + 1}">${_t('Add')}</button></div>
    <button class="linkbtn" data-act="go" data-v="project">${_t('All birthdays and display options …')}</button></div>` : '';
  const auto = pageMonth(p.key) != null ? `<div class="autoplace"><b>${_t('Find a spot automatically')}</b><p class="hint">${_t('Looks for a calm area in the photo, like sky, meadow or water, and picks a matching text color. You can change everything by hand afterwards.')}</p>
    <div class="row"><button class="btn primary small" data-act="placehere">${_t('For this page')}</button><button class="btn small" data-act="placeall">${_t('For all months')}</button></div></div>` : '';
  return where + auto + bdBox + `<div class="field"><span class="lbl">${_t('Calendar grid on this page')}</span>${seg([['h', _t('Strip')], ['v', _t('Column')], ['g', _t('Grid')], ['w', _t('Double grid')], ['off', _t('Off')]], c.style, 'calstyle')}</div>
    ${c.style === 'off' ? '' : `
    ${calDesignBox(p, c)}
    ${fontRow('text')}
    ${range('cs', 'page.cal.size', c.size, .6, 1.8, .05, '×', _t('Size'))}
    <div class="field"><span class="lbl">${_t('Text color')}</span>${swatches(TEXT_COLORS, c.color, 'calcolor')}</div>
    <div class="field"><span class="lbl">${_t('Backdrop')}</span>${seg([['none', _t('None')], ['light', _t('Light')], ['dark', _t('Dark')], ['paper', _t('Paper')]], c.panel, 'calpanel')}</div>
    ${c.panel !== 'none' ? range('co', 'page.cal.opacity', c.opacity ?? .85, .2, 1, .05, ' %', _t('Backdrop opacity'), 100) : ''}
    <div class="field"><span class="lbl">${_t('Sundays and holidays')}</span>${seg([['red', _t('Red')], ['bold', _t('Bold')], ['none', _t('Regular')]], c.hi, 'calhi')}</div>
    <div class="field"><span class="lbl">${_t('Position')}</span>
      <p class="hint">${custom ? _t('Moved on this page.') : _t('At the default position.')} ${_t('Drag it on the image to move it.')}</p>
      <div class="row"><button class="btn small" data-act="calreset" ${custom ? '' : 'disabled'}>${_t('Reset position')}</button>
      <button class="btn small" data-act="caldefault">${_t('Set as default for all pages')}</button></div></div>
    <button class="btn small" data-act="calall">${_t('Apply these settings to all months')}</button>`}`;
}
function panelTitle(p) {
  const t = p.title;
  return `<div class="field"><label for="tt">${_t('Title')}</label><input type="text" id="tt" data-bind="page.title.text" value="${esc(t.text)}"></div>
    <div class="field"><label for="ts">${_t('Subtitle')}</label><input type="text" id="ts" data-bind="page.title.sub" value="${esc(t.sub)}"></div>
    ${fontRow('head')}
    ${range('tz', 'page.title.size', t.size, .5, 2, .05, '×', _t('Size'))}
    <div class="field"><span class="lbl">${_t('Text color')}</span>${swatches(TEXT_COLORS, t.color, 'titlecolor')}</div>
    <div class="field"><span class="lbl">${_t('Backdrop')}</span>${seg([['none', _t('None')], ['light', _t('Light')], ['dark', _t('Dark')], ['paper', _t('Paper')]], t.panel, 'titlepanel')}</div>
    ${t.panel !== 'none' ? range('to', 'page.title.opacity', t.opacity ?? .85, .2, 1, .05, ' %', _t('Backdrop opacity'), 100) : ''}
    <p class="hint">${_t('Drag the title to where you want it on the image.')}</p>`;
}
/* Bildtexte einer Seite in der Reihenfolge des Registers. Die Nummer auf der Miniatur ist die gedruckte; mit den
   Pfeilen ändert man die Reihenfolge (und damit die Nummern). */
function capRows(k, pg, shots) {
  const nums = indexNumbers(pg), many = shots.length > 1;
  return `<div class="caprows" data-capfor="${k}">${shots.map((r, i) => {
    const ph = S.photos[slotOf(pg, r.i).photo], n = nums.get(String(r.i)), key = esc(String(r.i));
    const mv = (dir, dis, label, icon) => `<button class="icon-btn capmv" data-act="capmove" data-page="${k}" data-slot="${key}" data-dir="${dir}" aria-label="${esc(label)}" title="${esc(label)}" ${dis ? 'disabled' : ''}>${icon}</button>`;
    return `<div class="caprow${many ? ' movable' : ''}"><span class="capthumb"><img src="${RT.thumb[ph.id]}" alt=""><b class="capnum" data-capnum="${key}" ${n == null ? 'hidden' : ''}>${n ?? ''}</b></span>
      <input type="text" id="cap-${k}-${key}" aria-label="${esc(_t('Caption {n}', { n: i + 1 }))}" data-photo-cap="${ph.id}" value="${esc(ph.caption)}" placeholder="${_t('Caption (optional)')}">
      ${many ? `<span class="capmoves">${mv(-1, i === 0, _t('Number earlier'), ICON.up)}${mv(1, i === shots.length - 1, _t('Number later'), ICON.down)}</span>` : ''}</div>`;
  }).join('')}</div>`;
}
// Nummern im Reiter auffrischen, während man Bildtexte tippt (ohne das Eingabefeld neu zu zeichnen)
function updateCapNums() {
  for (const box of $$('.caprows[data-capfor]')) {
    const pg = S.pages[box.dataset.capfor]; if (!pg) continue;
    const nums = indexNumbers(pg);
    for (const b of box.querySelectorAll('[data-capnum]')) { const n = nums.get(b.dataset.capnum); b.hidden = n == null; b.textContent = n ?? ''; }
  }
}
function panelIndex() {
  const d = S.doc, mode = indexMode();
  const head = `<div class="field"><span class="lbl">${_t('Index type')}</span>${seg([['photos', _t('Photos and texts')], ['text', _t('Free text')]], mode, 'ixmode')}</div>
    <div class="field"><label for="ixt">${_t('Heading')}</label><input type="text" id="ixt" data-bind="doc.indexTitle" value="${esc(d.indexTitle)}"></div>
    <div class="field"><span class="lbl">${_t('Text color')}</span>
      <div class="row"><button class="btn small" data-act="ixcolor" data-v="" aria-pressed="${!d.indexColor}">${_t('Automatic')}</button>${swatches(TEXT_COLORS, d.indexColor, 'ixcolor')}</div>
      <p class="hint">${d.indexColor ? _t('Applies to all index pages.') : _t('Automatic: dark on a light background, light on a dark one.')}</p></div>
    ${fontRow('head')}${fontRow('text')}<p class="hint">${_t('The fonts apply to the whole calendar.')}</p>`;
  // Abstand zum Seitenrand, für beide Arten; oben hält die Bindung den Inhalt aus der Lochung
  const M = indexMargins();
  const margin = range('ixmg', 'doc.indexMargin', Math.round(M.mg * 2) / 2, 5, 40, .5, ' mm', _t('Margin to the page edge'))
    + (M.mt > M.mg + .05 ? `<p class="hint">${_t('The top keeps {mm} mm clear so nothing runs into the binding holes.', { mm: fmt1(M.mt) })}</p>` : '');
  if (mode === 'text') return head + `<div class="field"><label for="ixtx">${_t('Text')}</label><textarea id="ixtx" rows="16" data-bind="doc.indexText" placeholder="${_t('Write freely here.&#10;&#10;A blank line starts a new paragraph.&#10;## at the start of a line makes a subheading.')}">${esc(d.indexText || '')}</textarea></div>
      <p class="hint">${_t('The text flows into columns and, if needed, onto more index pages.')}</p>${margin}`;
  const o = indexOpts(), L = entryLayout(), g = L.geom, n = L.length;
  const check = (id, bind, on, label) => `<label class="check"><input type="checkbox" id="${id}" data-bind="${bind}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
  const fitInfo = !o.fit ? _tn('The index now has {n} page. With a fixed number of pages, CalenDear adjusts thumbnails, text and spacing so the index fills exactly that.', 'The index now has {n} pages. With a fixed number of pages, CalenDear adjusts thumbnails, text and spacing so the index fills exactly that.', n)
    : g.fitted ? _t('Fitted: {pct} % of the base size, text {pt} pt.', { pct: Math.round(g.scale * 100), pt: fmt1(g.ls * 72 / 25.4) })
    : _t('Does not fit on {fit} pages, not even with 6 pt text. At least {n} are needed; less text, more columns or thumbnails above the text help.', { fit: o.fit, n });
  // Zwei Motive je Monat: was im Register hinter dem Monat steht
  const altIn = (id, b) => `<div class="alt-name"><label for="${id}" class="small muted">${b ? _t('Back') : _t('Front')}</label><input type="text" id="${id}" data-bind="doc.indexAlt${b ? 'B' : 'A'}" value="${esc(d[b ? 'indexAltB' : 'indexAltA'] ?? _tc(ALT_WORD[b]))}"></div>`;
  const altNames = d.duplex && viewModeOf() === 'alternative' ? `<div class="field"><span class="lbl">${_t('Two photos per month')}</span>
      <div class="alt-names">${altIn('ixaa', 0)}${altIn('ixab', 1)}</div>
      <p class="hint">${_t('What follows the month in the photo index. “A” gives “January A” without a comma; an empty field leaves just the month.')}</p></div>` : '';
  // je Seite: Text zur Seite und Bildtexte, beides wahlweise
  const rows = indexSourceKeys(n).map(k => {
    const pg = S.pages[k]; if (!pg) return '';
    const shots = indexShots(pg);
    if (!shots.length && !(pg.caption || '').trim()) return '';
    return `<div class="cap-month"><span>${esc(pageLabel(k))}</span>${o.photoText && Array.isArray(pg.capOrder) && shots.length > 1 ? `<button class="btn small" data-act="caporder" data-page="${k}">${_t('Order by position')}</button>` : ''}</div>
      ${o.pageText ? `<textarea id="pc-${k}" rows="2" data-page-cap="${k}" aria-label="${esc(_t('Text for page {page}', { page: pageLabel(k) }))}" placeholder="${_t('Text for the page (optional)')}">${esc(pg.caption || '')}</textarea>` : ''}
      ${o.photoText ? capRows(k, pg, shots) : ''}`;
  }).join('');
  return head + `<div class="field"><span class="lbl">${_t('Texts')}</span>
      <div class="checks-col">${check('ixpt', 'doc.indexPageText', o.pageText, _t('Text for the page'))}${check('ixft', 'doc.indexPhotoText', o.photoText, _t('Captions'))}
      ${o.photoText ? check('ixnu', 'doc.indexNums', o.nums, _t('Numbers on photos with a caption')) : ''}${check('ixth', 'doc.indexThumbs', o.thumbs, _t('Page thumbnails'))}</div>
      <p class="hint">${_t('Any combination works: only a text for the page, only captions, a caption for just one of the photos, or both. Empty fields do not appear.')}</p></div>
    ${altNames}
    <div class="field"><span class="lbl">${_t('Arrangement')}</span>
      <span class="small muted">${_t('Columns')}</span>${seg([['0', _t('Auto')], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], String(o.cols), 'ixcols')}
      ${o.thumbs ? `<span class="small muted">${_t('Thumbnail')}</span>${seg([['side', _t('Left of the text')], ['top', _t('Above the text')]], o.pos, 'ixpos')}` : ''}</div>
    ${o.thumbs ? range('ixms', 'doc.indexThumbSize', o.thumb, .4, 2, .05, ' %', _t('Thumbnail size'), 100) : ''}
    ${range('ixfs', 'doc.indexTextSize', o.text, .7, 1.6, .05, ' %', _t('Text size'), 100)}
    ${range('ixgp', 'doc.indexGap', o.gap, 0, 3, .1, ' %', _t('Space between entries'), 100)}
    ${margin}
    <div class="field"><span class="lbl">${_t('Pages for the index')}</span>${seg([['0', _t('As needed')], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], String(o.fit), 'ixfit')}
      <p class="hint ${o.fit && !g.fitted ? 'bad-text' : ''}">${fitInfo}</p></div>
    <div class="caplist">${rows || `<p class="empty-note">${_t('No photos on the pages yet.')}</p>`}</div>`;
}
/* ----- Druck ----- */
function checks() {
  const out = [], d = S.doc, zone = bindZoneDepth();
  let empty = 0, low = 0, tiny = 0;
  for (const k of pageKeys()) {
    const p = S.pages[k];
    if (p.layout === 'index' && !p.bgLayout) continue;
    const items = pageItems(p);
    const e = items.filter(i => i.t === 'empty').length;
    const gd = gapDeviations(p);
    if (gd.length) {
      const worst = gd.reduce((a, b) => Math.abs(b.d - (p.gap ?? d.gap)) > Math.abs(a.d - (p.gap ?? d.gap)) ? b : a), v = { page: pageLabel(k), d: fmt1(Math.max(0, worst.d)), gap: fmt1(p.gap ?? d.gap) };
      out.push(['warn', gd.length === 1 ? _t('{page}: gap between two frames is {d} mm instead of {gap} mm', v) : _t('{page}: gaps between frames differ (up to {d} mm instead of {gap} mm)', v), k, { act: 'evengaps', label: _t('Match') }]);
    }
    if (e) { empty += e; out.push(['bad', _tn('{page}: {n} empty frame (prints white)', '{page}: {n} empty frames (print white)', e, { page: pageLabel(k) }), k, { act: 'fixpage', label: _t('Fill') }]); }
    for (const it of items) if (it.t === 'img') {
      if (S.photos[it.photo].missing) { out.push(['bad', _t('{page}: photo “{name}” is missing from the project folder (moved or deleted?)', { page: pageLabel(k), name: S.photos[it.photo].name }), k]); continue; }
      const dpi = dpiOf(S.photos[it.photo], it.place);
      const sl = slotOf(p, it.slot);
      if (!it.mini && sl && sl.fit !== 'contain' && photoLeavesGap(it)) out.push(['warn', _t('{page}: a photo does not fill its frame (background shows)', { page: pageLabel(k) }), k]);
      if (dpi < DPI_BAD) { tiny++; out.push(['bad', _t('{page}: photo at only {dpi} dpi will look blurry', { page: pageLabel(k), dpi: Math.round(dpi) }), k]); }
      else if (dpi < DPI_WARN) { low++; out.push(['warn', _t('{page}: photo at {dpi} dpi is borderline', { page: pageLabel(k), dpi: Math.round(dpi) }), k]); }
    }
    const faces = pageFaces(p);
    const cut = faces.filter(f => f.shown > .1 && f.shown < .9).length;
    if (cut) out.push(['warn', _tn('{page}: {n} face is cut off at the edge', '{page}: {n} faces are cut off at the edge', cut, { page: pageLabel(k) }), k]);
    for (const it of items) if (it.t === 'block') {
      const cal = it.kind === 'cal', page = pageLabel(k);
      if (faceCover(faces, it) > .3) out.push(['warn', cal ? _t('{page}: The calendar grid covers a face', { page }) : _t('{page}: The title covers a face', { page }), k, cal ? { act: 'placepage', label: _t('Place again') } : undefined]);
      if (unreadable(p, it, items)) out.push(['bad', cal ? _t('{page}: calendar grid is hard to read on the paper (text matches the background)', { page }) : _t('{page}: title is hard to read on the paper (text matches the background)', { page }), k]);
      if (viewOf(k).part === 'upper' ? it.y + it.h > d.h - zone : it.y < zone) out.push(['warn', cal ? _t('{page}: calendar grid reaches into the binding', { page }) : _t('{page}: title reaches into the binding', { page }), k]);
      else if (it.x < 4 || it.y < 4 || it.x + it.w > d.w - 4 || it.y + it.h > d.h - 4) out.push(['warn', cal ? _t('{page}: calendar grid is very close to the trim', { page }) : _t('{page}: title is very close to the trim', { page }), k]);
    }
  }
  // Monate, die deutlich dunkler oder heller als die anderen sind (im Hintergrund gemessen)
  refreshMonthTones(() => { if (ui.view === 'print' && outlierMonths().length) renderPrint(); });
  for (const o of outlierMonths()) out.push(['warn', o.darker ? _t('{page} is noticeably darker than the other months', { page: pageLabel(o.key) }) : _t('{page} is noticeably brighter than the other months', { page: pageLabel(o.key) }), o.key, { act: 'matchmonths', label: _t('Match') }]);
  out.push(...peopleChecks());
  out.push(...detailChecks());
  if (d.index) {
    const mode = indexMode(), o = indexOpts();
    if (mode === 'photos') {
      // Seiten ganz ohne Text (weder zur Seite noch zu einem Bild); einzelne Fotos ohne Text sind gewollt möglich
      const bare = entryLayout().keys.filter(k => !(o.pageText && (S.pages[k].caption || '').trim()) && !(o.photoText && visibleSlots(S.pages[k]).some(sl => sl.photo && S.photos[sl.photo] && (S.photos[sl.photo].caption || '').trim()))).length;
      if (bare) out.push(['warn', _tn('Photo index: {n} page without any text', 'Photo index: {n} pages without any text', bare), 'index']);
      const L = entryLayout();
      if (o.fit && !L.geom.fitted) out.push(['warn', _t('The photo index does not fit on {fit} pages; it will have {n}.', { fit: o.fit, n: L.length }), 'index']);
    } else if (!(d.indexText || '').trim()) out.push(['warn', _t('Photo index: no text yet'), 'index']);
  }
  // Jedes Foto gehört zu genau einem Monat; Mehrfachnutzung sichtbar machen
  for (const [id, keys] of Object.entries(usage())) {
    const ph = S.photos[id]; if (!ph) continue;
    const wrong = keys.filter(k => pageMonth(k) != null && pageMonth(k) !== ph.month);
    if (wrong.length) out.push(['warn', ph.month < 0 ? _t('{pages}: photo “{name}” doesn’t belong to any month', { pages: wrong.map(pageLabel).join(', '), name: ph.caption || ph.name }) : _t('{pages}: photo “{name}” belongs to {month}', { pages: wrong.map(pageLabel).join(', '), name: ph.caption || ph.name, month: MONTHS[ph.month] }), wrong[0]]);
    if (keys.length > 1) out.push(['warn', _t('Photo “{name}” is used more than once: {pages}', { name: ph.caption || ph.name, pages: keys.map(pageLabel).join(', ') }), keys[0]]);
  }
  if (d.bind.type !== 'none' && d.bind.type !== 'custom') out.push(['warn', _t('Binding holes and hanger use typical values. Enter the measurements from your print shop’s spec sheet.'), null]);
  const pr = SVC.pid && PRN.loaded ? printerOf() : null;
  if (pr && d.bleed + 1e-6 < pr.bleed) out.push(['bad', _t('Bleed {b} mm, the print profile requires {p} mm', { b: fmt1(d.bleed), p: fmt1(pr.bleed) }), null, { act: 'fixbleed', label: _t('Adjust') }]);
  else if (!pr && d.bleed < 3) out.push(['warn', _t('Bleed only {b} mm, 3 mm is usual', { b: fmt1(d.bleed) }), null]);
  return out;
}
// Schrift steht überwiegend auf Papier bzw. leerem Rahmen und hat fast dessen Farbe (z. B. weiß auf weiß)
function unreadable(p, blk, items) {
  const c = blk.kind === 'cal' ? calSettings(p) : p.title; if (!c || (c.panel && c.panel !== 'none')) return false;
  let photo = 0;
  for (const it of items) if (it.t === 'img') { const r = intersect(it.clip, blk); if (r) photo += r.w * r.h; }
  if (photo > blk.w * blk.h * .5) return false;
  const lum = (id) => { const h = cRGBraw(id).slice(1); return (parseInt(h.slice(0, 2), 16) * .299 + parseInt(h.slice(2, 4), 16) * .587 + parseInt(h.slice(4, 6), 16) * .114) / 255; };
  return Math.abs(lum(c.color) - lum(S.doc.bg)) < .35;
}
function renderPrint() {
  const d = S.doc, list = checks(), bad = list.filter(c => c[0] === 'bad').length, warn = list.length - bad;
  const keys = pageKeys();
  const errorsN = _tn('{n} error', '{n} errors', bad), notesN = _tn('{n} note', '{n} notes', warn);
  $('#v-print').innerHTML = `<div class="print">
    <div style="display:grid;gap:16px;min-width:0">
      <section class="card"><header><h2>${_t('Check')}</h2><p>${bad ? _t('{errors}, {notes}.', { errors: errorsN, notes: notesN }) : warn ? _t('No errors, {notes}.', { notes: notesN }) : _t('No problems found.')} ${_t('This check doesn’t replace the print shop’s requirements.')}</p></header>
        ${list.some(c => c[3] && c[3].act === 'fixpage') ? `<div class="row"><button class="btn small primary" data-act="autodesign">${_t('Fill all empty frames')}</button></div>` : ''}
        <ul class="checks">${list.length ? list.slice(0, 40).map(([lvl, msg, k, fix]) => `<li><span class="dot ${lvl}"></span><span>${k ? `<button data-act="jump" data-v="${k}">${esc(msg)}</button>` : esc(msg)}${fix ? ` <button class="btn small fixbtn" data-act="${fix.act}" data-v="${k}">${fix.label}</button>` : ''}</span></li>`).join('') : `<li><span class="dot"></span>${_t('All frames filled, resolution sufficient, no duplicate photos.')}</li>`}
        ${list.length > 40 ? `<li><span></span>${_t('… and {n} more', { n: list.length - 40 })}</li>` : ''}</ul></section>
      ${SVC.pid ? printCard() : ''}
      <section class="card"><header><h2>${_t('Draft PDF')}</h2><p>${SVC.pid ? _t('One file with all pages in print order. For viewing and test prints; for the print shop, use the Print PDF above.') : _t('One file with all pages in print order. For viewing and test prints, not yet checked against a print shop’s requirements.')}</p></header>
        <p>${(sz => d.duplex ? _t('{sheets} sheets, {pages} pages, {w} × {h} cm, double-sided.', sz) : _t('{sheets} sheets, {pages} pages, {w} × {h} cm.', sz))({ sheets: allSheets().length, pages: keys.length, w: fmt1(d.w / 10), h: fmt1(d.h / 10) })}</p>
        <div class="field"><label for="dpi">${_t('Quality')}</label><select id="dpi" data-bind="doc.dpi">
          ${[[300, _t('For printing (300 dpi)')], [200, _t('Smaller file (200 dpi)')], [100, _t('Quick preview (100 dpi)')]].map(([v, l]) => `<option value="${v}" ${d.dpi == v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <details class="specs-box"><summary>${_t('Technical details for the print shop')}</summary>
        <dl class="specs"><dt>${_t('Trim size')}</dt><dd>${fmt1(d.w)} × ${fmt1(d.h)} mm</dd><dt>${_t('With bleed')}</dt><dd>${_t('{w} × {h} mm ({b} mm margin that is trimmed off)', { w: fmt1(d.w + 2 * d.bleed), h: fmt1(d.h + 2 * d.bleed), b: fmt1(d.bleed) })}</dd>
          <dt>${_t('Colors')}</dt><dd>${_t('CMYK, simple conversion without an ICC profile')}</dd><dt>${_t('Font')}</dt><dd>${_t('{fonts}, embedded, text as vectors', { fonts: esc(fontNames()) })}</dd>
          <dt>${_t('Transparency')}</dt><dd>${_t('none (backdrops are flattened)')}</dd><dt>${_t('Still missing')}</dt><dd>${_t('ICC output profile, PDF/X, print shop profile')}</dd></dl>
        <div class="field"><label for="jq">${_t('JPEG quality')}</label><select id="jq" data-bind="doc.quality">
          ${[[95, _t('Very high')], [90, _t('High')], [80, _t('Medium')]].map(([v, l]) => `<option value="${v}" ${d.quality == v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <label class="check"><input type="checkbox" id="crm" data-bind="doc.cropMarks" ${d.cropMarks ? 'checked' : ''}><span>${_t('Crop marks')}<span class="hint">${_t('Only if the print shop asks for them.')}</span></span></label>
        </details>
        <button class="btn ${SVC.pid ? '' : 'primary'}" data-act="export">${_t('Create draft PDF')}</button>
        <div id="exportOut"></div>
        <p class="hint">${_t('Colors are converted to CMYK without an ICC profile; black becomes pure K.')} ${SVC.pid ? _t('Only the Print PDF is color-accurate.') : _t('Color accuracy needs the print shop’s profile: start CalenDear with the local service (see README) to get the Print PDF as PDF/X-1a here.')}</p>
      </section>
    </div>
    <section class="card"><header class="lt-head"><div><h2>${_t('Light table')}</h2><p>${ui.ltMode === 'sheets' ? _t('The print sheets in print order, front and back side by side.') : _t('How the calendar looks when hung up, with binding holes and hanger.')}</p></div><button class="btn small" data-act="wall">${_t('View on the wall')}</button></header>
      ${seg([['views', _t('Month views')], ['sheets', _t('Print sheets')]], ui.ltMode || 'views', 'ltmode')}
      <div class="lighttable">${ui.ltMode === 'sheets' ? sheetCards() : viewCards()}</div></section>
  </div>`;
}

// Was beim Aufhängen zusammen zu sehen ist
function viewGroups() {
  const mode = viewModeOf(), groups = [];
  for (const k of pageKeys()) {
    const v = viewOf(k);
    if (v.part === 'upper' || v.part === 'altB') continue;
    if (v.part === 'lower') { const up = partnerOf(k); groups.push({ label: MONTHS[v.month], keys: up ? [up, k] : [k], dir: 'col' }); continue; }
    if (mode === 'alternative' && v.part === 'front') { groups.push({ label: _t('{month}, photos A and B', { month: MONTHS[v.month] }), keys: [k, k + '-b'], dir: 'row' }); continue; }
    // übrige Rückseiten (Titelblatt, Register, freie Blätter) werden mitgedruckt, also auch hier zeigen
    groups.push({ label: v.part === 'back' && mode !== 'free' ? _t('{page} (printed too)', { page: pageLabel(k) }) : pageLabel(k), keys: [k], dir: 'col' });
  }
  return groups;
}
const ltSvg = (k) => `<button class="lt-page" data-act="jump" data-v="${k}" aria-label="${esc(pageLabel(k))}">${svgPage(S.pages[k], { mode: 'thumb', showBind: true })}</button>`;
function viewCards() {
  return viewGroups().map(g => `<div class="lt-group ${g.dir}"><div class="lt-pages">${g.keys.map(ltSvg).join('')}</div><span>${esc(g.label)}</span></div>`).join('');
}
function sheetCards() {
  let n = 0;
  return allSheets().map((sh, i) => `<div class="lt-group row"><div class="lt-pages">${[sh.front, sh.back].filter(Boolean).map(ltSvg).join('')}</div>
    <span>${_t('Sheet {n}: {pages}', { n: i + 1, pages: [sh.front, sh.back].filter(Boolean).map(k => _t('p. {n} {page}', { n: ++n, page: esc(pageShort(k)) })).join(' · ') })}</span></div>`).join('');
}

const ICON = {
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  compact: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h5V4"/><path d="M20 9h-5V4"/><path d="M4 15h5v5"/><path d="M20 15h-5v5"/></svg>',
  roomy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5"/><path d="M15 4h5v5"/><path d="M9 20H4v-5"/><path d="M15 20h5v-5"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  redo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
};
