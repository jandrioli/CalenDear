/* ---------- Local service: project folder instead of browser storage ----------
   When the UI is served by the local service (calendear serve), it works in a project folder:
   photos come from the month folders, the design state goes to calendear.json, the PDF to Export/.
   Without the service (file, GitHub Pages) everything stays in the browser as before.

   Principles:
   - The access key lives only in the address and in memory, never in browser storage.
   - Writing only with the editing lock; without the lock “View only”.
   - Months are folders: when the UI moves a photo to another month (also via undo), the file moves
     on save. Removed photos are only set aside; the files stay where they are.
   - All writing calls run one after another (queue), so they don't overtake each other. */
const SVC = {
  on: false, token: null, pid: null, info: null, session: null, readOnly: false, lock: null,
  assets: {}, queue: Promise.resolve(), timer: null, pending: false, beat: null, retry: null,
  lastScan: 0, offline: false, warnedRO: false,
  request: null, lastInput: Date.now(), asking: false,   // handover: own or other request, last input
  stamp: null, watch: null, live: null,                  // view only: calendear.json stamp, timer, last change
};
const SVC_BEAT = 15000, SVC_RETRY = 20000, SVC_ASK_IDLE = 60000;   // heartbeat every 15 s: requests arrive quickly
const SVC_WATCH = 5000;                                              // viewers check for changes every 5 s

async function api(path, { method = 'GET', body, form, keepalive = false } = {}) {
  const headers = { 'Accept-Language': LANG };   // service error messages and check report in the UI language
  if (SVC.token) headers.Authorization = 'Bearer ' + SVC.token;
  if (SVC.session) headers['X-CalenDear-Session'] = SVC.session;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const r = await fetch('api/' + path, { method, headers, body: payload, keepalive, cache: 'no-store' });
  let data = null;
  try { data = await r.json(); } catch (e) { /* not a JSON response */ }
  if (!r.ok) {
    const err = new Error((data && data.detail) || _t('The service reported error {status}.', { status: r.status }));
    err.status = r.status; err.data = data; throw err;
  }
  return data;
}
const PP = (rest = '') => `projects/${SVC.pid}${rest}`;
// Run one after another; an error does not stop the queue
function serial(fn) { const p = SVC.queue.then(fn); SVC.queue = p.catch(() => {}); return p; }

async function detectService() {
  if (location.protocol === 'file:') return false;
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 2000);
    const r = await fetch('api/health', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(t);
    const j = r.ok ? await r.json() : null;
    return !!(j && j.ok && j.version);
  } catch (e) { return false; }
}
// Name that shows others who is editing (entered once, kept in this browser); otherwise browser and device
const myName = () => { try { return localStorage.getItem('cd-name') || ''; } catch (e) { return ''; } };
const holderName = () => myName() || deviceName();
function deviceName() {
  const ua = navigator.userAgent;
  const dev = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : _t('device');
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return _t('{browser} on {device}', { browser: br, device: dev });
}
// How long ago; for locks the age the service measures with the storage's clock (computer clocks may differ)
const lockAgo = (l) => l.age != null ? agoS(l.age) : ago(l.heartbeat);
const agoS = (sec) => { const s = Math.max(0, Math.round(sec)); return s < 60 ? _t('{n} s ago', { n: s }) : s < 3600 ? _t('{n} min ago', { n: Math.round(s / 60) }) : _t('{n} h ago', { n: Math.round(s / 3600) }); };
const ago = (t) => { const s = Math.max(0, Math.round(Date.now() / 1000 - t)); return s < 60 ? _t('{n} s ago', { n: s }) : s < 3600 ? _t('{n} min ago', { n: Math.round(s / 60) }) : _t('{n} h ago', { n: Math.round(s / 3600) }); };
function setSaveState(text) { const s = $('#saveState'); if (s) s.textContent = text; }

/* ----- Photos from the project ----- */
const usable = (a) => a.widthPx > 0 && a.heightPx > 0;
const baseName = (p) => p.split('/').pop();
function assetUrls(a) {
  const q = (size) => `api/${PP(`/assets/${a.id}/thumb`)}?size=${size}&v=${a.contentHash.slice(0, 12)}c${SVC.token ? '&token=' + encodeURIComponent(SVC.token) : ''}`;
  RT.thumb[a.id] = q(360); RT.prev[a.id] = q(1600);
}
// What the file dictates (folder, size, date); caption and favourite are maintained by the UI
function fileFacts(a) {
  return { name: baseName(a.path), path: a.path, size: a.size, w: a.widthPx, h: a.heightPx, month: a.month ?? -1,
    src: a.month == null ? _N('Folder “No month”') : _N('Month folder'), date: a.captureDate || null, missing: a.status === 'missing',
    suggested: a.suggestedMonth ?? null };
}
function photoFromAsset(a, old) {
  return { id: a.id, caption: old ? old.caption : a.caption || '', fav: old ? old.fav : !!a.favorite, demo: null,
    ...(a.copyOf ? { copyOf: a.copyOf } : {}), ...fileFacts(a) };
}
function gotAsset(a) { SVC.assets[a.id] = a; assetUrls(a); return a; }
// Adapt the history (undo) to changes not made by the user (sync, new IDs)
function rebaseHistory(fn) {
  const fix = (j) => { if (!j) return j; const o = JSON.parse(j); fn(o); return JSON.stringify(o); };
  hist.past = hist.past.map(fix); hist.future = hist.future.map(fix); hist.last = fix(hist.last);
}
function renamePhoto(oldId, newId) {
  const ph = S.photos[oldId]; if (!ph) return;
  S.photos[newId] = { ...ph, id: newId }; delete S.photos[oldId];
  for (const p of Object.values(S.pages)) for (const s of [...(p.slots || []), ...(p.extra || [])]) if (s.photo === oldId) s.photo = newId;
  if (ui.photoSel.delete(oldId)) ui.photoSel.add(newId);
  const q = (x) => `"${x}"`;
  hist.past = hist.past.map(j => j.replaceAll(q(oldId), q(newId)));
  hist.future = hist.future.map(j => j.replaceAll(q(oldId), q(newId)));
  if (hist.last) hist.last = hist.last.replaceAll(q(oldId), q(newId));
}

/* ----- Opening ----- */
async function serviceStart() {
  const params = new URLSearchParams(location.search);
  SVC.token = params.get('token');
  let list = [];
  try { list = await api('projects'); } catch (e) { if (e.status === 401) { showServiceError(_t('The access key is missing or wrong. Please open the full address from the terminal, the one that contains “?token=…”.')); return 'stop'; } }
  let want = params.get('project');
  if (!want) { try { want = localStorage.getItem('cd-project'); } catch (e) { /* ignore */ } }
  if (!want && list.length === 1) want = list[0].id;     // only one project: open it right away (e.g. new device)
  if (want && list.some(p => p.id === want)) {
    try { await openProject(want); return 'open'; } catch (e) { return projectPicker(list, e.message); }
  }
  return projectPicker(list);
}
// A duplicated tab copies sessionStorage and would count as the same editor. Ask the other tabs
// whether one of them is using the session; if so, this tab gets its own.
const SVC_TABS = window.BroadcastChannel ? new BroadcastChannel('calendear-session') : null;
if (SVC_TABS) SVC_TABS.addEventListener('message', (e) => { if (e.data && e.data.ask && e.data.ask === SVC.session) SVC_TABS.postMessage({ taken: e.data.ask }); });
function sessionInUse(id) {
  if (!SVC_TABS || !id) return Promise.resolve(false);
  return new Promise((res) => {
    const done = (v) => { clearTimeout(t); SVC_TABS.removeEventListener('message', hear); res(v); };
    const hear = (e) => { if (e.data && e.data.taken === id) done(true); };
    const t = setTimeout(() => done(false), 300);
    SVC_TABS.addEventListener('message', hear); SVC_TABS.postMessage({ ask: id });
  });
}
async function openProject(pid) {
  if (SVC.pid && SVC.pid !== pid) await leaveProject();
  SVC.pid = pid; SVC.readOnly = false; SVC.lock = null; SVC.assets = {}; SVC.warnedRO = false;
  let stored = null;
  try { stored = sessionStorage.getItem('cd-session-' + pid); } catch (e) { /* ignore */ }
  SVC.session = null;                          // not before the check: we would answer ourselves as "in use"
  SVC.session = await sessionInUse(stored) ? null : stored;
  let notes, man;
  try {
    SVC.info = await api(PP());
    notes = await acquireLock();
    man = await api(PP('/manifest'));
  } catch (e) {
    // Unreachable (e.g. Nextcloud offline): don't leave a half-opened project behind – otherwise the displayed
    // calendar would belong to the new ID, without a lock and without a photo list
    if (SVC.session && !SVC.readOnly) api(PP('/lock'), { method: 'DELETE' }).catch(() => {});
    stopViewing(); SVC.pid = null; SVC.session = null; SVC.info = null;
    throw e;
  }
  applyManifest(man); SVC.stamp = man.stamp || null;
  await ensureCatalog(calLang());
  loadPrinters().then(() => { if (ui.view === 'design' && document.body.dataset.view) renderStage(); });   // only after the first render
  FACES.map = {}; FACES.on = null; prefetchFaces();
  try { localStorage.setItem('cd-project', pid); } catch (e) { /* ignore */ }
  const u = new URL(location.href); u.searchParams.set('project', pid);
  try { history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) { /* ignore */ }
  clearInterval(SVC.beat); SVC.beat = setInterval(heartbeat, SVC_BEAT);
  renderServiceBanner();
  setSaveState(SVC.readOnly ? _t('View only') : _t('Saved in the project folder'));
  if (notes && notes.length) setTimeout(() => toast(_t('Cleaned up an interrupted file move: {notes}', { notes: notes.join(' · ') }), 9000), 800);
  // Show the UI first, then offer a saved draft and fetch new photos from the folders
  if (!SVC.readOnly) setTimeout(async () => { await offerDraft(man); serviceScan(false); }, 400);
}
async function acquireLock() {
  try {
    const r = await api(PP('/lock'), { method: 'POST', body: { holder: holderName() } });
    SVC.session = r.session; SVC.readOnly = false; SVC.lock = r.lock;
    try { sessionStorage.setItem('cd-session-' + SVC.pid, r.session); } catch (e) { /* ignore */ }
    stopViewing();
    return r.recovered || [];
  } catch (e) {
    if (e.status !== 423) throw e;
    SVC.readOnly = true; SVC.lock = e.data && e.data.lock;
    startViewing();
    return [];
  }
}
function applyManifest(man) {
  const ed = man.editor || {}, fmt = FORMATS.find(f => f.id === man.format.id);
  const doc = { ...defaultDoc(), year: man.calendarYear };
  if (!ed.doc && fmt) Object.assign(doc, { format: fmt.id, w: fmt.w || man.format.widthMm, h: fmt.h || man.format.heightMm });
  // Calendar language: a new project in the language it was created in (otherwise the UI language)
  const projLang = man.language || (SVC.info && SVC.info.language);
  if (!ed.doc) doc.calLang = LANGS[projLang] ? projLang : LANG;
  S = { doc: withDefaults(ed.doc, doc), pages: ed.pages || {}, photos: {}, demo: false };
  migrateFill();
  if (ed.doc && !ed.doc.calLang) S.doc.calLang = LANG;
  for (const a of man.assets) { gotAsset(a); if (!a.excluded && usable(a)) S.photos[a.id] = photoFromAsset(a); }
  for (const p of Object.values(S.pages)) for (const s of [...(p.slots || []), ...(p.extra || [])]) if (s.photo && !S.photos[s.photo]) s.photo = null;
  ui.photoSel.clear(); ui.sel = null; ui.crop = null; ui.banner = false;
  if (!pageKeys().includes(ui.page)) ui.page = 'm0';
  ensurePages();
  hist.past = []; hist.future = []; hist.last = snap(); updateUndo();
}
const saveDraft = () => api(PP('/draft'), { method: 'PUT', body: { savedAt: new Date().toISOString(), editor: editorState(), assets: photoMeta(true) } });
async function leaveProject() {
  await flushSave();
  if (SVC.pending && !SVC.readOnly) {          // the save failed: back up first; if that fails too, stay
    await saveDraft();
    clearTimeout(SVC.timer); SVC.pending = false;
  }
  clearInterval(SVC.beat); stopViewing();
  if (SVC.session && !SVC.readOnly) { try { await api(PP('/lock'), { method: 'DELETE' }); } catch (e) { /* expires anyway */ } }
  try { sessionStorage.removeItem('cd-session-' + SVC.pid); } catch (e) { /* ignore */ }
  SVC.pid = null; SVC.session = null;
}

/* ----- Lock ----- */
// Never two heartbeats at once (tab becomes visible while the timer is also firing)
async function heartbeat() {
  if (!SVC.pid || SVC.readOnly || !SVC.session || SVC.beating) return;
  SVC.beating = true;
  try {
    const r = await api(PP('/lock/heartbeat'), { method: 'POST', body: { holder: holderName() } });
    SVC.lock = r.lock; if (SVC.offline) { SVC.offline = false; scheduleServiceSave(); }
    if (r.request && !r.request.mine && r.request.status === 'open') handoverAsked(r.request);
  }
  catch (e) { if (e.status === 423) lockLost(); else { SVC.offline = true; setSaveState(e.status === 503 ? _t('Nextcloud is briefly locked, trying again shortly …') : _t('Service unreachable')); } }
  finally { SVC.beating = false; }
}
async function retryLock() {
  if (!SVC.readOnly || !SVC.pid) return;
  try {
    const r = await api(PP('/lock'), { method: 'POST', body: { holder: holderName() } });
    await becomeEditor(r, SVC.request && SVC.request.mine ? _t('{name} handed editing over to you. You can work now.', { name: (SVC.lock && SVC.lock.holder) || '' }) : _t('The project is free now. You can keep working.'));
  } catch (e) {
    if (e.status === 423) { SVC.lock = e.data && e.data.lock; renderServiceBanner(); }
  }
}
// Lock obtained (released, handed over or taken over): load the other window's state first, then edit
async function becomeEditor(r, msg) {
  SVC.session = r.session; SVC.lock = r.lock; SVC.request = null;
  try { sessionStorage.setItem('cd-session-' + SVC.pid, r.session); } catch (e) { /* ignore */ }
  stopViewing();
  const man = await api(PP('/manifest'));
  applyManifest(man); SVC.stamp = man.stamp || null;
  SVC.readOnly = false; SVC.warnedRO = false;
  await ensureCatalog(calLang());
  renderServiceBanner(); renderAll(); setSaveState(_t('Saved in the project folder'));
  toast(msg, 6000);
  serviceScan(false);
}

/* ----- Handover ----- */
// The editor answers the request. If nobody is at the computer (no input for a minute) and everything is
// saved, it hands over by itself – otherwise the other person would be stuck.
async function handoverAsked(req) {
  if (SVC.asking || SVC.readOnly) return;
  if (Date.now() - SVC.lastInput > SVC_ASK_IDLE && !SVC.pending) { giveAway(req, true); return; }
  SVC.asking = true;
  const opened = Date.now();
  const v = await ask({ title: _t('{name} would like to edit', { name: req.name || _t('Someone') }),
    text: _t('Handing over saves your work; after that you can only view until you get editing back.'),
    buttons: [{ label: _t('Hand over'), value: 'give', primary: true }, { label: _t('5 more minutes'), value: 'later' }, { label: _t('Decline'), value: 'declined' }],
    timeout: { ms: SVC_ASK_IDLE, value: 'give', when: () => SVC.lastInput < opened } });   // no answer, nobody there: hand over
  SVC.asking = false;
  if (v === 'give') giveAway(req, false);
  else {
    try { await api(PP('/lock/answer'), { method: 'POST', body: { status: v, minutes: v === 'later' ? 5 : null } }); } catch (e) { /* ignore */ }
    if (v === 'later') { clearTimeout(SVC.laterTimer); SVC.laterTimer = setTimeout(() => { if (!SVC.readOnly) handoverAsked(req); }, 5 * 60000); }
  }
}
async function giveAway(req, auto) {
  await flushSave();
  if (SVC.pending && !SVC.readOnly) { toast(_t('Handing over failed: {error}', { error: _t('Saving failed') }), 6000); return; }
  try {
    const r = await api(PP('/lock/handover'), { method: 'POST' });
    SVC.readOnly = true; SVC.lock = r.lock; SVC.request = null; clearTimeout(SVC.timer); SVC.pending = false;
    startViewing(); renderAll();
    renderServiceBanner(); setSaveState(_t('View only'));
    toast(auto ? _t('You were away: editing has been handed over to {name}.', { name: req.name }) : _t('Editing handed over to {name}.', { name: req.name }), 8000);
  } catch (e) { toast(_t('Handing over failed: {error}', { error: e.message }), 6000); }
}
// Viewer: ask, wait for an answer, take over if necessary
async function requestEditing() {
  if (!myName()) {
    const name = await askName(); if (name == null) return;
  }
  try {
    const r = await api(PP('/lock/request'), { method: 'POST', body: { holder: holderName() } });
    SVC.session = r.session; SVC.request = r.request;
    try { sessionStorage.setItem('cd-session-' + SVC.pid, r.session); } catch (e) { /* ignore */ }
    renderServiceBanner();
  } catch (e) { toast(e.message, 6000); }
}
// A viewer checks regularly: released, request answered, or has the other person saved?
async function watchTick() {
  if (!viewOnly() || SVC.watching) return;
  SVC.watching = true;
  try {
    const r = await api(PP('/lock'));
    SVC.lock = r.lock; SVC.request = r.request && r.request.mine ? r.request : null;
    if (!r.lock || (SVC.request && SVC.request.status === 'granted')) { await retryLock(); return; }
    if (r.stamp && r.stamp !== SVC.stamp) await liveUpdate();
    renderServiceBanner();
  } catch (e) { /* try again next time */ }
  finally { SVC.watching = false; }
}
async function forceEditing() {
  const who = (SVC.lock && SVC.lock.holder) || _t('The other person');
  const ok = await ask({ title: _t('Take over without consent?'),
    text: _t('{name} has not answered. If you take over, unsaved changes there will not reach the project; they are kept there and offered the next time it is opened. Only do this if the other window really is unreachable.', { name: who }),
    buttons: [{ label: _t('Take over anyway'), value: true, primary: true }, { label: _t('Cancel'), value: false }] });
  if (!ok) return;
  try { await becomeEditor(await api(PP('/lock/force'), { method: 'POST', body: { holder: holderName() } }), _t('You are now editing the project.')); }
  catch (e) { toast(e.message, 6000); watchTick(); }
}
function askName() {
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.className = 'busy'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<form class="card"><h2>${_t('What is your name?')}</h2><p class="hint">${_t('So the other person sees who wants to edit. Stays saved in this browser.')}</p>
      <div class="field"><label for="myname">${_t('Your name')}</label><input id="myname" name="name" required maxlength="40" autocomplete="given-name"></div>
      <div class="row"><button class="btn primary" type="submit">${_t('Continue')}</button><button class="btn" type="button" data-cancel>${_t('Cancel')}</button></div></form>`;
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    const done = (v) => { document.removeEventListener('keydown', key, true); el.remove(); resolve(v); };
    document.addEventListener('keydown', key, true);
    el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const v = el.querySelector('#myname').value.trim(); if (!v) return; try { localStorage.setItem('cd-name', v); } catch (err) { /* ignore */ } done(v); });
    el.querySelector('[data-cancel]').addEventListener('click', () => done(null));
    document.body.appendChild(el); el.querySelector('#myname').focus();
  });
}
async function lockLost() {
  if (SVC.readOnly || SVC.checkingLock) return;
  // Ask first: if the lock still belongs to this session (e.g. after sleep or when two requests came at
  // the same time), carry on without a message. Only if someone else really has it is it lost.
  if (Date.now() - (SVC.recovered || 0) > 15000) {
    SVC.checkingLock = true;
    try {
      SVC.lock = (await api(PP('/lock/heartbeat'), { method: 'POST' })).lock;
      SVC.recovered = Date.now(); SVC.pending = true; scheduleServiceSave();
      return;
    } catch (e) {
      if (e.status !== 423) { SVC.offline = true; setSaveState(_t('Service unreachable')); return; }
    } finally { SVC.checkingLock = false; }
  }
  SVC.readOnly = true; clearTimeout(SVC.timer); SVC.pending = false;
  // Save the latest state on this computer; it is offered on the next open
  try { await saveDraft(); } catch (e) { /* ignore */ }
  try { const r = await api(PP('/lock')); SVC.lock = r.lock; } catch (e) { /* ignore */ }
  startViewing(); renderAll();
  renderServiceBanner(); setSaveState(_t('View only'));
  await ask({ title: _t('Being edited elsewhere'),
    text: SVC.lock ? _t('Another window ({holder}) is now editing the project. Your latest changes are backed up on this computer and will be offered the next time you open it.', { holder: SVC.lock.holder })
      : _t('Another window is now editing the project. Your latest changes are backed up on this computer and will be offered the next time you open it.'),
    buttons: [{ label: _t('Got it'), value: true, primary: true }] });
}
async function offerDraft(man) {
  let d = null;
  try { d = await api(PP('/draft')); } catch (e) { return; }
  if (!d || !d.savedAt || !d.editor) return;   // a draft stays until it is applied or discarded
  const when = new Date(d.savedAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
  const r = await ask({ title: _t('Backed-up changes found'),
    text: _t('There are changes from {when} that could no longer be saved to the project (it was being edited elsewhere in the meantime). Applying them replaces the current design.', { when }),
    buttons: [{ label: _t('Apply'), value: true, primary: true }, { label: _t('Discard'), value: false }, { label: _t('Cancel'), value: null }] });
  if (r === null) return;                      // Cancel or Escape: ask again next time
  if (r) {
    S.doc = withDefaults(d.editor.doc); S.pages = d.editor.pages || {}; migrateFill();
    if (!(d.editor.doc || {}).calLang) S.doc.calLang = 'de';
    await ensureCatalog(calLang());
    for (const [id, m] of Object.entries(d.assets || {})) if (S.photos[id]) { if ('caption' in m) S.photos[id].caption = m.caption; if ('favorite' in m) S.photos[id].fav = m.favorite; }
    ensurePages(); commit(); renderAll(); toast(_t('Backed-up changes applied.'), 5000, { label: _t('Undo'), fn: undo });
  }
  try { await api(PP('/draft'), { method: 'DELETE' }); } catch (e) { /* ignore */ }
}

/* ----- View only ----- */
// While someone edits elsewhere, the calendar here is for viewing: paging, wall, print view, print loupe,
// PDF draft. Anything that would change something is not run at all (it would be lost on takeover);
// instead a hint with “Request editing”. Last safeguard: commit() reverts any change.
// In return you watch live: when the other person saves, their state appears here within seconds.
function viewOnly() { return !!(SVC.on && SVC.pid && SVC.readOnly); }
function startViewing() {
  clearInterval(SVC.retry); SVC.retry = setInterval(retryLock, SVC_RETRY);
  clearInterval(SVC.watch); SVC.watch = setInterval(watchTick, SVC_WATCH);
  document.body.classList.add('view-only'); updateUndo();
}
function stopViewing() {
  clearInterval(SVC.retry); SVC.retry = null; clearInterval(SVC.watch); SVC.watch = null; SVC.live = null;
  document.body.classList.remove('view-only');
}
// Actions that don't change the calendar; all others are blocked while viewing
const VIEW_ACTIONS = new Set(['go', 'tab', 'page', 'nextpage', 'prevpage', 'jump', 'tg', 'vzoom', 'wall', 'ltmode',
  'hidebanner', 'compact', 'bannerphotos', 'clearerr', 'clearsel', 'crop', 'tune', 'adjmore', 'swapcancel', 'export', 'savepdf', 'printexport',
  'people', 'peopleload', 'proof', 'printeradd', 'printerdel', 'loupe', 'loupezoom', 'svcrequest', 'svcforce', 'svcretry', 'svcswitch', 'svcscan', 'immichconfig']);
// Inputs that only affect the display
const VIEW_CHANGES = new Set(['pool', 'lang', 'myname', 'proof', 'proofpaper', 'proofgamut']);
function editsCalendar(el) {
  const d = el.dataset || {};
  if (!el.closest || el.closest('[role="dialog"]')) return false;
  return !!(d.bind || d.bd || d.pageCap || d.photoCap || d.actInput || d.geo || el.classList.contains('num-in') || (d.actChange && !VIEW_CHANGES.has(d.actChange)));
}
function resetControl(el) {
  if (el.type === 'checkbox' || el.type === 'radio') el.checked = el.defaultChecked;
  else if (el.tagName === 'SELECT') { const o = [...el.options].findIndex(x => x.defaultSelected); el.selectedIndex = Math.max(0, o); }
  else if ('defaultValue' in el) el.value = el.defaultValue;
}
function viewOnlyHint() {
  if (Date.now() - (SVC.hinted || 0) < 2500) return;
  SVC.hinted = Date.now();
  const who = (SVC.lock && SVC.lock.holder) || _t('Someone else'), q = SVC.request && SVC.request.mine ? SVC.request : null;
  if (q && q.status !== 'declined') toast(_t('View only: your request is pending, {name} is being asked.', { name: who }), 5000);
  else toast(_t('View only: {name} is editing right now. You can make changes once editing is yours.', { name: who }), 7000,
    { label: q ? _t('Ask again') : _t('Request editing'), fn: requestEditing });
}
// Revert a change that got through anyway (e.g. a key in the editor); silently without own input
function refuseEdit() {
  if (hist.last && snap() !== hist.last) { restore(hist.last); renderAll(); }
  if (Date.now() - SVC.lastInput < 3000) viewOnlyHint();
}
// Adopt the other person's state without losing the view (page, section, scroll position)
async function liveUpdate() {
  if (document.querySelector('.busy') || drag.active) return;      // not in the middle of a dialog or while dragging
  const man = await api(PP('/manifest'));
  if (!viewOnly()) return;
  const before = JSON.parse(snap());
  applyManifest(man); SVC.stamp = man.stamp || null;
  const after = JSON.parse(snap()), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const docChanged = !same(before.doc, after.doc), pages = pageKeys().filter(k => !same(before.pages[k], after.pages[k]));
  if (!docChanged && !pages.length && same(before.photos, after.photos)) return;
  SVC.live = { at: Date.now(), what: docChanged ? _t('Design') : pages.length ? pageLabel(pages[0]) + (pages.length > 1 ? ' …' : '') : _t('Photos') };
  const tb = $('#tabBody'), st = tb ? tb.scrollTop : 0, sy = window.scrollY;
  renderAll();
  const tb2 = $('#tabBody'); if (tb2) tb2.scrollTop = st; window.scrollTo(0, sy);
  for (const k of docChanged ? pageKeys() : pages) {                // briefly highlight changed pages in the sidebar
    const b = $(`#strip [data-v="${k}"]`); if (b) { b.classList.remove('live'); void b.offsetWidth; b.classList.add('live'); }
  }
}

/* ----- Saving ----- */
const editorState = () => ({ v: 1, doc: S.doc, pages: S.pages });
// Caption, favourite and set-aside per photo; only differences from the service's state (or everything)
function photoMeta(all = false) {
  const out = {};
  for (const a of Object.values(SVC.assets)) {
    if (!usable(a)) continue;
    const ph = S.photos[a.id];
    const want = ph ? { caption: ph.caption || '', favorite: !!ph.fav, excluded: false } : { excluded: true };
    const diff = {};
    for (const k in want) if (all || want[k] !== (k === 'caption' ? a.caption || '' : !!a[k])) diff[k] = want[k];
    if (Object.keys(diff).length) out[a.id] = diff;
  }
  return out;
}
function scheduleServiceSave() {
  if (!SVC.pid) return;
  if (SVC.readOnly) {
    setSaveState(_t('View only – not saved'));
    if (!SVC.warnedRO) { SVC.warnedRO = true; toast(_t('View only: changes aren’t saved while the project is being edited elsewhere.'), 7000); }
    return;
  }
  SVC.pending = true; setSaveState(_t('Unsaved …'));
  clearTimeout(SVC.timer); SVC.timer = setTimeout(() => serial(serviceSave), 800);
}
function flushSave() {
  if (!SVC.pending) return SVC.queue;
  clearTimeout(SVC.timer);
  return serial(serviceSave);
}
async function serviceSave() {
  if (!SVC.pending || SVC.readOnly || !SVC.pid) return;
  SVC.pending = false;
  try {
    const touched = await syncPhotoFiles();
    const meta = photoMeta();
    await api(PP('/save'), { method: 'POST', body: { editor: editorState(), calendarYear: S.doc.year,
      format: { id: S.doc.format, widthMm: S.doc.w, heightMm: S.doc.h, bleedMm: S.doc.bleed }, assets: meta, printerProfileId: S.doc.printer || '' } });
    for (const [id, m] of Object.entries(meta)) Object.assign(SVC.assets[id], m);
    if (SVC.offline) SVC.offline = false;
    setSaveState(SVC.pending ? _t('Unsaved …') : _t('Saved in the project folder'));
    if (touched && ui.view === 'photos') renderPhotos();
  } catch (e) {
    if (e.status === 423) { lockLost(); return; }
    SVC.pending = true;
    if (e instanceof TypeError) {               // service unreachable: try again later
      SVC.offline = true; setSaveState(_t('Service unreachable – will retry'));
      clearTimeout(SVC.timer); SVC.timer = setTimeout(() => serial(serviceSave), 5000);
    } else { setSaveState(_t('Saving failed')); toast(_t('Saving failed: {error}', { error: e.message }), 8000, { label: _t('Try again'), fn: () => serial(serviceSave) }); }
  }
}
// Apply month changes and copies made in the UI as file operations
async function syncPhotoFiles() {
  let touched = false;
  const facts = {};                             // new paths, also added to the current history state
  for (const ph of Object.values(S.photos)) {
    const a = SVC.assets[ph.id], want = ph.month < 0 ? null : ph.month;
    if (!a) {
      // Copy created in the UI: now create it as its own file in the month folder
      const src = ph.copyOf && SVC.assets[ph.copyOf] ? ph.copyOf : null;
      if (!src) { delete S.photos[ph.id]; continue; }
      try {
        const c = gotAsset(await api(PP(`/assets/${src}/copy`), { method: 'POST', body: { month: want } }));
        renamePhoto(ph.id, c.id); Object.assign(S.photos[c.id], fileFacts(c)); facts[c.id] = fileFacts(c); touched = true;
      } catch (e) { if (e.status === 423) throw e; toast(_t('Couldn’t create the copy: {error}', { error: e.message }), 7000); }
      continue;
    }
    if ((a.month ?? null) === want || a.status === 'missing') continue;
    try {
      const m = gotAsset(await api(PP(`/assets/${ph.id}/move`), { method: 'POST', body: { month: want } }));
      Object.assign(ph, { path: m.path, name: baseName(m.path) }); facts[ph.id] = { path: m.path, name: baseName(m.path) }; touched = true;
    } catch (e) {
      if (e.status === 423) throw e;
      ph.month = a.month ?? -1;                 // the file stays in the old folder
      toast(_t('Couldn’t move “{name}”: {error}', { name: ph.name, error: e.message }), 8000);
    }
  }
  // Only add the file details, not the whole state: a drag in progress thus stays its own step
  if (touched && hist.last) { const o = JSON.parse(hist.last); for (const [id, f] of Object.entries(facts)) if (o.photos[id]) Object.assign(o.photos[id], f); hist.last = JSON.stringify(o); }
  return touched;
}

/* ----- Sync with the month folders ----- */
function serviceScan(manual) {
  if (!SVC.pid) return Promise.resolve();
  if (SVC.readOnly) { if (manual) toast(_t('View only: you can sync once the project is free.')); return Promise.resolve(); }
  clearTimeout(SVC.timer);
  return serial(async () => {
    await serviceSave();
    setSaveState(_t('Syncing folders …'));
    SVC.lastScan = Date.now();
    try {
      const rep = await api(PP('/scan'), { method: 'POST' });
      const list = await api(PP('/assets'));
      const ids = new Set([...rep.added, ...rep.moved, ...rep.changed, ...rep.missing, ...rep.reassigned]);
      SVC.info = await api(PP());
      if (ids.size) {
        const byId = Object.fromEntries(list.map(a => [a.id, a]));
        for (const id of ids) {
          const a = byId[id]; if (!a) continue;
          gotAsset(a);
          if (a.excluded || !usable(a)) continue;
          S.photos[id] = photoFromAsset(a, S.photos[id]);
        }
        rebaseHistory(o => { for (const id of ids) { const a = byId[id]; if (!a || a.excluded || !usable(a)) continue; o.photos[id] = o.photos[id] ? { ...o.photos[id], ...fileFacts(a) } : photoFromAsset(a); } });
        for (const id of rep.changed) delete FACES.map[id];
        renderAll();
        prefetchFaces();
      }
      setSaveState(_t('Saved in the project folder'));
      const parts = [];
      if (rep.added.length) parts.push(plural(rep.added.length, _t('new photo'), _t('new photos')));
      const resorted = new Set([...rep.moved, ...rep.reassigned]).size;
      if (resorted) parts.push(_t('{n} re-sorted', { n: resorted }));
      if (rep.changed.length) parts.push(_t('{n} changed', { n: rep.changed.length }));
      if (rep.missing.length) parts.push(_t('{n} missing', { n: rep.missing.length }));
      if (parts.length) toast(_t('Project folder: {changes}.', { changes: parts.join(', ') }), 7000, rep.added.length && ui.view !== 'photos' ? { label: _t('View'), fn: () => setView('photos') } : null);
      else if (manual) toast(_t('All up to date: the month folders and the project match.'));
    } catch (e) {
      if (e.status === 423) { lockLost(); return; }
      setSaveState(_t('Sync failed')); if (manual) toast(_t('Sync failed: {error}', { error: e.message }), 7000);
    }
  });
}

/* ----- Upload and export ----- */
async function serviceImportOne(file, month) {
  if (SVC.readOnly) throw new Error(_t('View only'));
  const fd = new FormData();
  fd.append('file', file, file.name);
  fd.append('month', month < 0 ? 'none' : String(month));
  const a = gotAsset(await serial(() => api(PP('/assets'), { method: 'POST', form: fd })));
  if (!usable(a)) throw new Error('unreadable');
  const dup = a.duplicate && S.photos[a.id];
  S.photos[a.id] = photoFromAsset(a, S.photos[a.id]);
  return dup ? 'dup' : 'ok';
}
// Take only the photo ID: search filters and share keys stay in the browser.
function immichLinkId(link, isAlbum, origin) {
  const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
  try {
    const u = new URL(link.trim());
    if (u.origin !== origin) return null;
    const path = isAlbum ? `/albums/(${uuid})` :
      `/(?:photos|search/photos|albums/${uuid}/photos|share/[^/]+/photos)/(${uuid})`;
    return u.pathname.match(new RegExp(`^${path}/?$`, 'i'))?.[1] ?? null;
  } catch (e) { return null; }
}
async function configureImmich() {
  let config;
  try { config = await api('immich/connection'); }
  catch (e) { toast(e.message, 8000); return; }
  if (!config.editable) { toast(_t('The Immich connection can only be changed on the computer running the service.')); return; }
  const dialog = document.createElement('dialog');
  dialog.className = 'card';
  dialog.setAttribute('aria-labelledby', 'immich-config-title');
  dialog.innerHTML = `<form class="picker-form" autocomplete="off">
    <h2 id="immich-config-title">${_t('Immich connection')}</h2>
    <p class="hint">${_t('Applies to all calendars of this CalenDear installation.')}</p>
    <div class="field"><label for="immich-origin">${_t('Immich address')}</label><input id="immich-origin" name="origin" type="url" placeholder="https://immich.example.org" required value="${esc(config.origin || '')}"></div>
    <div class="field"><label for="immich-key">${_t('Immich API key')}</label><input id="immich-key" name="key" type="password" autocomplete="new-password" ${config.origin ? '' : 'required'}><span class="hint">${_t('Leave empty to keep the current key if the address is unchanged.')}</span></div>
    <p class="hint" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">${_t('Save')}</button><button class="btn" type="button">${_t('Cancel')}</button></div>
  </form>`;
  const form = dialog.querySelector('form'), save = form.querySelector('[type=submit]');
  dialog.querySelector('[type=button]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    save.disabled = true;
    try {
      await api('immich/connection', { method: 'PUT', body: Object.fromEntries(new FormData(form)) });
      dialog.close(); toast(_t('Immich connection saved.'));
    } catch (e) { form.querySelector('[role=alert]').textContent = e.message; }
    finally { save.disabled = false; }
  });
  document.body.appendChild(dialog);
  dialog.showModal();
}
async function serviceImmich(isAlbum) {
  if (!SVC.pid || SVC.readOnly) return;
  const pid = SVC.pid, session = SVC.session, p = curPage(), slot = ui.sel;
  const frame = isAlbum ? null : slotOf(p, slot);
  const active = () => SVC.pid === pid && SVC.session === session && !SVC.readOnly;
  let origin;
  try { ({ origin } = await api('immich/connection')); }
  catch (e) { toast(e.message, 8000); return; }
  if (!active()) return;
  if (!origin) { toast(_t('Please set up the connection under Project → Immich connection.'), 8000); return; }
  const link = await askText({ title: isAlbum ? _t('Import Immich album') : _t('Place Immich photo'), label: isAlbum ? _t('Paste the link to the Immich album') : _t('Paste the link to the Immich photo'),
    text: isAlbum ? _t('The photos go into the month they were taken in.') : _t('Open the photo in Immich and paste the link from the address bar here.'), ok: _t('Import'), max: 2000 });
  if (link == null || !active()) return;
  const id = immichLinkId(link, isAlbum, origin);
  if (!id) {
    toast(isAlbum ? _t('Please paste the link to the album on your Immich instance.') :
      _t('Please open the single photo on your Immich instance and paste its link.'));
    return;
  }
  const bar = busy(_t('Importing Immich photos'));
  let added = 0, duplicates = 0, failed = 0, error, photo;
  const post = (path, body) => serial(() => {
    if (!active()) throw new Error(_t('The active project has changed.'));
    return api(`projects/${pid}/immich/${path}`, { method: 'POST', body });
  });
  try {
    const ids = isAlbum ? (await post(`albums/${id}`)).assets : [id];
    if (!ids.length) { toast(_t('The Immich album contains no photos that can be imported.'), 8000); return; }
    for (const [i, assetId] of ids.entries()) {
      if (!active()) break;
      try {
        const result = await post(`assets/${assetId}`, { month: isAlbum ? null : pageMonth(p.key) ?? null });
        if (!active()) break;
        const a = gotAsset(result);
        if (!usable(a)) throw new Error(_t('The photo could not be opened.'));
        S.photos[a.id] = photoFromAsset(a, S.photos[a.id]);
        photo = a.id;
        if (a.duplicate) duplicates++; else added++;
      } catch (e) {
        failed++; error = e.message;
        if (e.status === 423 || e.status === 503) throw e;
      }
      bar.update((i + 1) / ids.length, `${i + 1} / ${ids.length}`);
    }
  } catch (e) { error = e.message; }
  finally { bar.close(); }
  if (!active()) return;
  if (photo) { commit(); renderAll(); }
  if (!isAlbum && photo && frame && curPage() === p && rectOf(p, slot) && slotOf(p, slot) === frame) {
    await placePhoto(slot, photo);
    return;
  }
  toast(`${_t('Imported: {n} · Already there: {duplicates} · Failed: {failed}', { n: added, duplicates, failed })}${error ? ' — ' + error : ''}`, 8000);
}
async function serviceOriginal(ph, fx = '') {
  const id = SVC.assets[ph.id] ? ph.id : ph.copyOf;
  if (!id) return null;
  const r = await fetch(`api/${PP(`/assets/${id}/original`)}${fx ? '?fx=' + fx : ''}`, { headers: SVC.token ? { Authorization: 'Bearer ' + SVC.token } : {} });
  return r.ok ? r.blob() : null;
}
async function serviceExport(blob, name) {
  if (!SVC.pid || SVC.readOnly) return null;
  const fd = new FormData(); fd.append('file', blob, name);
  try { return (await serial(() => api(PP('/export'), { method: 'POST', form: fd }))).path; } catch (e) { return null; }
}
async function restoreExcluded() {
  for (const a of Object.values(SVC.assets)) if (usable(a) && !S.photos[a.id]) S.photos[a.id] = photoFromAsset(a);
  commit(); renderAll(); toast(_t('Set-aside photos are back.'), 4000, { label: _t('Undo'), fn: undo });
}
// Set aside = present in the project, but not (or no longer) in the photo overview
const excludedCount = () => Object.values(SVC.assets).filter(a => usable(a) && !S.photos[a.id]).length;

/* ----- Display ----- */
function renderServiceBanner() {
  const b = $('#svcBanner'); if (!b) return;
  if (!SVC.on || !SVC.pid || !SVC.readOnly) { b.hidden = true; b.innerHTML = ''; }
  else {
    const l = SVC.lock;
    b.hidden = false;
    const q = SVC.request && SVC.request.mine ? SVC.request : null, who = (l && l.holder) || _t('The other person');
    const live = SVC.live ? ' ' + _t('Last change: {what}, {ago}.', { what: SVC.live.what, ago: agoS((Date.now() - SVC.live.at) / 1000) }) : '';
    const state = !q ? _t('You see changes live; as soon as it’s free, you can continue here.')
      : q.status === 'later' ? _t('{name} will hand over in {n} minutes.', { name: who, n: q.minutes || 5 })
      : q.status === 'declined' ? _t('{name} wants to keep working.', { name: who })
      : _t('Requested – asking {name} …', { name: who });
    const canForce = q && q.status !== 'declined' && q.forceIn === 0;
    b.innerHTML = `<p><b>${_t('View only.')}</b> ${l ? esc(_t('{holder} is editing the project in another window (last active {ago}).', { holder: l.holder, ago: lockAgo(l) })) : _t('The project is being edited elsewhere right now.')}
      ${esc(state + live)}</p>
      ${!q || q.status === 'declined' ? `<button class="btn small primary" data-act="svcrequest">${q ? _t('Ask again') : _t('Request editing')}</button>` : ''}
      ${canForce ? `<button class="btn small danger" data-act="svcforce">${_t('Take over anyway …')}</button>` : ''}
      <button class="btn small" data-act="svcretry">${_t('Check now')}</button>`;
  }
  if (typeof renderAll === 'function' && document.body.dataset.view) document.documentElement.style.setProperty('--top-h', ($('.bar').offsetHeight + ($('#banner').hidden ? 0 : $('#banner').offsetHeight) + (b.hidden ? 0 : b.offsetHeight)) + 'px');
}
// Folder names of the project, as the service reports them
function svcFolders() {
  return (SVC.info && SVC.info.storage && SVC.info.storage.folders) || { photos: 'Photos', months: [], noMonth: 'No month', export: 'Export' };
}
function serviceCard() {
  const i = SVC.info || {}, loc = i.storage ? i.storage.location : '', shown = shortPath(i.storage ? i.storage.display || loc : '');
  const ex = excludedCount(), fo = svcFolders(), code = (t) => `<code>${esc(t)}</code>`;
  const state = SVC.readOnly ? _t('<b>View only</b>, the project is open elsewhere.') : _t('You’re editing the project ({device}). Other windows can only view it in the meantime.', { device: esc(deviceName()) });
  const missing = !i.missing ? '' : ' ' + _tn('<b>{n} photo is missing</b> from the folder.', '<b>{n} photos are missing</b> from the folder.', i.missing);
  return `<section class="card svc-card"><header><h2>${_t('Project folder')}</h2><p>${esc(i.title || _t('Calendar'))} ${esc(String(S.doc.year))}</p></header>
    <div class="svc-path" title="${esc(loc)}">${i.storage && i.storage.kind === 'webdav' ? ICON_CLOUD : ICON_FOLDER}<code>${esc(shown)}</code></div>
    <p class="hint">${_t('Photos live in {first} through {last}. Syncing picks up new files in these folders; the design is stored in {json}, and PDFs go to {export}.',
      { first: code(`${fo.photos}/${fo.months[0]}`), last: code(`${fo.photos}/${fo.months[11]}`), json: code('calendear.json'), export: code(fo.export + '/') })}</p>
    <p class="hint">${state}${missing}</p>
    <div class="row"><button class="btn" data-act="immichconfig">${_t('Immich connection')}</button></div>
    <div class="field"><label for="svc-name">${_t('Your name')}</label><input id="svc-name" value="${esc(myName())}" maxlength="40" placeholder="${esc(deviceName())}" data-act-change="myname" autocomplete="given-name">
      <span class="hint">${_t('When working together, shows who is editing or asking.')}</span></div>
    <div class="row"><button class="btn" data-act="svcscan">${_t('Sync folders')}</button>${ex ? `<button class="btn" data-act="svcrestore">${_tn('Restore {n} set-aside photo', 'Restore {n} set-aside photos', ex)}</button>` : ''}<button class="btn" data-act="svcswitch">${_t('Other project …')}</button></div>
  </section>`;
}
// Shorten long paths in the middle: the start and the meaningful end stay visible
const shortPath = (p, n = 44) => p.length <= n ? p : p.slice(0, 12) + '…' + p.slice(-(n - 13));
const ICON_CLOUD = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M7 18.5h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.6-1.5A4.5 4.5 0 0 0 7 18.5z"/></svg>';
const ICON_FOLDER = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>';
function showServiceError(msg) {
  const el = document.createElement('div'); el.className = 'picker';
  el.innerHTML = `<div class="picker-box"><div class="picker-brand"><span class="cmyk" aria-hidden="true"><i></i><i></i><i></i><i></i></span>CalenDear</div><h1>${_t('No access')}</h1><p class="hint">${esc(msg)}</p></div>`;
  document.body.appendChild(el);
}

/* ----- Choose project ----- */
function projectPicker(list, error = '') {
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.className = 'picker'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    const year = new Date().getFullYear() + 1;
    let tab = list.length ? 'list' : 'new', msg = error, where = 'local';   // where: this computer or WebDAV
    const vals = {};                          // inputs survive switching tab or language
    const val = (k, def) => esc(k in vals ? vals[k] : def);
    const draw = () => {
      el.setAttribute('aria-label', _t('Choose a project'));
      el.innerHTML = `<div class="picker-box">
        <div class="picker-brand"><span class="cmyk" aria-hidden="true"><i></i><i></i><i></i><i></i></span>CalenDear</div>
        <h1>${list.length ? _t('Which calendar?') : _t('Your first calendar')}</h1>
        <p class="hint">${_t('A project is a folder on this computer or in your Nextcloud, with one subfolder per month. Drop photos in there whenever you like.')}</p>
        <div class="seg picker-tabs">${[...(list.length ? [['list', _t('Recent')]] : []), ['new', _t('Create new')], ['open', _t('Open existing')]].map(([v, l]) => `<button aria-pressed="${tab === v}" data-tab="${v}">${l}</button>`).join('')}</div>
        ${msg ? `<p class="picker-err" role="alert">${esc(msg)}</p>` : ''}
        ${tab === 'list' ? `<div class="picker-list">${list.map(p => `<button class="picker-item" data-pid="${esc(p.id)}"><b>${esc(p.title)} ${esc(String(p.calendarYear))}</b><span title="${esc(p.storage && p.storage.location || '')}">${esc(shortPath(p.storage && (p.storage.display || p.storage.location) || '', 60))}</span></button>`).join('')}</div>` : ''}
        ${tab !== 'list' ? `<div class="seg picker-where">${[['local', _t('This computer')], ['dav', _t('Nextcloud / WebDAV')]].map(([v, l]) => `<button aria-pressed="${where === v}" data-where="${v}">${l}</button>`).join('')}</div>` : ''}
        ${tab === 'new' ? `<form class="picker-form" data-form="new">
          ${where === 'local' ? `<div class="field"><label for="pk-path">${_t('Folder')}</label><input type="text" id="pk-path" name="path" required value="${val('new:path', _t('~/Pictures/Calendar-{year}', { year }))}" spellcheck="false" autocomplete="off"><span class="hint">${_t('Created if it doesn’t exist yet. {tilde} is your home folder.', { tilde: '<code>~</code>' })}</span></div>` : davFields('new', val, year)}
          <div class="row"><div class="field" style="flex:1"><label for="pk-title">${_t('Title')}</label><input type="text" id="pk-title" name="title" value="${val('new:title', _t('Family Calendar'))}"></div>
          <div class="field" style="width:110px"><label for="pk-year">${_t('Calendar year')}</label><input id="pk-year" name="year" type="number" min="2000" max="2100" value="${val('new:year', year)}"></div></div>
          <button class="btn primary" type="submit">${_t('Create project')}</button></form>` : ''}
        ${tab === 'open' ? `<form class="picker-form" data-form="open">
          ${where === 'local' ? `<div class="field"><label for="pk-open">${_t('Folder containing {file}', { file: '<code>calendear.json</code>' })}</label><input type="text" id="pk-open" name="path" required value="${val('open:path', '')}" placeholder="${esc(_t('~/Pictures/Calendar-{year}', { year }))}" spellcheck="false" autocomplete="off"><span class="hint">${_t('Also works for a folder you share via Syncthing or a network drive.')}</span></div>` : davFields('open', val, year)}
          <button class="btn primary" type="submit">${_t('Open')}</button></form>` : ''}
        <div class="picker-foot">${SVC.pid ? `<button class="btn" data-cancel>${_t('Cancel')}</button>` : ''}<button class="linkish" data-browser>${_t('Try it in the browser without a project folder')}</button>${langPicker('small')}</div>
      </div>`;
      const f = el.querySelector('input'); if (f && !coarse()) f.focus();
    };
    const finish = (v) => { el.remove(); resolve(v); };
    const tryOpen = async (fn) => {
      el.classList.add('working');
      try { const s = await fn(); await openProject(s.id); finish('open'); }
      catch (e) { msg = e.message; el.classList.remove('working'); draw(); }
    };
    // Switch the language here and redraw; the general change handler (data-act-change) must not run again
    el.addEventListener('change', async (e) => {
      if (e.target.dataset.actChange !== 'lang') return;
      e.stopPropagation();
      try { await setLang(e.target.value); draw(); const s = el.querySelector('.langsel'); if (s) s.focus(); } catch (err) { console.error(err); }
    });
    el.addEventListener('input', (e) => { const fm = e.target.closest('form'); if (fm && e.target.name && e.target.name !== 'password') vals[fm.dataset.form + ':' + e.target.name] = e.target.value; });
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; msg = ''; draw(); return; }
      const w = e.target.closest('[data-where]'); if (w) { where = w.dataset.where; msg = ''; draw(); return; }
      const it = e.target.closest('[data-pid]'); if (it) { tryOpen(async () => ({ id: it.dataset.pid })); return; }
      if (e.target.closest('[data-browser]')) finish('browser');
      if (e.target.closest('[data-cancel]')) finish('cancel');
    });
    el.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target), kind = e.target.dataset.form, path = String(fd.get('path') || '').trim();
      // Location: local folder or WebDAV folder with credentials (which the service stores only on this computer)
      const loc = where === 'dav'
        ? { url: String(fd.get('url') || '').trim(), username: String(fd.get('username') || '').trim(), password: String(fd.get('password') || '') }
        : { path };
      if (!(loc.url || loc.path)) return;
      // language: calendar language of the new project
      // If a project already exists there (e.g. a shared calendar), it is opened instead of showing an error
      if (kind === 'new') tryOpen(async () => {
        try { return await api('projects', { method: 'POST', body: { ...loc, title: String(fd.get('title') || '').trim() || _t('Family Calendar'), calendarYear: +fd.get('year') || year, language: LANG } }); }
        catch (err) {
          if (err.status !== 409) throw err;
          const r = await api('projects/open', { method: 'POST', body: loc });
          setTimeout(() => toast(_t('This folder already had a calendar. It is open now; nothing new was created.'), 7000), 600);
          return r;
        }
      });
      else tryOpen(() => api('projects/open', { method: 'POST', body: loc }));
    });
    draw();
    document.body.appendChild(el);
  });
}

// Inputs for a folder in Nextcloud or on another WebDAV server
function davFields(form, val, year) {
  const ex = _t('https://cloud.example.org/remote.php/dav/files/NAME/Calendar-{year}', { year });
  return `<div class="field"><label for="pk-url-${form}">${_t('WebDAV address of the project folder')}</label><input type="url" id="pk-url-${form}" name="url" required value="${val(form + ':url', '')}" placeholder="${esc(ex)}" spellcheck="false" autocomplete="off">
      <span class="hint">${form === 'open' ? _t('For a shared folder use your own WebDAV address (Files → Settings, bottom left) and append the name the folder has in your files. The share needs edit permission.') : _t('In Nextcloud, the WebDAV address is under Files → Settings (bottom left). Add the folder name at the end; a new folder is created if needed.')}</span></div>
    <div class="row"><div class="field" style="flex:1"><label for="pk-user-${form}">${_t('User name')}</label><input type="text" id="pk-user-${form}" name="username" required value="${val(form + ':username', '')}" autocomplete="off" spellcheck="false"></div>
    <div class="field" style="flex:1"><label for="pk-pass-${form}">${_t('App password')}</label><input type="password" id="pk-pass-${form}" name="password" required autocomplete="off"></div></div>
    <p class="hint">${_t('Create an app password in Nextcloud under Settings → Security; you can revoke it at any time. The service stores it only on this computer, never in the project or the browser.')}</p>`;
}

/* ----- Events ----- */
function serviceEvents() {
  for (const ev of ['pointerdown', 'pointerup', 'keydown', 'wheel']) document.addEventListener(ev, () => { SVC.lastInput = Date.now(); }, { capture: true, passive: true });
  // View only: intercept changing clicks and inputs before they do anything
  document.addEventListener('click', (e) => {
    if (!viewOnly()) return;
    const a = e.target.closest && e.target.closest('[data-act]');
    if (!a || a.disabled || VIEW_ACTIONS.has(a.dataset.act) || a.closest('[role="dialog"]')) return;
    e.stopImmediatePropagation(); e.preventDefault(); viewOnlyHint();
  }, true);
  for (const ev of ['input', 'change']) document.addEventListener(ev, (e) => {
    if (!viewOnly() || !editsCalendar(e.target)) return;
    e.stopImmediatePropagation(); resetControl(e.target); viewOnlyHint();
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (!SVC.pid) return;
    if (document.visibilityState === 'hidden') flushSave();
    else { heartbeat(); if (SVC.readOnly) retryLock(); else if (Date.now() - SVC.lastScan > 60000) serviceScan(false); }
  });
  window.addEventListener('pagehide', (e) => {
    if (!SVC.pid || SVC.readOnly || !SVC.session || e.persisted) return;
    // Release the lock on close so other devices don't wait 2 minutes.
    // If something is still unsaved, it stays; a reload continues with the same session.
    if (!SVC.pending) api(PP('/lock'), { method: 'DELETE', keepalive: true }).catch(() => {});
  });
}
Object.assign(CHANGE_ACTIONS, {
  myname: (el) => {
    try { if (el.value.trim()) localStorage.setItem('cd-name', el.value.trim()); else localStorage.removeItem('cd-name'); } catch (e) { /* ignore */ }
    heartbeat();                                     // the new name shows up in the lock right away
  },
});
Object.assign(ACTIONS, {
  svcscan: () => serviceScan(true),
  immichconfig: () => configureImmich(),
  immichalbum: () => serviceImmich(true),
  immichphoto: () => serviceImmich(false),
  svcretry: () => retryLock(),
  svcrequest: () => requestEditing(),
  svcforce: () => forceEditing(),
  svcrestore: () => restoreExcluded(),
  svcsuggest: () => {
    const list = Object.values(S.photos).filter(p => p.month < 0 && p.suggested != null);
    for (const p of list) { p.month = p.suggested; p.src = _N('Capture date'); }
    commit(); renderPhotos();
    toast(_tn('Sorted {n} photo by capture date; the file moves into its month folder.', 'Sorted {n} photos by capture date; the files move into the month folders.', list.length), 6000, { label: _t('Undo'), fn: undo });
  },
  svcswitch: async () => {
    await flushSave();
    let list = [];
    try { list = await api('projects'); } catch (e) { /* empty */ }
    const r = await projectPicker(list);
    if (r === 'cancel') return;
    if (r === 'browser') { await leaveProject(); try { localStorage.removeItem('cd-project'); } catch (e) { /* ignore */ } location.href = location.pathname + (SVC.token ? '?token=' + encodeURIComponent(SVC.token) + '&browser=1' : '?browser=1'); return; }
    renderServiceBanner(); setView('design');
  },
});
