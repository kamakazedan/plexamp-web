// Entry point: wires the router, shell, player bar and backdrop together.
import './debug.js';
import { app, setSource, on, proxyUri, serverFor } from './state.js';
import { listServers, pickConnection, routeRank, ROUTE_KINDS } from './plex.js';
import { route, startRouter, navigate, goTab, parseHash, refresh, refreshQuietly, dropCached, outdateCached, overlayDepth, retryFailed, describeError, TAB_ROOTS } from './router.js';
import { h, icon, backHeader, spinner, errorState, checkPictures } from './ui.js';
import { player } from './player.js';
import { initBackdrop } from './backdrop.js';
import { initPlayerBar } from './nowplaying.js';
import { syncCurrent } from './components.js';
import { pageShown, isSelecting } from './selection.js';
import { forgetFormats } from './formats.js';
import { homeView, recentView } from './views/home.js';
import { browseView, playlistsView, tagsView } from './views/library.js';
import { albumView, artistView, similarArtistsView, playlistView, collectionView } from './views/detail.js';
import { phonePlaylistView } from './views/downloads.js';
import { searchView, topView, sonicPathView } from './views/search.js';
import { aiPlaylistView } from './views/aiplaylist.js';
import { appearsInView } from './views/appearsin.js';
import { live } from './live.js';
import './dj.js';
import { settingsView, settingsPageView, sourceView } from './views/settings.js';
import { loginView } from './views/login.js';
import { togetherView } from './views/together.js';
import { together } from './together.js';
import { debugLog } from './debug.js';
import { isAdmin } from './editing.js';
import { cast } from './cast.js';
import { devices } from './devices.js';
import { refreshRows } from './ratings.js';
import { initSharing, invitations } from './sharing.js';
import { startSync } from './sync.js';
import { startMissingSync } from './missingsync.js';
import { readFeatures } from './features.js';
import { watchOffline } from './offline.js';
import { startDownloads, hasDownloads, downloads, offlineNow, networkNow } from './downloads.js';
import { startLoudness } from './loudness.js';
import { connection, connectionLost, connectionBack, unreachable } from './connection.js';
import './outbox.js';

const TABS = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'playlists', label: 'Playlists', icon: 'list' },
  { id: 'search', label: 'Search', icon: 'search' },
  // (Not with the offline password: Play Together is for Plex accounts.)
  app.config.together && !app.auth?.offline && { id: 'together', label: 'Together', icon: 'together' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
].filter(Boolean);

// Views that need a signed-in user and a chosen library.
const needsSource = (view) => async (ctx) => {
  if (!app.auth?.token) return navigate('/login', { replace: true });
  if (!app.source || !app.server) return navigate('/setup', { replace: true });
  return view(ctx);
};

route('/', needsSource(homeView), { tab: 'home' });
route('/recent', needsSource(recentView), { tab: 'home' });
route('/playlists', needsSource(playlistsView), { tab: 'playlists' });
// The library is browsed from Search; these were the Library tab's.
route('/library', () => navigate('/search', { replace: true }), { tab: 'search' });
route('/library/playlists', () => navigate('/playlists', { replace: true }), { tab: 'playlists' });
route('/browse/:kind', needsSource(browseView), { tab: 'search' });
route('/tags/:field/:type', needsSource(tagsView), { tab: 'search' });
route('/album/:id', needsSource(albumView));
route('/artist/:id', needsSource(artistView));
route('/artist/:id/similar', needsSource((ctx) => similarArtistsView({ ...ctx, kind: 'similar' })));
route('/artist/:id/sonic', needsSource((ctx) => similarArtistsView({ ...ctx, kind: 'sonic' })));
route('/playlist/:id', needsSource(playlistView));
// Another server's playlist, downloaded to the phone (the Android app).
route('/downloads/:server/:id', needsSource(phonePlaylistView), { tab: 'playlists' });
route('/collection/:id', needsSource(collectionView));
route('/appears/:id', needsSource(appearsInView));
route('/search', needsSource(searchView), { tab: 'search' });
route('/top/:kind', needsSource(topView), { tab: 'search' });
// narrow: a page to read and fill in, kept to a column on big screens.
route('/sonic-path', needsSource(sonicPathView), { tab: 'search', narrow: true });
route('/ai-playlist', needsSource(aiPlaylistView), { tab: 'search', narrow: true });
route('/together', needsSource(togetherView), { tab: 'together', narrow: true });
route('/together/:session', needsSource(togetherView), { tab: 'together', narrow: true });
route('/settings', needsSource(settingsView), { tab: 'settings', narrow: true });
route('/settings/:page', needsSource(settingsPageView), { tab: 'settings', narrow: true });
route('/login', (ctx) => (app.auth?.token && app.source ? navigate('/', { replace: true }) : loginView(ctx)), { bare: true, narrow: true });
route(
  '/setup',
  (ctx) => (app.auth?.token ? sourceView({ ...ctx, firstRun: true }) : navigate('/login', { replace: true })),
  { bare: true, narrow: true },
);
route('/404', ({ el }) => el.append(h('div.empty-state', null, h('p', null, 'This page doesn’t exist.'), h('a.btn.btn-secondary', { href: '#/' }, 'Go home'))));

function buildTabs(nav) {
  nav.replaceChildren(
    ...TABS.map((t) =>
      h(
        'a.tab',
        {
          href: `#${t.id === 'home' ? '/' : `/${t.id}`}`,
          dataset: { tab: t.id },
          'aria-label': t.label,
          onclick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            goTab(t.id);
          },
        },
        icon(t.icon, 28),
        h('span.tab-label', null, t.label),
        t.id === 'together' || t.id === 'playlists' ? h('span.tab-dot', { hidden: true, 'aria-hidden': 'true' }) : null,
      ),
    ),
  );
}

// The Together tab shows a dot for invitations, and a live dot in a session.
function togetherBadge() {
  const dot = document.querySelector('#tabs .tab[data-tab=together] .tab-dot');
  const tab = dot?.parentElement;
  document.body.classList.toggle('in-together', together.active);
  if (!dot) return;
  const invited = together.invites.length > 0;
  dot.hidden = !invited && !together.active;
  dot.classList.toggle('live', together.active && !invited);
  tab.setAttribute('aria-label', invited ? `Together, ${together.invites.length} invitation${together.invites.length > 1 ? 's' : ''}` : together.active ? 'Together, in a session' : 'Together');
}

// The Playlists tab shows a dot for playlists shared with you, not added yet.
function playlistsBadge() {
  const dot = document.querySelector('#tabs .tab[data-tab=playlists] .tab-dot');
  if (!dot) return;
  const n = invitations().length;
  dot.hidden = !n;
  dot.parentElement.setAttribute('aria-label', n ? `Playlists, ${n} shared with you` : 'Playlists');
}

function onRouteChange({ route: r, tab, key, same }) {
  // Another page stops choosing several (selection.js); the same one
  // brought up to date, or sorted or filtered another way, doesn't.
  pageShown(key, same);
  document.body.classList.toggle('bare', !!r.bare);
  document.querySelectorAll('#tabs .tab').forEach((a) => {
    const active = a.dataset.tab === tab;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  requestAnimationFrame(() => {
    syncCurrent();
    refreshRows(); // a kept page, after the rating system changed
    checkPictures(); // (a kept page's, asked for again: see ui.js)
  });
}

// ---------- a page loading, or that couldn't be loaded ----------

const isRoot = (path) => Object.values(TAB_ROOTS).includes(path);

// A page still loading with nothing on it yet (see the router): the way
// back, and that it's coming; or, with your server out of reach (now, or
// once that's known), that it can't be had now (it still comes, if the
// server answers after all, and it's loaded again once it's back).
function pageLoading({ path, route: r }) {
  if (r?.bare) return null;
  const el = h('div.page-loading');
  const paint = () =>
    el.replaceChildren(
      ...[isRoot(path) ? null : backHeader(''), offlineNow() ? errorState(describeError({ network: true })) : spinner()].filter(Boolean),
    );
  paint();
  connection.addEventListener('lost', paint);
  return { el, stop: () => connection.removeEventListener('lost', paint) };
}

// A page that couldn't be loaded: why, and Try again where it could be had
// later; with nothing else on it, the way back too.
function pageFailed({ err, path, bare, retry }) {
  const box = errorState(describeError(err), unreachable(err) || err?.status === 429 ? retry : null);
  return bare && !isRoot(path) ? h('div.page-failed', null, backHeader(''), box) : box;
}

const where = (kind) => (kind === 'proxy' ? 'this container’s /pms/ proxy' : `a ${kind} address`);

// The best route to the saved server now (see pickConnection), or null.
async function bestRoute(src) {
  const servers = await listServers(app.auth.token);
  const srv = servers.find((s) => s.id === src.serverId);
  const conn = srv && (await pickConnection(srv, { proxy: proxyUri(), prefer: app.settings.route }));
  return conn ? { ...conn, srv } : null;
}

const rank = (kind) => routeRank(kind, app.settings.route);
const pickable = (src) => !app.auth?.manual && ROUTE_KINDS.includes(src.kind);
// The server set up for this app, chosen as such in Settings › Source: it
// stays the route while it answers.
const pinned = (src) => src.kind === 'proxy' && !src.connections?.length;

// Check the saved server still answers, as itself (another server can be at
// its address now: see plex.js checkIdentity); if not, look for another
// route to it (e.g. we left the house and the local address stopped
// working). And when it answers only remotely, whether a better route works
// now (back home, or this container's proxy). A route found once another
// server or library has been chosen meanwhile is let go.
// (One at a time: asked again while it's asking, it's that one's answer.
// But asked `fresh` (the phone's on another network since, say), it's asked
// again at once, and the one under way is let go: its answer may be the
// old network's.)
let ensuring = null;
let asking = 0; // the check under way, by number
let checkedAt = 0;
// Asked again as the app's shown again, once it hasn't been for this long;
// and this long after the phone's on another network.
const ASK_SHOWN_MS = 60000;
const NETWORK_SETTLE_MS = 1000;
function ensureConnection({ fresh = false } = {}) {
  if (ensuring && !fresh) return ensuring;
  const n = ++asking;
  const check = checkConnection(() => n !== asking).finally(() => {
    if (n !== asking) return;
    ensuring = null;
    checkedAt = Date.now();
  });
  ensuring = check;
  return check;
}

// (`letGo()`: whether it's been asked again afresh since, that check's
// answer counting instead.)
async function checkConnection(letGo) {
  const src = app.source;
  if (!src || !app.server) return;
  let gone = true;
  try {
    await app.server.checkIdentity({ timeout: 5000, cache: 'no-store' });
    if (letGo()) return;
    debugLog('connection', `${src.serverName} answers at ${where(src.kind)}`);
    connectionBack();
    if (bannerKind === 'connection') hideBanner();
    // A better route may answer now (back home, say).
    if (pickable(src) && !pinned(src) && rank(src.kind) > 0) {
      bestRoute(src)
        .then((conn) => {
          if (!conn || rank(conn.kind) >= rank(src.kind) || app.source !== src || letGo()) return;
          debugLog('connection', `${src.serverName} also answers at ${where(conn.kind)}: switched to it`);
          setSource({ ...src, uri: conn.uri, kind: conn.kind, token: conn.srv.token, connections: conn.srv.connections });
        })
        .catch(() => {});
    }
    return;
  } catch (err) {
    if (letGo()) return;
    const why = err.other ? 'another server answered there' : err.unreadable ? 'what answered wasn’t Plex' : err.status || 'network error';
    debugLog('connection', `${src.serverName} didn’t answer (${why}); looking for another address`, 'warn');
    if (err.status === 401) {
      showBanner('Plex rejected the saved sign-in.', 'Sign in again', () => navigate('/settings/account'));
      return;
    }
    // (It answered, if not as it should: there, if not right. Not from in
    // between, the container's /pms/ proxy with the server down, say.)
    gone = unreachable(err);
  }
  if (pickable(src)) {
    try {
      const conn = await bestRoute(src);
      if (app.source !== src || letGo()) return;
      if (conn) {
        debugLog('connection', `switched ${src.serverName} to ${where(conn.kind)}`);
        setSource({ ...src, uri: conn.uri, kind: conn.kind, token: conn.srv.token, connections: conn.srv.connections });
        connectionBack();
        refresh(); // re-render the current page against the new address
        return;
      }
    } catch {
      /* fall through to the banner */
    }
  }
  if (app.source !== src || letGo()) return;
  if (!gone) {
    showBanner(`Can’t reach ${src.serverName}.`, 'Try again', () => ensureConnection(), 'connection');
    return;
  }
  connectionLost();
  connectionBanner();
}

// The connection gone (connection.js): the banner says so, and that what's
// loaded plays on meanwhile (Load ahead), with plays and ratings kept for
// when it's back (outbox.js); asked again every so often till it is (and
// for another way to the server, as ensureConnection looks).
function connectionBanner() {
  const src = app.source;
  if (!src || !connection.lost) return;
  // (And downloads, in the Android app: see downloads.js.)
  const music = hasDownloads() ? 'Downloads and loaded music play on' : 'Loaded music plays on';
  const text =
    navigator.onLine === false
      ? `You’re offline. ${music}, and plays and ratings sync when you’re back.`
      : `Can’t reach ${src.serverName}. ${music}, and plays and ratings sync when it’s back.`;
  showBanner(text, 'Try again', () => ensureConnection(), 'connection');
}

let askAgain = 0;
connection.addEventListener('lost', () => {
  connectionBanner();
  clearInterval(askAgain);
  askAgain = setInterval(() => (app.server ? ensureConnection() : clearInterval(askAgain)), 30000);
  // (Another way to it, it may be: off the home network, say.)
  ensureConnection();
  // Pictures from the phone, or their icons (ui.js); Home with what's on the
  // phone (home.js).
  checkPictures();
  outdateCached((p) => p === '/');
  refreshIfIdle((p) => p === '/');
});
connection.addEventListener('back', () => {
  clearInterval(askAgain);
  if (bannerKind === 'connection') hideBanner();
  // What waited for the server, or couldn't be had from it, asked again.
  checkPictures({ back: true });
  retryFailed();
  outdateCached((p) => p === '/');
  refreshIfIdle((p) => p === '/');
});
window.addEventListener('offline', () => app.server && connectionLost());

let bannerKind = '';
function showBanner(text, action, onAction, kind = '') {
  const b = document.getElementById('banner');
  b.replaceChildren(h('span', null, text), h('button.banner-action', { type: 'button', onclick: onAction }, action));
  b.hidden = false;
  bannerKind = kind;
  fitBanner();
}

function hideBanner() {
  document.getElementById('banner').hidden = true;
  bannerKind = '';
  fitBanner();
}

// Pages kept clear of the banner while it shows, rather than under it (its
// top and the way back): moved down by its height (app.css, --banner-h),
// less the top of the screen the page keeps clear itself (the status bar),
// and again as that changes (a longer message, a narrower window). Scrolled
// down a page, what's on screen stays where it is.
let bannerShift = 0;
function fitBanner() {
  const b = document.getElementById('banner');
  const root = document.documentElement.style;
  if (!b || b.hidden || !b.offsetHeight) root.removeProperty('--banner-h');
  else root.setProperty('--banner-h', `max(0px, calc(${b.offsetHeight}px - var(--safe-t)))`);
  const main = document.getElementById('main');
  const shift = (main && parseFloat(getComputedStyle(main).paddingTop)) || 0;
  if (shift !== bannerShift && window.scrollY > 0) window.scrollBy(0, shift - bannerShift);
  bannerShift = shift;
}
if (window.ResizeObserver && document.getElementById('banner')) new ResizeObserver(fitBanner).observe(document.getElementById('banner'));

// ---------- live updates ----------

// Bring the page on screen up to date only when that won't pull it from
// under the user: they're near the top and nothing is open over it. (Home
// changes in place, only where something has: see refreshQuietly. Busy
// with it, it's brought up to date when it's next shown.)
function refreshIfIdle(test) {
  const { path } = parseHash();
  if (!test(path)) return;
  const busy = window.scrollY > 150 || overlayDepth() || isSelecting() || document.querySelector('.ai-progress, .view.is-editing, .view.is-sorting');
  refreshQuietly({ later: !!busy });
}

function wireLiveUpdates() {
  // Long lists keep their cached copy (and scroll position) for the back
  // button; they load fresh the next time they're opened (Home's brought
  // up to date in place then).
  const summaryPages = (p) => p === '/' || p === '/recent' || p === '/search';
  live.addEventListener('library', () => {
    app.server?.cache.clear();
    outdateCached(summaryPages);
    refreshIfIdle((p) => p === '/' || p === '/search');
  });
  live.addEventListener('playlists', (e) => {
    app.server?.forgetPlaylists();
    const ids = e.detail.ids.map(String);
    const affected = (p) => p === '/' || p === '/playlists' || (p.startsWith('/playlist/') && (!ids.length || ids.includes(p.split('/')[2])));
    outdateCached(affected);
    refreshIfIdle(affected);
  });
  live.addEventListener('scan', (e) => {
    // Albums' formats (on their covers) are looked up again once a scan's
    // done: files may have been replaced. (Not on every change it brings:
    // an album's format doesn't change as others are added.)
    if (!e.detail && document.body.classList.contains('scanning')) forgetFormats();
    document.body.classList.toggle('scanning', !!e.detail);
    document.querySelectorAll('.scan-text').forEach((n) => (n.textContent = e.detail?.title || ''));
  });
}

function keyboard() {
  document.addEventListener('keydown', (e) => {
    if (app.settings.keyboardShortcuts === false) return;
    const t = e.target;
    const typing = t.closest?.('input, textarea, select, [contenteditable="true"]');
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space' && !t.closest?.('button, a')) {
      e.preventDefault();
      player.toggle('the space bar');
    } else if (e.key === 'ArrowRight' && e.shiftKey) {
      player.next();
    } else if (e.key === 'ArrowLeft' && e.shiftKey) {
      player.prev();
    } else if (e.key === '/' && parseHash().path !== '/search') {
      e.preventDefault();
      navigate('/search');
    }
  });
}

// Text and grid sizes from Settings › Experience.
const FONT_SCALE = { small: 0.9, normal: 1, large: 1.12, larger: 1.25 };
const GRID_SCALE = { small: 0.78, normal: 1, large: 1.3 };
function applyLook() {
  const root = document.documentElement.style;
  root.setProperty('--fs', String(FONT_SCALE[app.settings.fontSize] || 1));
  root.setProperty('--grid', String(GRID_SCALE[app.settings.gridSize] || 1));
  document.body.dataset.grid = app.settings.gridSize || 'normal';
  document.body.classList.toggle('np-side-off', app.settings.sideBySide === false);
  updateTitle();
}

// What's playing in the browser tab's title.
function updateTitle() {
  const t = player.current;
  document.title = app.settings.tabTitle !== false && t ? `${player.isPlaying ? '▶ ' : ''}${t.title} · ${t.artist}` : 'plexamp-web';
}

function boot() {
  if (app.source && app.auth?.token) app.server = serverFor(app.source);
  applyLook();
  on('settings', applyLook);
  player.addEventListener('track', updateTitle);
  player.addEventListener('state', updateTitle);
  buildTabs(document.getElementById('tabs'));
  together.addEventListener('invites', togetherBadge);
  together.addEventListener('change', togetherBadge);
  initPlayerBar(document.getElementById('player-bar'));
  initBackdrop(player);
  keyboard();
  wireLiveUpdates();
  on('signout', hideBanner);
  on('source', hideBanner);
  // Kept pages ask the server the way they were built with (its address, and
  // their pictures' addresses): with another way to it, they're built again
  // next time (the page on screen is brought up to date where that's chosen).
  on('source', ({ addressChanged }) => addressChanged && dropCached(() => true));

  // Playlists downloaded to the phone, in the Android app, and what the
  // server's loudness analysis says of their tracks, kept for when it can't
  // be reached (loudness.js).
  startDownloads();
  startLoudness();

  startRouter({ mainEl: document.getElementById('main'), changed: onRouteChange, loading: pageLoading, failed: pageFailed });

  if (app.server) {
    // Signed in with the offline password: till plex.tv answers again (offline.js).
    watchOffline();
    // Settings that follow your account (sync.js), as early as can be, and
    // Missing tracks (missingsync.js).
    startSync();
    startMissingSync();
    // What the server's owner has on for everyone (features.js).
    readFeatures({ force: true });
    player.restore();
    // Still playing on another Plex player since the page was opened last?
    cast.resume();
    // Playing on another of your devices? Then this one follows it.
    devices.update();
    ensureConnection();
    isAdmin().catch(() => {});
    live.start();
    if (app.config.together) {
      together.resume().finally(() => together.watch());
    }
  }
  // Shared playlists: everyone's copy kept the same.
  if (app.config.sharing) {
    initSharing();
    on('shares', playlistsBadge);
  }
  on('source', () => app.config.together && !together.inviteTimer && together.watch());
  on('source', () => app.server && startSync());
  on('source', () => app.server && startMissingSync());
  on('source', () => app.server && readFeatures({ force: true }));
  // (Read again as the app's shown again, now and then. And the server
  // asked again at once, where it was out of reach (a phone can cut an app
  // off the network while it's out of sight), or hasn't been asked for a
  // while (the phone may be somewhere else now).)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !app.server) return;
    readFeatures();
    if (connection.lost || Date.now() - checkedAt > ASK_SHOWN_MS) ensureConnection({ fresh: true });
  });
  // The phone on another network (out of the house, from Wi-Fi to mobile
  // data, say): the way the app has to the server may not work from there
  // (its address at home), and nothing says so till what's asked of it is
  // given up on, so it's asked at once (once the network's settled).
  let network = networkNow();
  let networkSoon = 0;
  const networkChanged = () => {
    const now = networkNow();
    const other = (k) => now[k] !== null && network[k] !== null && now[k] !== network[k];
    const moved = other('metered') || other('kind');
    network = { metered: now.metered ?? network.metered, kind: now.kind ?? network.kind };
    if (!moved || !app.server) return;
    clearTimeout(networkSoon);
    networkSoon = setTimeout(() => app.server && ensureConnection({ fresh: true }), NETWORK_SETTLE_MS);
  };
  downloads.addEventListener('change', networkChanged);
  navigator.connection?.addEventListener?.('change', networkChanged);
  // Pictures from the phone that weren't known to be there (ui.js), as
  // what's downloaded changes (a moment after, as it changes often while
  // it downloads).
  let picturesSoon = 0;
  downloads.addEventListener('change', () => {
    clearTimeout(picturesSoon);
    picturesSoon = setTimeout(checkPictures, 500);
  });
  // Artist and album pages are built with the MusicBrainz ones: those kept
  // to go back to are built again once one changes.
  on('features', (e) => e?.mb && dropCached((p) => p.startsWith('/artist/') || p.startsWith('/album/')));
  // Whether menus offer collection changes (only the server's admin can).
  on('source', () => app.server && isAdmin().catch(() => {}));
  on('source', () => app.server && watchOffline());

  window.addEventListener('online', () => app.server && ensureConnection({ fresh: true }));
  window.addEventListener('unhandledrejection', (e) => {
    if (e.reason?.aborted) e.preventDefault();
  });
  // A file dropped on the page isn't opened in its place, which would leave
  // the player (and stop what's playing): only From Spotify's guide takes
  // files dropped (spotifyimport.js), and anywhere else says it can't.
  const files = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragover', (e) => {
    if (!files(e) || e.defaultPrevented) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'none';
  });
  window.addEventListener('drop', (e) => files(e) && e.preventDefault());
  // Started: what opens the page again where its files don't all arrive,
  // or says it couldn't (boot.js), has nothing to do.
  window.pwBoot?.started();
}

boot();
