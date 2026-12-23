/* ---------- Languages ----------
   Texts in the source code are English and double as message ids: _t('Add photos'). Placeholders in braces:
   _t('{n} photos loaded.', { n }). Plurals: _tn('{n} photo', '{n} photos', n) ({n} is filled in). The same English
   text with different meanings gets a context: _tp('font weight', 'Light'). _N('…') only marks a text for
   translation (tables, lists); it is translated where it is shown, with _t(value).

   Translations are gettext PO files in prototype/locales/<lang>.po. build.sh turns them into JavaScript
   (node tools/i18n.cjs js): in the single-file build all catalogs are inline in I18N_DATA; in the split
   build every language is its own file in dist/locales/ (I18N_CATALOG_DIR), and the app loads only the UI
   language and the calendar language (ensureCatalog). A missing translation shows the English text and
   lands in I18N_MISSING (checked by tools/i18n-check.cjs).

   Two languages are told apart:
   - LANG: language of the app. From the browser's preferences, switchable; the browser remembers the choice.
   - calLang(): language of the printed calendar (month names, weekdays, holidays, index). Its own setting in the
     project (S.doc.calLang); by default the language of the app. */
const SOURCE_LANG = 'en';
const I18N_CATALOGS = typeof I18N_DATA !== 'undefined' ? I18N_DATA : {};
const I18N_MISSING = new Set();
const I18N_FAILED = new Set();
const I18N_LOADING = {};
// Catalogs: single-file build → all inline in I18N_DATA and I18N_CATALOG_DIR is null;
// split build → I18N_CATALOG_DIR holds the catalog files (one per language), loaded on demand.
const catalogReady = (lang) => lang === SOURCE_LANG || !!I18N_CATALOGS[lang] || I18N_FAILED.has(lang) || !I18N_AVAILABLE.includes(lang);
function ensureCatalog(lang) {
  if (catalogReady(lang) || !I18N_CATALOG_DIR) return Promise.resolve(lang);
  if (!I18N_LOADING[lang]) I18N_LOADING[lang] = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = I18N_CATALOG_DIR + lang.replace('_', '-') + '.js';
    s.onload = () => resolve(lang);
    s.onerror = () => { I18N_FAILED.add(lang); s.remove(); resolve(lang); };
    document.head.appendChild(s);
  });
  return I18N_LOADING[lang];
}

function langName(lang) {
  try {
    const n = new Intl.DisplayNames([lang], { type: 'language' }).of(lang);
    return n.charAt(0).toLocaleUpperCase(lang) + n.slice(1);
  } catch (e) { return lang; }
}
const LANGS = Object.fromEntries([SOURCE_LANG, ...I18N_AVAILABLE].map(l => [l, langName(l)]));

// Best available language for a list of language tags such as ['fr-FR', 'en-US']
function bestLang(tags) {
  const avail = Object.keys(LANGS), lower = avail.map(l => l.toLowerCase());
  for (const t of tags) {
    const tag = String(t).toLowerCase();
    let i = lower.indexOf(tag);
    if (i < 0) i = lower.findIndex(l => l.split('-')[0] === tag.split('-')[0]);
    if (i >= 0) return avail[i];
  }
  return SOURCE_LANG;
}
function detectLang() {
  try { const saved = localStorage.getItem('cd-lang'); if (saved && LANGS[saved]) return saved; } catch (e) { /* ignore */ }
  return bestLang(navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || SOURCE_LANG]);
}
let LANG = detectLang();
document.documentElement.lang = LANG;

const fillVars = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s);
function translate(lang, s, vars, ctx) {
  let r = s;
  if (lang !== SOURCE_LANG) {
    const c = I18N_CATALOGS[lang], key = ctx ? ctx + '\u0004' + s : s, m = c && c.msgs[key];
    if (m !== undefined) r = Array.isArray(m) ? m[0] : m;
    else if (c || I18N_FAILED.has(lang)) I18N_MISSING.add(key);
  }
  return fillVars(r, vars);
}
function translateN(lang, s, plural, n, vars) {
  vars = { n, ...vars };
  if (lang !== SOURCE_LANG) {
    const c = I18N_CATALOGS[lang], m = c && c.msgs[s];
    if (Array.isArray(m)) return fillVars(m[Math.min(c.plural(n), m.length - 1)], vars);
    if (c || I18N_FAILED.has(lang)) I18N_MISSING.add(s);
  }
  return fillVars(n === 1 ? s : plural, vars);
}
const calLang = () => (typeof S !== 'undefined' && S.doc && LANGS[S.doc.calLang]) ? S.doc.calLang : LANG;
const _t = (s, vars) => translate(LANG, s, vars);                          // app
const _tc = (s, vars) => translate(calLang(), s, vars);                    // printed calendar
const _tp = (ctx, s, vars) => translate(LANG, s, vars, ctx);
const _tcp = (ctx, s, vars) => translate(calLang(), s, vars, ctx);
const _tn = (s, plural, n, vars) => translateN(LANG, s, plural, n, vars);
const _tcn = (s, plural, n, vars) => translateN(calLang(), s, plural, n, vars);
const _N = (s) => s;
const locale = (lang = LANG) => (lang === SOURCE_LANG ? 'en-GB' : lang);

// Month and weekday names in a given language (_tlp: translation with context in that language)
function monthNames(lang = LANG) {
  const _tlp = (ctx, s) => translate(lang, s, null, ctx);
  return [_tlp('month', 'January'), _tlp('month', 'February'), _tlp('month', 'March'), _tlp('month', 'April'),
    _tlp('month', 'May'), _tlp('month', 'June'), _tlp('month', 'July'), _tlp('month', 'August'),
    _tlp('month', 'September'), _tlp('month', 'October'), _tlp('month', 'November'), _tlp('month', 'December')];
}
function monthNamesShort(lang = LANG) {
  const _tlp = (ctx, s) => translate(lang, s, null, ctx);
  return [_tlp('month abbreviation', 'Jan'), _tlp('month abbreviation', 'Feb'), _tlp('month abbreviation', 'Mar'),
    _tlp('month abbreviation', 'Apr'), _tlp('month abbreviation', 'May'), _tlp('month abbreviation', 'Jun'),
    _tlp('month abbreviation', 'Jul'), _tlp('month abbreviation', 'Aug'), _tlp('month abbreviation', 'Sep'),
    _tlp('month abbreviation', 'Oct'), _tlp('month abbreviation', 'Nov'), _tlp('month abbreviation', 'Dec')];
}
// Two-letter weekday names, Sunday first
function weekdays2(lang = LANG) {
  const _tlp = (ctx, s) => translate(lang, s, null, ctx);
  return [_tlp('two-letter weekday', 'Su'), _tlp('two-letter weekday', 'Mo'), _tlp('two-letter weekday', 'Tu'),
    _tlp('two-letter weekday', 'We'), _tlp('two-letter weekday', 'Th'), _tlp('two-letter weekday', 'Fr'),
    _tlp('two-letter weekday', 'Sa')];
}

// Texts in the static HTML (body.html): data-i18n (content), data-i18n-label (aria-label), data-i18n-title (title)
function applyStaticTexts(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = _t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', _t(el.dataset.i18nLabel));
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = _t(el.dataset.i18nTitle);
}
function setLang(lang) {
  if (!LANGS[lang] || lang === LANG) return Promise.resolve();
  LANG = lang;
  try { localStorage.setItem('cd-lang', lang); } catch (e) { /* ignore */ }
  document.documentElement.lang = lang;
  return ensureCatalog(lang).then(() => {
    applyStaticTexts();
    if (typeof renderAll === 'function') renderAll();
  });
}
// Language selection; each language is named in its own language
const langPicker = (cls = '') => `<select class="langsel ${cls}" data-act-change="lang" aria-label="${_t('Language')}" title="${_t('Language')}">${
  Object.entries(LANGS).map(([k, n]) => `<option value="${k}" lang="${k}"${k === LANG ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
