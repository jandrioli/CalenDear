#!/usr/bin/env node
// Translations as gettext PO files, for the app (prototype/locales) and the local service (backend/calendear/locales).
//
//   node tools/i18n.cjs extract       collect texts from the code into the templates (app.pot, service.pot) and
//                                     update every <lang>.po: new texts are added untranslated, removed ones dropped
//   node tools/i18n.cjs check         fail if a template is out of date or a translation breaks a placeholder;
//                                     report untranslated texts per language (--strict: fail on those, too)
//   node tools/i18n.cjs init <lang>   start a new language, e.g. fr or pt_BR (both domains)
//   node tools/i18n.cjs js [lang]     print the app's catalogs as JavaScript (used by prototype/build.sh);
//                                     with a language only that catalog
//   node tools/i18n.cjs langs         print the list of available app languages as JavaScript
//
// Texts are found by their markers: _t, _tc, _tl, _N ('text'), _tp, _tcp, _tlp ('context', 'text'),
// _tn, _tcn ('singular', 'plural', n); in Python _t, _N ("text") and _tn ("singular", "plural", n).
// Arguments must be plain string literals. Also collected: data-i18n* attributes in body.html and the holiday
// names in schoolholidays.js. No dependencies beyond Node.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DOMAINS = {
  app: { dir: 'prototype/locales', pot: 'app.pot', collect: collectApp },
  service: { dir: 'backend/calendear/locales', pot: 'service.pot', collect: collectService },
};
// Plural rules for new languages (gettext Plural-Forms); others start with the English rule
const PLURAL_FORMS = {
  de: 'nplurals=2; plural=(n != 1);', en: 'nplurals=2; plural=(n != 1);', fi: 'nplurals=2; plural=(n != 1);',
  it: 'nplurals=2; plural=(n != 1);', nl: 'nplurals=2; plural=(n != 1);', sv: 'nplurals=2; plural=(n != 1);',
  es: 'nplurals=2; plural=(n != 1);', fr: 'nplurals=2; plural=(n > 1);', pt_BR: 'nplurals=2; plural=(n > 1);',
  pt: 'nplurals=2; plural=(n != 1);', pl: 'nplurals=3; plural=(n==1 ? 0 : n%10>=2 && n%10<=4 && (n%100<12 || n%100>14) ? 1 : 2);',
};

/* ---------- collecting texts ---------- */
const unescapeLit = (s) => s.replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (m, c) =>
  c[0] === 'u' && c.length === 5 ? String.fromCharCode(parseInt(c.slice(1), 16))
    : c[0] === 'x' && c.length === 3 ? String.fromCharCode(parseInt(c.slice(1), 16))
      : ({ n: '\n', t: '\t', r: '\r' })[c] ?? c);
const STR = String.raw`'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"`;   // one string literal, either quote
const lit = (m, i) => unescapeLit(m[i] !== undefined ? m[i] : m[i + 1]);
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

// Blanks out JS comments (keeping line breaks), so examples in comments are not collected
function stripComments(src) {
  let out = '', i = 0, q = null;
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (q) { out += c; if (c === '\\') { out += d || ''; i += 2; continue; } if (c === q) q = null; i++; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; out += c; i++; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2), end = e < 0 ? src.length : e + 2; out += src.slice(i, end).replace(/[^\n]/g, ' '); i = end; continue; }
    if (c === '/' && d === '/') { const e = src.indexOf('\n', i), end = e < 0 ? src.length : e; out += ' '.repeat(end - i); i = end; continue; }
    out += c; i++;
  }
  return out;
}
function scan(src, file, out, { single, ctx, plural }) {
  const S = String.raw`\s*(?:${STR})`;
  for (const m of src.matchAll(new RegExp(String.raw`(?<![\w.$])(?:${single})\(${S}`, 'g'))) out.add({ msgid: lit(m, 1) }, file, lineOf(src, m.index));
  if (ctx) for (const m of src.matchAll(new RegExp(String.raw`(?<![\w.$])(?:${ctx})\(${S}\s*,${S}`, 'g'))) out.add({ msgctxt: lit(m, 1), msgid: lit(m, 3) }, file, lineOf(src, m.index));
  for (const m of src.matchAll(new RegExp(String.raw`(?<![\w.$])(?:${plural})\(${S}\s*,${S}`, 'g'))) out.add({ msgid: lit(m, 1), msgid_plural: lit(m, 3) }, file, lineOf(src, m.index));
}
function catalog() {
  const entries = new Map();
  return {
    entries,
    add(e, file, line) {
      const k = key(e);
      const have = entries.get(k);
      if (have) {
        if ((have.msgid_plural || null) !== (e.msgid_plural || null)) throw new Error(`${file}:${line}: "${e.msgid}" is used with and without a plural, or with different plurals`);
        have.refs.push(`${file}:${line}`);
      } else entries.set(k, { ...e, refs: [`${file}:${line}`] });
    },
  };
}
const key = (e) => (e.msgctxt ? e.msgctxt + '\u0004' : '') + e.msgid;
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function collectApp() {
  const out = catalog(), dir = path.join(ROOT, 'prototype/src');
  const decode = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const html = fs.readFileSync(path.join(dir, 'body.html'), 'utf8');
  for (const m of html.matchAll(/data-i18n(?:-label|-title)?="([^"]*)"/g)) out.add({ msgid: decode(m[1]) }, 'prototype/src/body.html', lineOf(html, m.index));
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()) {
    const file = path.join(dir, f), src = fs.readFileSync(file, 'utf8');
    if (f === 'schoolholidays.js') {
      const data = JSON.parse(src.match(/const SCHOOL_HOLIDAYS = (\{[\s\S]*?\});/)[1]);
      const seen = new Set();
      for (const list of Object.values(data)) for (const [, , name] of list) if (!seen.has(name)) { seen.add(name); out.add({ msgid: name }, rel(file), lineOf(src, src.indexOf(JSON.stringify(name)))); }
      continue;
    }
    scan(stripComments(src), rel(file), out, { single: '_t|_tc|_tl|_N', ctx: '_tp|_tcp|_tlp', plural: '_tn|_tcn' });
  }
  return out.entries;
}
function collectService() {
  const out = catalog(), dir = path.join(ROOT, 'backend/calendear');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.py') ? [path.join(d, e.name)] : []));
  for (const file of walk(dir).sort()) {
    if (path.basename(file) === 'i18n.py') continue;
    scan(fs.readFileSync(file, 'utf8'), rel(file), out, { single: '_t|_N', plural: '_tn' });
  }
  return out.entries;
}

/* ---------- PO files ---------- */
const poUnquote = (s) => s.trim().slice(1, -1).replace(/\\(.)/g, (m, c) => ({ n: '\n', t: '\t' })[c] ?? c);
const poQuote = (s) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t') + '"';

function readPo(file) {
  const entries = new Map();
  let header = null;
  for (const block of fs.readFileSync(file, 'utf8').split(/\n\s*\n/)) {
    const e = { comments: [] };
    let field = null;
    for (const raw of block.split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('#~')) { field = null; continue; }
      if (line.startsWith('#,')) { if (line.includes('fuzzy')) e.fuzzy = true; continue; }
      if (line.startsWith('#:')) continue;                              // references are rewritten from the code
      if (line.startsWith('#')) { e.comments.push(line); continue; }
      const m = line.match(/^(msgctxt|msgid_plural|msgid|msgstr(?:\[(\d+)\])?)\s+(".*")$/);
      if (m) {
        field = m[1];
        if (m[2] !== undefined) { (e.msgstrs ||= [])[+m[2]] = poUnquote(m[3]); field = ['msgstrs', +m[2]]; } else e[field] = poUnquote(m[3]);
      } else if (line.startsWith('"') && field) {
        if (Array.isArray(field)) e.msgstrs[field[1]] += poUnquote(line); else e[field] += poUnquote(line);
      }
    }
    if (e.msgid === undefined) continue;
    if (e.msgid === '' && !e.msgctxt) { header = e; continue; }
    entries.set(key(e), e);
  }
  return { header, entries };
}
function headerField(header, name) {
  const m = header && header.msgstr && header.msgstr.match(new RegExp('^' + name + ':\\s*(.*)$', 'm'));
  return m ? m[1].trim() : null;
}
function writePo(file, header, entries) {
  const out = [];
  const hd = header || { comments: [], msgstr: 'Content-Type: text/plain; charset=UTF-8\n' };
  out.push([...hd.comments, 'msgid ""', 'msgstr ""', ...hd.msgstr.split(/(?<=\n)/).filter(Boolean).map(poQuote)].join('\n'));
  for (const e of entries) {
    const lines = [...(e.comments || [])];
    if (e.refs) lines.push(...chunkRefs(e.refs));
    if (e.fuzzy) lines.push('#, fuzzy');
    if (e.msgctxt) lines.push('msgctxt ' + poQuote(e.msgctxt));
    lines.push('msgid ' + poQuote(e.msgid));
    if (e.msgid_plural !== undefined) {
      lines.push('msgid_plural ' + poQuote(e.msgid_plural));
      const n = e.nplurals || 2;
      for (let i = 0; i < n; i++) lines.push(`msgstr[${i}] ` + poQuote((e.msgstrs && e.msgstrs[i]) || ''));
    } else lines.push('msgstr ' + poQuote(e.msgstr || ''));
    out.push(lines.join('\n'));
  }
  fs.writeFileSync(file, out.join('\n\n') + '\n');
}
function chunkRefs(refs) {
  const lines = [];
  let cur = '#:';
  for (const r of refs) { if (cur.length + r.length > 78 && cur !== '#:') { lines.push(cur); cur = '#:'; } cur += ' ' + r; }
  lines.push(cur);
  return lines;
}
const nplurals = (header) => +((headerField(header, 'Plural-Forms') || '').match(/nplurals\s*=\s*(\d+)/) || [0, 2])[1];
const langsOf = (dom) => fs.readdirSync(path.join(ROOT, dom.dir)).filter(f => f.endsWith('.po')).map(f => f.slice(0, -3)).sort();
const potHeader = () => ({ comments: ['# CalenDear translation template. Generated by node tools/i18n.cjs extract; do not edit.'],
  msgstr: 'Project-Id-Version: CalenDear\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n' });
const placeholders = (s) => [...new Set((s || '').match(/\{\w+\}/g) || [])].sort().join(' ');

/* ---------- commands ---------- */
function extract() {
  for (const [name, dom] of Object.entries(DOMAINS)) {
    const found = dom.collect(), dir = path.join(ROOT, dom.dir);
    fs.mkdirSync(dir, { recursive: true });
    writePo(path.join(dir, dom.pot), potHeader(), [...found.values()]);
    for (const lang of langsOf(dom)) {
      const file = path.join(dir, lang + '.po'), po = readPo(file), n = nplurals(po.header);
      let added = 0;
      const merged = [...found.values()].map(e => {
        const old = po.entries.get(key(e));
        if (!old) added++;
        return { ...e, comments: old ? old.comments : [], fuzzy: old && old.fuzzy, msgstr: old && old.msgstr, msgstrs: old && old.msgstrs, nplurals: n };
      });
      const dropped = [...po.entries.keys()].filter(k => !found.has(k)).length;
      writePo(file, po.header, merged);
      console.log(`${name}/${lang}: ${found.size} texts, ${added} new, ${dropped} removed`);
    }
    console.log(`${name}: ${found.size} texts in ${dom.pot}`);
  }
}
function check(strict) {
  let fail = false;
  for (const [name, dom] of Object.entries(DOMAINS)) {
    const found = dom.collect(), dir = path.join(ROOT, dom.dir);
    const pot = fs.existsSync(path.join(dir, dom.pot)) ? readPo(path.join(dir, dom.pot)).entries : new Map();
    const missing = [...found.keys()].filter(k => !pot.has(k)), stale = [...pot.keys()].filter(k => !found.has(k));
    if (missing.length || stale.length) {
      fail = true;
      console.error(`${name}: ${dom.pot} is out of date (${missing.length} new, ${stale.length} removed). Run: node tools/i18n.cjs extract`);
      for (const k of missing.slice(0, 10)) console.error('  new: ' + k.replace('\u0004', ' | '));
    }
    for (const lang of langsOf(dom)) {
      const po = readPo(path.join(dir, lang + '.po'));
      const untranslated = [];
      for (const k of found.keys()) {
        const e = po.entries.get(k), src = found.get(k);
        const forms = e && !e.fuzzy ? (src.msgid_plural !== undefined ? e.msgstrs || [] : [e.msgstr]) : [];
        if (!forms.length || forms.some(f => !f)) { untranslated.push(k); continue; }
        const want = placeholders(src.msgid) || placeholders(src.msgid_plural);
        for (const f of forms) {
          const got = placeholders(f);
          // a singular may leave out {n} ("one photo"), but must not invent placeholders
          if (got !== want && !(src.msgid_plural !== undefined && got.split(' ').every(p => !p || want.split(' ').includes(p)))) {
            fail = true; console.error(`${name}/${lang}: placeholders differ in "${src.msgid}": ${want || '–'} ≠ ${got || '–'}`);
          }
        }
      }
      const msg = `${name}/${lang}: ${found.size - untranslated.length}/${found.size} translated`;
      if (untranslated.length && strict) { fail = true; console.error(msg); for (const k of untranslated.slice(0, 20)) console.error('  ' + k.replace('\u0004', ' | ')); }
      else console.log(msg + (untranslated.length ? ` (${untranslated.length} missing)` : ''));
    }
  }
  if (fail) process.exit(1);
}
function init(lang) {
  if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(lang || '')) { console.error('Usage: node tools/i18n.cjs init <lang>, e.g. fr or pt_BR'); process.exit(2); }
  for (const dom of Object.values(DOMAINS)) {
    const file = path.join(ROOT, dom.dir, lang + '.po');
    if (fs.existsSync(file)) { console.log(`${rel(file)} exists`); continue; }
    const pf = PLURAL_FORMS[lang] || PLURAL_FORMS[lang.split('_')[0]] || 'nplurals=2; plural=(n != 1);';
    writePo(file, { comments: [`# CalenDear, ${lang}`], msgstr: `Language: ${lang}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\nPlural-Forms: ${pf}\n` }, []);
    console.log(`created ${rel(file)}`);
  }
  extract();
}
function catalogCode(lang) {
  const po = readPo(path.join(ROOT, DOMAINS.app.dir, lang + '.po')), msgs = {};
  for (const [k, e] of po.entries) {
    if (e.fuzzy) continue;
    if (e.msgid_plural !== undefined) { if (e.msgstrs && e.msgstrs.length && e.msgstrs.every(Boolean)) msgs[k] = e.msgstrs; } else if (e.msgstr) msgs[k] = e.msgstr;
  }
  const rule = ((headerField(po.header, 'Plural-Forms') || '').match(/plural\s*=\s*([^;]+)/) || [0, '(n != 1)'])[1].trim();
  if (!/^[\sn\d()!=<>&|?:%+-]+$/.test(rule)) throw new Error(`${lang}.po: unexpected Plural-Forms expression ${rule}`);
  const tag = lang.replace('_', '-');
  return `I18N_DATA[${JSON.stringify(tag)}] = { plural: (n) => +(${rule}), msgs: ${JSON.stringify(msgs)} };\n`;
}
function js(lang) {
  const langs = langsOf(DOMAINS.app);
  if (lang) {
    if (!langs.includes(lang)) throw new Error(`no catalog for ${lang}`);
    process.stdout.write(catalogCode(lang));
    return;
  }
  let code = '';
  for (const l of langs) code += catalogCode(l);
  process.stdout.write('// Translations, generated from prototype/locales/*.po by tools/i18n.cjs\nconst I18N_DATA = {};\n' + code);
}
function langsJs() {
  const tags = langsOf(DOMAINS.app).map(l => l.replace('_', '-'));
  process.stdout.write(`const I18N_AVAILABLE = ${JSON.stringify(tags)};\n`);
}

if (require.main === module) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'extract') extract();
  else if (cmd === 'check') check(arg === '--strict');
  else if (cmd === 'init') init(arg);
  else if (cmd === 'js') js(arg);
  else if (cmd === 'langs') langsJs();
  else { console.error('Usage: node tools/i18n.cjs extract | check [--strict] | init <lang> | js [lang] | langs'); process.exit(2); }
} else module.exports = { DOMAINS, ROOT, readPo, writePo, key, nplurals };
