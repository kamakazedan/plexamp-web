// Hash router that works like a phone app's tabs. Each tab keeps its own
// stack of pages, and Back (the page's back arrow, the browser's, or
// Android's) goes back within the tab you're in. Switching tabs returns to
// where you left that tab, and Back from a tab's first page goes to Home.
//
// To make the browser's own Back do the same, the browser history is kept
// equal to Home's stack, then the current tab's stack (when it isn't Home),
// then any open overlays (sheets, Now Playing). Switching tabs steps back
// over the old tab's pages and puts the new tab's pages in their place.
//
// Recent pages are kept (with their scroll position), so going back or
// returning to a tab shows the exact page again. Kept pages give up their
// pictures while they're off screen, pages nothing can go back to are let
// go, and beyond the last few, kept pages are limited by size, so a long
// session doesn't pile up memory.
//
// Each page in the browser's record of the tab is marked as the signed-in
// person's (history.state.e): a mark of their own, made for them on this
// device and gone when they sign out or switch user, as everything kept for
// them is. Going back to someone else's page shows Home instead, so nobody
// finds where the last person had been.
import { store, randomHex } from './plex.js';

const routes = [];
const cache = new Map(); // history key -> { el, hash, disposers }, least recently shown first
const scrolls = new Map(); // history key -> scrollY
const overlays = []; // close callbacks, top of stack last
export const TAB_ROOTS = { home: '/', playlists: '/playlists', search: '/search', together: '/together', settings: '/settings' };
const CACHE_LIMIT = 16;
const KEEP_RECENT = 4; // the page on screen and the three before it, whatever their size
const KEPT_ELEMENTS = 60000; // the others, together, up to about this many elements
const MAX_REPUSH = 10; // pages put back in the history when returning to a tab
const LANDING_MS = 3000; // a step back through the history that hasn't landed by then had nowhere to go
const NAV_KEY = 'pw.nav';

let stacks = {}; // tab -> { entries: [{ k, hash }], top }
let main;
let currentKey = null;
let currentHash = null;
let currentEntry = null;
let activeTab = 'home';
let fresh = false; // stacks were reset (new library, signed out): the next page starts them again
let seq = 0;
let waiters = [];
let popHook = null; // a tab switch waiting for history.go() to land
let landingOn = null; // ...the tab it's switching to
let moving = null; // a step back through the history of the app's own (Back, a tab's first page) not landed yet: its fallback timer
let whenLanded = null; // a tab, page or Back asked for while one of those is on its way: done once it's landed (see waitLanding)
let tabAfterOverlays = null; // a tab pressed with sheets or Now Playing open: switched to once they've closed
let onChange = () => {};
// What a page shows (app.js): `loading`, while it's loading with nothing on
// it yet a moment after it's opened (waiting for the server, say): {el,
// stop}; `failed`, where it couldn't be loaded: an element.
let hooks = { loading: null, failed: null };
const LOADING_MS = 300;

const newKey = () => `${Date.now().toString(36)}.${seq++}`;
const hashOf = (path) => `#${path}`;

const MARK = 'navMark';
let mark = null;
let markKept = true; // (false: this browser can't keep it, so a page's mark from before a reload says nothing)
function ownMark() {
  if (mark) {
    // (Kept again where it went with something else's clearing up.)
    if (!store.get(MARK)) store.set(MARK, mark);
    return mark;
  }
  const kept = store.get(MARK);
  if (typeof kept === 'string' && /^[0-9a-f]{16}$/.test(kept)) return (mark = kept);
  mark = randomHex(8);
  markKept = store.set(MARK, mark);
  return mark;
}

// Route parameters come from the address bar, so they're held to what they
// can legitimately be: ids are numbers, everything else plain words.
const PARAM = { id: '(\\d+)', type: '(\\d+)' };

export function route(pattern, view, opts = {}) {
  const keys = [];
  const rx = new RegExp(
    `^${pattern.replace(/\//g, '\\/').replace(/:(\w+)/g, (_, k) => {
      keys.push(k);
      return PARAM[k] || '([A-Za-z0-9_-]+)';
    })}$`,
  );
  routes.push({ rx, keys, view, ...opts });
}

export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs)) };
}

function match(path) {
  for (const r of routes) {
    const m = path.match(r.rx);
    if (m) {
      const params = {};
      r.keys.forEach((k, i) => (params[k] = m[i + 1]));
      return { ...r, params };
    }
  }
  return null;
}

// The tab a page belongs to: its route's own, 'bare' for sign-in pages, or
// null for pages that open in whichever tab you're in (albums, artists...).
function tabFor(hash) {
  const m = match(parseHash(hash).path);
  if (m?.bare) return 'bare';
  return m?.tab || null;
}

export function currentTab() {
  return activeTab;
}

// ---------- the stacks ----------

const stackOf = (tab) => (stacks[tab] ||= { entries: [], top: -1 });
const topOf = (tab) => {
  const s = stacks[tab];
  return s && s.top >= 0 ? s.entries[s.top] : null;
};

function save() {
  try {
    sessionStorage.setItem(NAV_KEY, JSON.stringify({ stacks, activeTab }));
  } catch {
    /* storage unavailable: Back still works until a reload */
  }
}

function loadSaved() {
  try {
    const v = JSON.parse(sessionStorage.getItem(NAV_KEY));
    return v && typeof v.stacks === 'object' && v.stacks ? v : null;
  } catch {
    return null;
  }
}

// Browsers limit how often history can be changed (Safari: 100 times in 30
// seconds), so a refusal is caught rather than breaking navigation. (A page
// kept as it was keeps its mark: see ownMark.)
function setHistory(method, state, hash) {
  try {
    history[method](state && typeof state === 'object' && !('e' in state) ? { ...state, e: ownMark() } : state, '', hash);
    return true;
  } catch {
    return false;
  }
}

// Before 0.20.0 what was typed on a page was kept in the browser's record
// of it too: it goes from any the tab comes back to (see keepState).
function forgetTyped(st) {
  if (!st || typeof st !== 'object' || !Object.prototype.hasOwnProperty.call(st, 'saved')) return st;
  const rest = { ...st };
  delete rest.saved;
  setHistory('replaceState', rest, location.hash);
  return rest;
}

function pushEntry(tab, hash) {
  const s = stackOf(tab);
  const k = newKey();
  s.entries.length = s.top + 1; // a new page drops what was "forward"
  s.entries.push({ k, hash });
  s.top += 1;
  if (!setHistory('pushState', { k, t: tab, d: s.top }, hash)) setHistory('replaceState', { k, t: tab, d: s.top }, hash);
  save();
  return k;
}

// (`keep`: what the page on screen wanted back goes to the one taking its
// place: see navigate.)
function replaceEntry(tab, hash, keep = false) {
  const s = stackOf(tab);
  const k = newKey();
  if (s.top < 0) s.top = 0;
  const was = s.entries[s.top];
  const saved = keep && was?.k === currentKey ? was.saved : null;
  s.entries[s.top] = saved ? { k, hash, saved } : { k, hash };
  setHistory('replaceState', { k, t: tab, d: s.top }, hash);
  save();
  return k;
}

// Start the stacks again from the page on screen (with Home below it when
// it's in another tab), so Back behaves from the very first page.
function startStacks(tab, hash, { replace = true } = {}) {
  stacks = {};
  fresh = false;
  activeTab = tab;
  const plan = [];
  if (tab !== 'home') plan.push(['home', hashOf(TAB_ROOTS.home)]);
  if (parseHash(hash).path !== TAB_ROOTS[tab]) plan.push([tab, hashOf(TAB_ROOTS[tab])]);
  plan.push([tab, hash]);
  plan.forEach(([t, h], i) => {
    const s = stackOf(t);
    const k = newKey();
    s.entries.push({ k, hash: h });
    s.top = s.entries.length - 1;
    setHistory(i === 0 && replace ? 'replaceState' : 'pushState', { k, t, d: s.top }, h);
  });
  save();
  return topOf(tab).k;
}

// ---------- start ----------

export function startRouter({ mainEl, changed, loading = null, failed = null }) {
  main = mainEl;
  onChange = changed || onChange;
  hooks = { loading, failed };
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('popstate', onPop);

  // Same-page links (<a href="#/album/1">) go through navigate() so every
  // entry carries a key.
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href^="#/"]');
    if (!a || a.target === '_blank') return;
    e.preventDefault();
    navigate(a.getAttribute('href').slice(1));
  });

  const st = forgetTyped(history.state) || {};
  const own = ownMark();
  if (markKept && st.k && st.e && st.e !== own) {
    // Someone else's page, in a tab the browser brought back (Reopen
    // closed tab, say), with what they'd typed in its pages: none of it.
    try {
      sessionStorage.removeItem(NAV_KEY);
    } catch {
      /* storage unavailable */
    }
    render(startStacks('home', hashOf('/')), false);
    return;
  }
  const saved = loadSaved();
  // A reload: the history and the stacks are as they were (unless they're
  // from a version of the app with other tabs).
  const knownTabs = saved && Object.keys(saved.stacks).every((t) => t in TAB_ROOTS);
  if (saved && knownTabs && st.k && st.t in TAB_ROOTS && saved.stacks[st.t]?.entries?.[st.d]?.k === st.k) {
    stacks = saved.stacks;
    activeTab = st.t;
    stacks[st.t].top = st.d;
    save();
    render(st.k, false);
    return;
  }
  const hash = location.hash || hashOf('/');
  const tab = tabFor(hash);
  if (tab === 'bare') {
    stacks = {};
    fresh = true;
    const k = newKey();
    setHistory('replaceState', { k, t: 'bare', d: 0 }, hash);
    render(k, false);
    return;
  }
  render(startStacks(tab || 'home', hash), false);
}

// ---------- moving around ----------

// `keep` (with `replace`): the new page is the one on screen another way
// (a list sorted differently, or with a filter fewer), so what it wanted
// back (keepState: what's typed in its search box, say) carries over.
export function navigate(path, { replace = false, keep = false } = {}) {
  if (waitLanding(() => navigate(path, { replace, keep }))) return;
  if (overlays.length) {
    // Close sheets/overlays first, then navigate from the page underneath.
    closeOverlays().then(() => navigate(path, { replace, keep }));
    return;
  }
  if (currentKey) scrolls.set(currentKey, window.scrollY);
  const hash = hashOf(path);
  const own = tabFor(hash);
  if (own === 'bare') {
    stacks = {};
    fresh = true;
    save();
    const k = newKey();
    setHistory(replace ? 'replaceState' : 'pushState', { k, t: 'bare', d: 0 }, hash);
    render(k, false);
    return;
  }
  const tab = own || (activeTab === 'bare' ? 'home' : activeTab);
  if (fresh || !stacks[activeTab]) {
    // Starting over: after signing in, or after switching library.
    render(startStacks(tab, hash, { replace }), false);
    return;
  }
  if (tab !== activeTab) {
    switchTab(tab, { push: hash });
    return;
  }
  render(replace ? replaceEntry(tab, hash, keep) : pushEntry(tab, hash), false, { same: replace && keep });
}

// What a page wants back when it's shown again (what's being searched for,
// say), kept with its place in this tab's stacks (in the tab's own storage,
// which signing out clears) rather than in its address or the browser's
// record of the page: it stays out of the address bar and the browser's
// history list, and none of it stays in the tab after signing out (no page
// can clear the browser's record).
// `key`: the page's own (its view's ctx.key); nothing's kept for a page
// that isn't the one on screen any more.
export function keepState(data, key) {
  if (key !== currentKey) return;
  const top = topOf(activeTab);
  if (top && top.k === currentKey) {
    top.saved = data;
    save();
  }
}

function savedFor(k) {
  for (const s of Object.values(stacks)) for (const e of s.entries) if (e.k === k) return e.saved || null;
  return null;
}

// Update the URL without adding a history entry.
export function replaceQuery(path) {
  setHistory('replaceState', { ...(history.state || {}) }, hashOf(path));
  currentHash = location.hash;
  const top = topOf(activeTab);
  if (top && top.k === currentKey) {
    top.hash = currentHash;
    save();
  }
  const entry = cache.get(currentKey);
  if (entry) entry.hash = currentHash;
}

// The page's own back arrow: back within this tab, or to `fallback` if this
// is the first page here.
export function back(fallback = '/') {
  if (waitLanding(() => back(fallback))) return;
  if (overlays.length) {
    popOverlay();
    return;
  }
  if ((stacks[activeTab]?.top ?? 0) > 0) stepBack(-1);
  else navigate(fallback, { replace: true });
}

// A tab in the tab bar: switch to it, or, if it's the one you're in, go
// back to its first page (or scroll to the top there).
export function goTab(tab) {
  // (Pressed again while switching to it: the same press.)
  if (popHook && tab === landingOn) {
    whenLanded = null;
    return;
  }
  if (waitLanding(() => goTab(tab))) return;
  if (overlays.length) {
    // (Pressed again while they close: once, the last tab pressed.)
    tabAfterOverlays = tab;
    closeOverlays().then(() => {
      if (tabAfterOverlays !== tab) return;
      tabAfterOverlays = null;
      goTab(tab);
    });
    return;
  }
  if (tab === activeTab && stacks[tab]) {
    const top = stacks[tab].top;
    if (top <= 0) window.scrollTo({ top: 0, behavior: 'smooth' });
    else stepBack(-top);
    return;
  }
  if (currentKey) scrolls.set(currentKey, window.scrollY);
  switchTab(tab);
}

// The browser steps back through the history in its own time, and the
// stacks are as they were until it's there: a tab, page or Back asked for
// meanwhile waits till it's landed (the last one asked for), or two steps
// back would go from the same place, as far again, out of the app (a tab
// pressed twice while the page was busy, say). True: it's waiting.
function waitLanding(fn) {
  if (!popHook && !moving) return false;
  whenLanded = fn;
  return true;
}

function landed() {
  clearTimeout(moving);
  moving = null;
  const next = whenLanded;
  whenLanded = null;
  next?.();
}

// Back `delta` pages in the tab, as the browser's Back does (onPop paints
// where it lands).
function stepBack(delta) {
  moving = setTimeout(landed, LANDING_MS);
  history.go(delta);
}

// history.go() is asynchronous: carry on when it lands (or after a while,
// if the browser had nothing to go back to: long enough for a busy page's).
function goBy(delta, then) {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    popHook = null;
    landingOn = null;
    then();
    landed();
  };
  const timer = setTimeout(finish, LANDING_MS);
  popHook = finish;
  history.go(delta);
}

function switchTab(tab, { push = null } = {}) {
  const from = activeTab;
  // The old tab's pages sit on top of Home's in the history: step back over them.
  const drop = from !== 'home' && stacks[from] ? stacks[from].top + 1 : 0;
  const land = () => {
    activeTab = tab;
    const s = stackOf(tab);
    if (s.top < 0) {
      s.entries = [{ k: newKey(), hash: hashOf(TAB_ROOTS[tab]) }];
      s.top = 0;
      if (tab === 'home') setHistory('pushState', { k: s.entries[0].k, t: tab, d: 0 }, s.entries[0].hash);
    }
    if (tab !== 'home') {
      if (s.top >= MAX_REPUSH) {
        // A very deep stack comes back as its first page plus the most recent ones.
        const keep = [s.entries[0], ...s.entries.slice(s.top - (MAX_REPUSH - 2), s.top + 1)];
        for (const e of s.entries.slice(1, s.top - (MAX_REPUSH - 2))) dropEntry(e.k);
        s.entries = keep;
        s.top = keep.length - 1;
      }
      for (let i = 0; i <= s.top; i++) {
        if (!setHistory('pushState', { k: s.entries[i].k, t: tab, d: i }, s.entries[i].hash)) {
          s.entries.length = i;
          s.top = i - 1;
          break;
        }
      }
    }
    if (push && topOf(tab)?.hash !== push) pushEntry(tab, push);
    save();
    const top = topOf(tab);
    if (top) render(top.k, true);
  };
  if (drop) {
    landingOn = tab;
    goBy(-drop, land);
  } else land();
}

function onPop(e) {
  const st = forgetTyped(e.state) || {};
  if (popHook) {
    popHook();
    return;
  }
  const depth = st.ov || 0;
  while (overlays.length > depth) overlays.pop()();
  if (st.k && st.e !== ownMark()) {
    // Someone else's page, from before they signed out or switched user
    // here (or from before 0.29.0): Home in its place.
    render(startStacks('home', hashOf('/')), false);
  } else if (!st.k || (st.t && st.t !== 'bare' && !(st.t in TAB_ROOTS))) {
    // A hash typed into the address bar (or an entry from a version of the
    // app with other tabs): a new page, in the tab it belongs to.
    // (The page's key as it's made here: the browser may have refused to
    // keep it in its record of the page.)
    const hash = location.hash || hashOf('/');
    const own = tabFor(hash);
    const k = newKey();
    if (own === 'bare') {
      fresh = true;
      setHistory('replaceState', { k, t: 'bare', d: 0 }, hash);
    } else {
      const tab = own || activeTab;
      const s = stackOf(tab);
      if (tab === activeTab) {
        s.entries.length = s.top + 1;
        s.entries.push({ k, hash });
        s.top += 1;
      } else {
        stacks[tab] = { entries: [{ k, hash }], top: 0 };
        activeTab = tab;
      }
      setHistory('replaceState', { k, t: tab, d: stacks[tab].top }, hash);
      save();
    }
    render(k, false);
  } else {
    if (st.t && st.t !== 'bare') {
      const s = stacks[st.t];
      if (s && s.entries[st.d]?.k === st.k) s.top = st.d;
      else stacks[st.t] = { entries: [{ k: st.k, hash: location.hash }], top: 0 }; // an old entry: carry on from it
      activeTab = st.t;
      save();
    }
    if (st.k !== currentKey || location.hash !== currentHash) render(st.k, true);
  }
  const w = waiters;
  waiters = [];
  w.forEach((fn) => fn());
  // (A step back of the app's own has landed: what was asked for meanwhile now.)
  if (moving) landed();
}

// ---------- the page cache ----------

function runDisposer(fn) {
  try {
    fn();
  } catch {
    /* a view's own clean-up failing shouldn't stop the others */
  }
}

// (`dropped`: a clean-up the page's view adds after this, still loading,
// runs at once: see render.)
function dropEntry(k) {
  const entry = cache.get(k);
  if (!entry) return;
  cache.delete(k);
  scrolls.delete(k);
  entry.dropped = true;
  for (const fn of entry.disposers.splice(0)) runDisposer(fn);
}

export function clearViewCache() {
  for (const k of [...cache.keys()]) if (k !== currentKey) dropEntry(k);
  scrolls.clear();
  stacks = {};
  fresh = true;
  save();
}

export function refresh() {
  dropEntry(currentKey);
  render(currentKey, false);
}

// Pages that couldn't be loaded (the server out of reach, say), or are
// still waiting for it, now it can be reached: the one on screen loaded
// again, and those kept to go back to when they're next shown. (Not one
// that brings itself up to date in place: see refreshQuietly.)
export function retryFailed() {
  for (const [k, entry] of [...cache]) {
    if (!(entry.failed || entry.waiting) || entry.update) continue;
    if (k === currentKey) refresh();
    else dropEntry(k);
  }
}

// The page on screen brought up to date: in place where its view can (its
// onUpdate: Home's sections stay on screen, and only what's changed in them
// changes), or else loaded again. `later`: not now (the person's busy with
// it, scrolled down, say): a page that can be brought up to date in place
// is when it's next shown.
export function refreshQuietly({ later = false } = {}) {
  const entry = cache.get(currentKey);
  if (entry?.update) {
    if (later) entry.stale = true;
    else {
      entry.stale = false;
      entry.update();
    }
  } else if (!later) refresh();
}

// Forget kept pages (other than the one on screen) whose path matches, so
// going back to them loads fresh data.
export function dropCached(test) {
  for (const [k, entry] of [...cache]) {
    if (k === currentKey) continue;
    if (test(parseHash(entry.hash).path)) dropEntry(k);
  }
}

// The same, for what's changed on the server (new music, a playlist): kept
// pages that can be brought up to date in place (see refreshQuietly) stay,
// and are when they're shown again, so going back to them shows them at
// once rather than loading.
export function outdateCached(test) {
  for (const [k, entry] of [...cache]) {
    if (k === currentKey || !test(parseHash(entry.hash).path)) continue;
    if (entry.update) entry.stale = true;
    else dropEntry(k);
  }
}

// Pages that no tab can go back to (replaced, or dropped from a tab's
// history) are let go.
function prune() {
  const reachable = new Set([currentKey]);
  for (const s of Object.values(stacks)) for (const e of s.entries) reachable.add(e.k);
  for (const k of [...cache.keys()]) if (!reachable.has(k)) dropEntry(k);
}

// Beyond the most recent few, kept pages are let go once together they're
// bigger than the budget (a list scrolled a long way can be huge). Least
// recently shown go first.
function trim() {
  const keys = [...cache.keys()];
  let total = 0;
  for (let i = keys.length - 1 - KEEP_RECENT; i >= 0; i--) {
    const entry = cache.get(keys[i]);
    if (keys[i] === currentKey) continue;
    total += entry.size || 0;
    if (total > KEPT_ELEMENTS) {
      total -= entry.size || 0;
      dropEntry(keys[i]);
    }
  }
}

// Pictures of a page that's kept but not shown are let go (their address is
// kept), and come back from the browser's cache when it's shown again.
function releaseImages(root) {
  for (const img of root.querySelectorAll('img[src]')) {
    img.dataset.keptSrc = img.getAttribute('src');
    img.removeAttribute('src');
  }
}

function restoreImages(root) {
  for (const img of root.querySelectorAll('img[data-kept-src]')) {
    img.setAttribute('src', img.dataset.keptSrc);
    delete img.dataset.keptSrc;
  }
}

function show(entry) {
  const prev = currentEntry;
  if (prev && prev !== entry && prev.el.isConnected) {
    for (const fn of prev.hiders) {
      try {
        fn();
      } catch {
        /* a view's own hook failing shouldn't stop the page changing */
      }
    }
    releaseImages(prev.el);
    prev.size = prev.el.getElementsByTagName('*').length;
  }
  restoreImages(entry.el);
  main.replaceChildren(entry.el);
  currentEntry = entry;
  prune();
  trim();
}

// ---------- overlays ----------

export function pushOverlay(close) {
  overlays.push(close);
  setHistory('pushState', { ...(history.state || {}), ov: overlays.length }, location.hash);
}

// Called by an overlay's own close button: step back through history so the
// entry it pushed is consumed. (One step at a time: pressed again while it's
// on its way, it's the same press; see waitLanding.)
let overlayStep = null;
function stepOverlays(n) {
  if (overlayStep) return overlayStep;
  overlayStep = new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      overlayStep = null;
      resolve();
    };
    // (Nowhere to step back to, where the browser didn't keep their
    // place: closed here instead, so they still close.)
    const timer = setTimeout(() => {
      const depth = Math.max(0, overlays.length - n);
      while (overlays.length > depth) overlays.pop()();
      finish();
    }, LANDING_MS);
    waiters.push(finish);
    history.go(-n);
  });
  return overlayStep;
}

export function popOverlay() {
  if (!overlays.length) return Promise.resolve();
  return stepOverlays(1);
}

// ...all of them (after one on its way, what's left).
export function closeOverlays() {
  if (!overlays.length) return Promise.resolve();
  if (overlayStep) return overlayStep.then(() => closeOverlays());
  return stepOverlays(overlays.length);
}

export function overlayDepth() {
  return overlays.length;
}

// ---------- rendering ----------

// `same`: it's the page on screen another way (see navigate's `keep`).
async function render(k, useCache, { same = false } = {}) {
  const { path, query } = parseHash();
  const m = match(path) || match('/404');
  currentKey = k;
  currentHash = location.hash;
  // (`key`: the page's entry: the same when it's shown again brought up to
  // date, by refresh().)
  onChange({ path, route: m, tab: activeTab, key: k, same });

  const cached = useCache ? cache.get(k) : null;
  if (cached && cached.hash === location.hash) {
    // Most recently shown last, so the least recently shown is dropped first.
    cache.delete(k);
    cache.set(k, cached);
    show(cached);
    const y = scrolls.get(k) || 0;
    requestAnimationFrame(() => window.scrollTo(0, y));
    // (Something on it changed while it was put aside: see outdateCached.)
    if (cached.stale && cached.update) {
      cached.stale = false;
      cached.update();
    }
    return;
  }
  dropEntry(k);

  const el = document.createElement('div');
  // Pages to read and fill in keep to a column on big screens (app.css).
  el.className = m.narrow ? 'view view-narrow' : 'view';
  const entry = { el, hash: location.hash, disposers: [], hiders: [], size: 0, update: null, stale: false, failed: false, waiting: false };
  cache.set(k, entry);
  while (cache.size > CACHE_LIMIT) dropEntry(cache.keys().next().value);
  show(entry);
  window.scrollTo(0, 0);

  // Nothing on it a moment after it's opened (waiting for the server, say):
  // it says it's coming (with the way back), till its view puts something
  // on it or is done.
  let placeholder = null;
  let watcher = null;
  const unplace = () => {
    clearTimeout(soon);
    watcher?.disconnect();
    entry.waiting = false;
    if (!placeholder) return;
    placeholder.stop?.();
    placeholder.el.remove();
    placeholder = null;
  };
  const soon = hooks.loading
    ? setTimeout(() => {
        if (entry.dropped || el.childElementCount) return;
        placeholder = hooks.loading({ path, route: m });
        if (!placeholder?.el) return;
        entry.waiting = true;
        el.append(placeholder.el);
        watcher = new MutationObserver(() => [...el.children].some((c) => c !== placeholder?.el) && unplace());
        watcher.observe(el, { childList: true });
      }, LOADING_MS)
    : 0;

  try {
    // onDispose: for a view's own listeners and timers, run when the page
    // is no longer kept (at once, for a page let go while it was still
    // loading: refreshed, say). onHide: run each time the page is put aside
    // (a playlist unlocked for editing locks again, say). onUpdate: how the
    // page brings itself up to date in place (see refreshQuietly).
    await m.view({
      params: m.params,
      query,
      saved: savedFor(k),
      path,
      el,
      key: k,
      onDispose: (fn) => (entry.dropped ? runDisposer(fn) : entry.disposers.push(fn)),
      onHide: (fn) => entry.hiders.push(fn),
      onUpdate: (fn) => (entry.update = fn),
    });
    unplace();
  } catch (err) {
    unplace();
    // (A page let go while it was loading, refreshed, say: nothing to show.)
    if (entry.dropped) return;
    console.error(err);
    // (Loaded again once the server's back: see retryFailed.)
    entry.failed = true;
    if (!el.querySelector('.error-state')) {
      // (`bare`: nothing else on it, not even the way back.)
      const retry = () => cache.get(currentKey) === entry && refresh();
      let box = hooks.failed?.({ err, path, route: m, bare: !el.childElementCount, retry });
      if (!box) {
        box = document.createElement('div');
        box.className = 'error-state';
        box.textContent = describeError(err);
      }
      el.append(box);
    }
  }
}

export function describeError(err) {
  // (The player's own features say what went wrong themselves.)
  if (err?.mb && err.message) return err.message;
  if (err?.network && navigator.onLine === false) return 'You’re offline. This needs your Plex server.';
  if (err?.network) return "Can't reach your Plex server. Check that it's online and that this device can connect to it.";
  if (err?.status === 401) return 'Plex rejected this sign-in. Sign out and sign in again.';
  if (err?.status === 404) return 'This item no longer exists on your server.';
  if (err?.status) return `Your server returned an error (${err.status}).`;
  return err?.message || 'Something went wrong.';
}
