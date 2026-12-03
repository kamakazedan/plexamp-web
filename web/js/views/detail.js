import { app } from '../state.js';
import { normTrack } from '../plex.js';
import { back, dropCached, describeError, refresh, popOverlay } from '../router.js';
import {
  h,
  art,
  icon,
  backHeader,
  collapseWhenHidden,
  sectionHeader,
  shelf,
  grid,
  row,
  iconButton,
  clampText,
  pagedList,
  emptyState,
  errorState,
  enableDrag,
  askText,
  confirmAction,
  toast,
  fmt,
  pointOut,
  learned,
  sheet,
  download,
  fileDate,
} from '../ui.js';
import { albumCard, artistCard, trackRow, numberedList, collectionCard, playlistCard, playlistArt } from '../components.js';
import { sharingOn, freshShares, sharesSoon, shareOf, syncShare, sharedPlaylistChanged, sharedMark, stopSharing, leaveShared } from '../sharing.js';
import { openShareDialog, leaveDialog, shareLine } from './share.js';
import {
  playAlbum,
  playArtist,
  playPlaylist,
  playCollection,
  artistRadio,
  playlistRadio,
  albumMenu,
  artistMenu,
  playlistMenu,
  collectionMenu,
  playList,
  trackMenu,
} from '../actions.js';
import { isAdmin } from '../editing.js';
import { codecsOf, albumFormatOf, audioStream, wantsDetail } from '../formats.js';
import { norm } from '../missinglist.js';
import { browseHref } from './library.js';
import { mbFeatures, mbOn, artistOnMB, albumsOnMB, matchGroup, albumKey, kindOf, plexKind, firstYear, sameTitle, apartFromNamesakes, RELEASE_KINDS, KIND_NAMES, mbidOf, exactAlbum, shortRelease, kindsAgree, notThatRecording, mbOwnServer, albumTracks, placeholderArtist } from '../mb.js';
import { releasesFromHubs, albumOfTrack, creditedTo } from '../hubs.js';
import { artistAppearsIn } from '../membership.js';
import { chooseMissingKinds, missingKinds } from './serverowner.js';
import { canSetFeatures } from '../features.js';
import { copyText, toCsv } from '../missing.js';
import { clearSelection } from '../selection.js';
import { sortChoices, sortedOrder, restoreOrder, saveOrder } from '../sorting.js';
import { unreachable } from '../connection.js';
import { isDownloaded, offlineNow, askOrPhone, downloadedCover } from '../downloads.js';
import { downloadLine, offlinePlaylistView } from './downloads.js';

function actionButtons(buttons) {
  return h(
    'div.hero-actions',
    null,
    buttons.map((b) =>
      h(
        `button.btn.${b.primary ? 'btn-primary' : 'btn-secondary'}`,
        { type: 'button', onclick: b.onClick, 'aria-label': b.label },
        icon(b.icon, 20),
        h('span', null, b.label),
      ),
    ),
  );
}

const year = (m) => m.year || (m.originallyAvailableAt || '').slice(0, 4) || null;

// The album's best-known tracks (Plex's play counts from Last.fm), for the
// "popular" badge: up to three, and only clear favourites.
function popularIds(tracks) {
  if (app.settings.popularTracks === false || tracks.length < 4) return new Set();
  const counted = tracks.filter((t) => t.ratingCount > 0).sort((a, b) => b.ratingCount - a.ratingCount);
  if (counted.length < 2) return new Set();
  const top = counted[0].ratingCount;
  return new Set(counted.slice(0, 3).filter((t) => t.ratingCount >= top * 0.3).map((t) => t.id));
}

// "FLAC 24/96" style badge (formats.js); bit depth and sample rate come
// from the first track's stream details.
function codecBadge(tracks) {
  if (app.settings.codecInfo === false) return null;
  const codecs = codecsOf(tracks);
  const f = albumFormatOf(codecs);
  if (!f) return null;
  const badge = h('span.codec-badge', null, f.text);
  if (wantsDetail(codecs)) {
    app.server
      .trackDetail(tracks[0].id)
      .then((d) => {
        const more = albumFormatOf(codecs, audioStream(d));
        if (!more) return;
        badge.textContent = more.text;
        if (more.hires) {
          badge.classList.add('hires');
          badge.title = 'High resolution';
        }
      })
      .catch(() => {});
  }
  return badge;
}

// ---------- Album ----------

const FIRST_WAIT = 3000; // ms the player may wait on MusicBrainz for when an album first came out
const CHECK_WAIT = 10000; // ...and, on a MusicBrainz of your own, for that checked by its tracks
const CHECK_TRIES = 3; // ...asked again this many times at most, on an artist's page, while it's being looked up

export async function albumView({ el, params }) {
  const s = app.server;
  const [album, children] = await Promise.all([s.metadata(params.id, mbOn('mbOriginalYears') ? { includeGuids: 1 } : undefined), s.children(params.id)]);
  if (!album) throw Object.assign(new Error('Not found'), { status: 404 });
  const tracks = children.filter((m) => m.type === 'track').map(normTrack);

  const head = backHeader(album.title, { collapse: true, actions: iconButton('more', 'More options', () => albumMenu(album)) });
  const title = h('h1.hero-title', null, album.title);
  const genre = (album.Genre || [])[0]?.tag;
  const meta = [year(album), genre].filter(Boolean).join(', ');
  const badge = codecBadge(tracks);
  const popular = popularIds(tracks);
  // When it first came out, where MusicBrainz says that was before the year
  // Plex has (a remaster's or a reissue's): with Original release years,
  // and the player's MusicBrainz features (mb.js).
  const first = h('div.hero-meta.hero-first', { hidden: true });

  el.append(
    head,
    h(
      'section.hero.hero-album',
      null,
      art(album.thumb, { size: 480, cls: 'hero-art', fallback: 'disc' }),
      h(
        'div.hero-info',
        null,
        title,
        album.parentRatingKey ? h('a.hero-link', { href: `#/artist/${album.parentRatingKey}` }, album.parentTitle) : h('div.hero-link', null, album.parentTitle),
        meta || badge ? h('div.hero-meta', null, meta, badge) : null,
        first,
        actionButtons([
          { icon: 'play', label: 'Play', primary: true, onClick: () => playAlbum(album, { tracks }) },
          { icon: 'shuffle', label: 'Shuffle', onClick: () => playAlbum(album, { tracks, shuffle: true }) },
        ]),
      ),
    ),
  );
  collapseWhenHidden(head, title);

  const list = h('div.tracks.album-tracks');
  const discs = new Set(tracks.map((t) => t.disc ?? 1));
  let lastDisc = null;
  tracks.forEach((t, i) => {
    if (discs.size > 1 && t.disc !== lastDisc) {
      lastDisc = t.disc;
      list.append(h('div.disc-head', null, `Disc ${t.disc ?? 1}`));
    }
    list.append(
      trackRow(t, {
        number: t.index ?? i + 1,
        subtitle: t.artist && t.artist !== t.albumArtist ? t.artist : '',
        onPlay: () => playAlbum(album, { tracks, start: i }),
        popular: popular.has(t.id),
      }),
    );
  });
  el.append(list);

  const total = tracks.reduce((n, t) => n + (t.duration || 0), 0);
  el.append(
    h(
      'div.detail-foot',
      null,
      h('div', null, `${fmt.count(tracks.length, 'track', 'tracks')}, ${fmt.long(total)}`),
      album.studio ? h('div', null, album.studio) : null,
    ),
  );
  if (album.summary) el.append(h('section.block.about', null, sectionHeader('About this album'), h('div.pad', null, clampText(album.summary, 4))));

  // (The very album or none, as Years and genres to fix has it: by Plex's
  // MusicBrainz id for it, or its exact title, and not where its tracks say
  // it's another recording than the title does, a remix single's, say.)
  if (mbOn('mbOriginalYears') && album.parentTitle && !placeholderArtist(album.parentTitle)) {
    // (On a MusicBrainz of the player's own, by its very tracks too, asked
    // with them only where the first answer would show a year, and shown
    // only once they're checked: see mb.js albumsOnMB, `check`.)
    const check = mbOwnServer();
    const own = Number(year(album)) || null;
    const item = { artist: album.parentTitle, title: album.title, year: own, albumId: mbidOf(album), tracks: tracks.length };
    const ask = (more, wait) => albumsOnMB([{ ...item, ...more }], { wait, strict: true, check }).then(([g]) => (g && typeof g === 'object' ? g : null));
    const earlier = (g) => (firstYear(g) && (!own || firstYear(g) < own) ? firstYear(g) : null);
    ask({}, FIRST_WAIT)
      .then(async (g) => {
        if (!earlier(g)) return;
        if (check) {
          g = await ask({ trackList: tracks.map((t) => ({ title: t.title, ms: t.duration })) }, CHECK_WAIT);
          if (!g?.checked) return;
        }
        const was = earlier(g);
        if (!was) return;
        if (g.id !== mbidOf(album) && !kindsAgree(plexKind(album), g)) return;
        if (await notThatRecording(album, g, { tracks })) return;
        first.textContent = `First released in ${was}`;
        first.hidden = false;
      })
      .catch(() => {});
  }

  // More by the artist: their albums proper (Plex's /children of the
  // artist), or, where those are none but this, their other releases.
  if (album.parentRatingKey) {
    const others = (list) => list.filter((m) => m?.type === 'album' && String(m.ratingKey) !== String(album.ratingKey) && (!isId(m.parentRatingKey) || String(m.parentRatingKey) === String(album.parentRatingKey)));
    s.children(album.parentRatingKey)
      .then(async (proper) => {
        let more = others(proper);
        if (!more.length) more = others(await s.artistAlbums(album.librarySectionID ?? app.source.sectionKey, album.parentRatingKey));
        if (!more.length) return;
        const row = shelf(more.map((m) => albumCard(m, { subtitle: year(m) || '' })));
        el.append(h('section.block', null, sectionHeader(`More by ${album.parentTitle}`, `/artist/${album.parentRatingKey}`, null, row), row));
      })
      .catch(() => {});
  }
}

// ---------- Artist ----------

// An artist's releases, by kind, in this order (releases.js RELEASE_KINDS:
// Albums, Singles & EPs, Live albums, Compilations...), all of them as Plex
// has them, as Plexamp shows them: the library's albums by them (plex.js
// artistAlbums), their albums proper among them (Plex's /children of the
// artist, its "true albums": nothing else is), and the rest by Plex's rows
// for their page (hubs.js) or their own release types (Format, the main
// one: album, EP, single; Subformat, what else: live, a compilation...).
// MusicBrainz never changes which kind one is. Albums are a grid, the rest
// shelves. Then what they appear on: others' albums with their tracks on
// (compilations, soundtracks, someone else's with them featured); and what
// of yours they're in: your playlists and collections with their music.

const TYPES_WAIT = 700; // ms the albums wait for their kinds, before they're shown as they are
// Albums whose release types one page asks for, at most (40 to a request):
// the rest of a discography that big (Various Artists' can be thousands)
// goes by Plex's rows for the page, as far as those go.
const TYPES_ASKED = 1000;
const keptFor = (id) => `${app.source?.serverId || app.source?.uri || ''}|${id}`;
const idOf = (m) => String(m?.ratingKey ?? '');
const isId = (v) => /^\d+$/.test(String(v ?? ''));

// An album's kind, as Plex says (`st`: `proper`, their albums proper, by
// id, or null where Plex couldn't be asked; `separated`, whether Plex keeps
// those apart from the rest here: the library has albums of theirs that
// aren't (an older server's /children has them all); `rows`, what its rows
// say (hubs.js releasesFromHubs); `types`, albums' release types from their
// details, by id; `settled`, once all of that is in; `various`, whether
// they're Various Artists): the row it's in, where that says more than
// albums, else Albums for one of their albums proper where Plex keeps those
// apart, else its own types, else Albums for one of their albums proper.
// Null while that's still being asked; then, for one Plex says nothing
// more of, Compilations for Various Artists (an album of theirs is one),
// else Albums, or Other for one that Plex keeps apart from their albums
// proper.
export function releaseKind(m, st) {
  const id = idOf(m);
  const row = st.rows?.kinds?.get(id) || null;
  if (row && row !== 'albums') return row;
  const proper = !!st.proper?.has(id);
  if (proper && st.separated) return 'albums';
  const said = plexKind(m) || plexKind(st.types?.get(id));
  if (said) return said;
  if (proper) return 'albums';
  if (!st.settled) return null;
  if (st.various && !row) return 'compilations';
  return row || !st.separated ? 'albums' : 'other';
}

// Their albums, each once: the library's, those proper (as /children has
// them, where the library's listing hasn't), and those Plex's rows have;
// those of others' (that the listing may have, for who's on them) left out.
function ownAlbums(me, ...lists) {
  const out = new Map();
  for (const m of lists.flat()) {
    if (!m || m.type !== 'album' || !isId(m.ratingKey) || out.has(idOf(m))) continue;
    if (isId(m.parentRatingKey) && String(m.parentRatingKey) !== me) continue;
    out.set(idOf(m), m);
  }
  return [...out.values()];
}

// The library's artist of that name (as the app compares names), or null:
// looked for as search does (the name itself first), and kept a while for
// every artist page that names them, in a list of their own too.
const NAMED_KEPT = 2000;
const NAMED_MS = 30 * 60000;
const named = new Map(); // `${server}|${section}|${name}` -> { at, job }
function artistNamed(s, sec, name) {
  const want = norm(name);
  if (!want) return Promise.resolve(null);
  const key = `${keptFor(sec)}|${want}`;
  const hit = named.get(key);
  if (hit && Date.now() - hit.at < NAMED_MS) return hit.job;
  const job = s
    .search(name, sec, { limit: 10 })
    .then((res) => (res.artist || []).find((a) => norm(a.title) === want) || null)
    .catch(() => {
      named.delete(key);
      return null;
    });
  named.delete(key);
  named.set(key, { at: Date.now(), job });
  while (named.size > NAMED_KEPT) named.delete(named.keys().next().value);
  return job;
}

// The artists Plex says are like this one (its metadata's similar artists)
// that this library has, in Plex's order: looked for four at a time, until
// there are `limit`.
async function similarInLibrary(s, sec, artist, limit) {
  const names = [...new Set((artist.Similar || []).map((t) => t?.tag).filter((t) => typeof t === 'string' && t.trim()))].slice(0, 40);
  const seen = new Set([String(artist.ratingKey)]);
  const out = [];
  for (let i = 0; i < names.length && out.length < limit; i += 4) {
    const found = await Promise.all(names.slice(i, i + 4).map((name) => artistNamed(s, sec, name)));
    for (const a of found) if (a && !seen.has(String(a.ratingKey)) && seen.add(String(a.ratingKey))) out.push(a);
  }
  return out.slice(0, limit);
}

// Those that sound like it (Plex's sonic analysis): its nearest artists.
async function sonicallySimilar(s, artist, { limit, maxDistance }) {
  const items = await s.nearest(artist.ratingKey, { limit, maxDistance }).catch(() => []);
  return items.filter((m) => m.type === 'artist' && String(m.ratingKey) !== String(artist.ratingKey));
}

// What an artist appears on, where Plex's rows for their page don't say:
// the albums of others' with a track credited to them (hubs.js
// creditedTo), as Plex's search finds them (by who a track's by, as well as
// its title), and its list of tracks by title (which takes in who they're
// by, on some servers). Kept a few minutes, for going back to the page.
const APPEARS_SEARCH = 100; // tracks looked through, of each
const APPEARS_KEPT_MS = 5 * 60000;
const ROWS_KEPT_MS = 5 * 60000; // what Plex's rows for an artist's page say
function appearsBySearch(s, sec, artist) {
  const me = String(artist.ratingKey);
  const want = norm(artist.title);
  if (!want) return Promise.resolve([]);
  return s.memo(
    `appears:${sec}:${me}`,
    async () => {
      const [found, listed] = await Promise.all([
        s.search(artist.title, sec, { limit: APPEARS_SEARCH }).catch(() => null),
        s.list(sec, 10, { filters: { title: artist.title }, size: APPEARS_SEARCH }).catch(() => null),
      ]);
      // (The library's artists the search found: a credit that's one of
      // theirs is never split. None where the search failed: nothing is.)
      const known = found ? new Set((found.artist || []).map((a) => norm(a.title)).filter(Boolean)) : null;
      const out = new Map();
      for (const t of [...(found?.track || []), ...(listed?.items || [])]) {
        const album = albumOfTrack(t);
        if (!album || album.parentRatingKey === me || out.has(album.ratingKey)) continue;
        // (Plex's search may look further than this library.)
        if (t.librarySectionID != null && String(t.librarySectionID) !== String(sec)) continue;
        if (creditedTo(t, want, known)) out.set(album.ratingKey, album);
      }
      return [...out.values()];
    },
    APPEARS_KEPT_MS,
  );
}

// A tag's key, for a library list filtered by it ("style=123").
const tagKey = (t) => (t?.id != null ? String(t.id) : t?.filter ? String(t.filter).split('=').pop() : '');

const SHELF_ARTISTS = 20;
const ALL_ARTISTS = 60;
const MISSING_SHOWN = 50; // of each kind, on an artist's page

export async function artistView({ el, params, onDispose }) {
  const s = app.server;
  const sec = app.source.sectionKey;
  const artist = await s.metadata(params.id, mbFeatures() ? { includeGuids: 1 } : undefined);
  if (!artist) throw Object.assign(new Error('Not found'), { status: 404 });

  // Albums of another artist of their name's, which Plex has here with
  // theirs (Artists of the same name, below): id -> that artist.
  let apart = new Map();
  const apartIds = () => new Set(apart.keys());
  const head = backHeader(artist.title, { collapse: true, actions: iconButton('more', 'More options', () => artistMenu(artist, { without: apartIds() })) });
  const title = h('h1.hero-title', null, artist.title);
  // On a desktop the photo is a banner as wide as the page, so it's asked
  // for at that width (up to 1920 pixels) rather than stretched.
  const wide = el.clientWidth >= 900;
  el.append(
    head,
    h(
      'section.hero.hero-artist',
      null,
      h('div.artist-photo', null, art(artist.thumb || artist.art, { size: wide ? el.clientWidth : 640, most: wide ? 1920 : 960, fallback: 'mic' })),
      h(
        'div.hero-info',
        null,
        title,
        actionButtons([
          { icon: 'play', label: 'Play', primary: true, onClick: () => playArtist(artist, { without: apartIds() }) },
          { icon: 'shuffle', label: 'Shuffle', onClick: () => playArtist(artist, { shuffle: true, without: apartIds() }) },
          { icon: 'radio', label: 'Radio', onClick: () => artistRadio(artist) },
        ]),
      ),
    ),
  );
  collapseWhenHidden(head, title);

  const popularBox = h('div.artist-popular');
  const albumsBox = h('div.artist-albums');
  const apartBox = h('div.artist-apart');
  const appearsBox = h('div.artist-appears');
  const inBox = h('div.artist-appears-in');
  const missingBox = h('div.artist-missing');
  const similarSlot = h('div');
  const sonicSlot = h('div');
  el.append(popularBox, albumsBox, apartBox, appearsBox, inBox, missingBox, similarSlot, sonicSlot);
  // Its styles, each opening the library's artists of that style.
  const styles = (artist.Style || []).filter((t) => t?.tag && tagKey(t));
  if (styles.length) {
    el.append(
      h(
        'section.block.artist-styles',
        null,
        sectionHeader('Styles'),
        h(
          'div.chips.artist-style-chips',
          { role: 'list' },
          styles.map((t) => h('span.chip-item', { role: 'listitem' }, h('a.chip', { href: `#${browseHref('artists', { style: tagKey(t), title: t.tag })}` }, t.tag))),
        ),
      ),
    );
  }
  if (artist.summary) el.append(h('section.block.about', null, sectionHeader('About'), h('div.pad', null, clampText(artist.summary, 4))));

  // (Not another artist's of their name: see apart.)
  let popular = [];
  const paintPopular = () => {
    const tracks = popular.filter((t) => !apart.has(String(t.albumId)));
    if (!tracks.length) return popularBox.replaceChildren();
    const list = numberedList({ total: tracks.length });
    const context = { title: `${artist.title}: popular`, href: `/artist/${artist.ratingKey}` };
    tracks.forEach((t, i) => {
      const r = trackRow(t, { showArt: true, position: true, subtitle: t.album, onPlay: () => playList(tracks, i, context) });
      if (i >= 5) r.hidden = true;
      list.append(r);
    });
    const more =
      tracks.length > 5
        ? h(
            'button.link-btn.pad',
            {
              type: 'button',
              onclick: () => {
                const open = more.dataset.open === '1';
                list.querySelectorAll('.track').forEach((r, i) => (r.hidden = !open ? false : i >= 5));
                more.dataset.open = open ? '0' : '1';
                more.textContent = open ? 'Show more' : 'Show less';
              },
            },
            'Show more',
          )
        : null;
    popularBox.replaceChildren(h('section.block', null, sectionHeader('Popular tracks'), list, more));
  };
  const popularP = s.popularTracks(sec, artist.ratingKey, 20).then((items) => {
    popular = items.map(normTrack);
    paintPopular();
  });

  // What MusicBrainz says of them, with the player's MusicBrainz features
  // (mb.js), where it's wanted: their release groups, for when their albums
  // first came out (Original release years) and those the library hasn't
  // (Missing albums on artist pages). (Not for Various Artists: theirs is
  // no one's discography.)
  const various = placeholderArtist(artist.title);
  const wantMB = (mbOn('mbOriginalYears') || mbOn('mbMissingAlbums') || mbOn('mbNamesakes')) && !various;
  const mbP = wantMB ? artistOnMB(artist.title, { id: mbidOf(artist) }).catch(() => null) : Promise.resolve(null);
  // Plex's rows for the page (hubs.js): which kind each of their albums is,
  // and what they appear on.
  // (What they say, not the rows themselves, kept a few minutes: going
  // back to the page.)
  const hubsP = s
    .memo(`rows:${artist.ratingKey}`, () => s.artistHubs(artist.ratingKey).then((hubs) => releasesFromHubs(hubs, artist.ratingKey)), ROWS_KEPT_MS)
    .catch(() => null);

  // Their releases by kind (see releaseKind), each with its year (when it
  // first came out, with Original release years, where MusicBrainz says
  // that was earlier than the year Plex has), newest first. The library's
  // albums by them and their albums proper are asked for together, then
  // Plex's rows for the page and the release types of those that aren't
  // albums proper (40 to a request, kept while the app's open): for most
  // artists a request or two, waited for, as MusicBrainz is; or else the
  // albums proper are shown, and the rest as they come. `st` is what's in
  // so far (see releaseKind).
  const me = String(artist.ratingKey);
  const st = { proper: null, separated: false, rows: null, types: null, settled: false, listed: [], properList: [], various };
  let mb = null;
  const albumsNow = () => ownAlbums(me, st.listed, st.properList, [...(st.rows?.own?.values() || [])]);
  // (The year it first came out: of the very album or none, as Years and
  // genres to fix has it, by Plex's MusicBrainz id for it, or for an album
  // proper of the kind the page has it as, its exact title; and a short
  // one's only once its tracks don't say it's another recording, a remix
  // single's, say: see mb.js notThatRecording. Those are read once each,
  // and the page painted again.)
  const tracksSay = new Map(); // album id -> whether its tracks say it's another recording (null: being read)
  // (On a MusicBrainz of the player's own, as on the album's own page: what
  // MusicBrainz has of each album asked about first, then, where that would
  // show a year, checked by its very tracks, and shown only once it is.
  // Those to ask about are asked about together, a few times at most while
  // MusicBrainz is still looking. See mb.js albumsOnMB, `check`.)
  const check = mbOwnServer();
  const byTracks = new Map(); // album id -> its release group, checked by its tracks (null: being asked about, 0: none)
  let toCheck = [];
  let checkTimer = 0;
  let paintFrame = 0;
  let gone = false;
  onDispose(() => {
    gone = true;
    clearTimeout(checkTimer);
    cancelAnimationFrame(paintFrame);
  });
  // (Painted again once a frame at most, however many years come in it.)
  const paintSoon = () => {
    paintFrame ||= requestAnimationFrame(() => {
      paintFrame = 0;
      if (!gone) paintAlbums();
    });
  };
  const checkLater = (x, ms = 0) => {
    toCheck.push(x);
    checkTimer ||= setTimeout(checkYears, ms);
  };
  const earlier = (m, g) => g && typeof g === 'object' && firstYear(g) && (!(Number(year(m)) || null) || firstYear(g) < Number(year(m)));
  const itemOf = (m, more = {}) => ({ artist: artist.title, title: m.title, year: Number(year(m)) || null, artistId: mbidOf(artist), albumId: mbidOf(m), tracks: Number(m.leafCount) || 0, ...more });
  async function checkYears() {
    checkTimer = 0;
    const these = toCheck;
    toCheck = [];
    if (gone || !these.length) return;
    const again = (x) => (x.tries < CHECK_TRIES ? checkLater({ ...x, tries: x.tries + 1 }, CHECK_WAIT) : byTracks.set(idOf(x.m), 0));
    let first = [];
    try {
      first = await albumsOnMB(these.map(({ m }) => itemOf(m)), { strict: true, check: true, wait: FIRST_WAIT });
    } catch {
      /* none shown, then */
    }
    const would = [];
    these.forEach((x, n) => {
      if (first[n] === 'pending') again(x);
      else if (earlier(x.m, first[n])) would.push(x);
      else byTracks.set(idOf(x.m), 0);
    });
    if (gone || !would.length) return;
    const lists = await Promise.all(would.map(({ m }) => albumTracks(m).catch(() => null)));
    const asking = would.map((x, n) => ({ ...x, list: lists[n] })).filter((x) => x.list?.length);
    for (const x of would) if (!asking.some((y) => y.m === x.m)) byTracks.set(idOf(x.m), 0);
    let got = [];
    try {
      got = asking.length && !gone ? await albumsOnMB(asking.map(({ m, list }) => itemOf(m, { trackList: list })), { strict: true, check: true, wait: CHECK_WAIT }) : [];
    } catch {
      /* none shown, then */
    }
    let shownNow = false;
    for (const [n, x] of asking.entries()) {
      const g = got[n];
      if (g === 'pending') {
        again(x);
        continue;
      }
      const ok = g && typeof g === 'object' && g.checked && earlier(x.m, g) && !(await notThatRecording(x.m, g));
      byTracks.set(idOf(x.m), ok ? g : 0);
      if (ok) shownNow = true;
    }
    if (shownNow) paintSoon();
  }
  const placed = (albums) => {
    const groups = mb?.groups || [];
    const origin = mbOn('mbOriginalYears');
    return albums.map((m) => {
      const kind = releaseKind(m, st);
      const own = Number(year(m)) || null;
      if (origin && check) {
        const id = idOf(m);
        if (kind && !byTracks.has(id)) {
          byTracks.set(id, null);
          checkLater({ m, tries: 0 });
        }
        const g = byTracks.get(id);
        return { m, kind, year: g && (g.id === mbidOf(m) || kindsAgree(kind, g)) ? firstYear(g) : own };
      }
      const g = origin && groups.length ? exactAlbum(groups, m.title, { id: mbidOf(m), year: own, tracks: m.leafCount }) : null;
      let was = firstYear(g);
      if (!was || (own && was >= own) || (g.id !== mbidOf(m) && !kindsAgree(kind, g))) return { m, kind, year: own };
      if (shortRelease(m.leafCount, g)) {
        const id = idOf(m);
        if (!tracksSay.has(id)) {
          tracksSay.set(id, null);
          notThatRecording(m, g).then((no) => {
            tracksSay.set(id, no);
            if (!no) paintSoon();
          });
        }
        if (tracksSay.get(id) !== false) was = null;
      }
      return { m, kind, year: was || own };
    });
  };
  let painted = '';
  const paintAlbums = () => {
    const albums = albumsNow().filter((m) => !apart.has(idOf(m)));
    paintMissing(albums);
    paintApart();
    // (Those whose kind isn't known yet wait for it.)
    const list = placed(albums)
      .filter((x) => x.kind)
      .sort((a, b) => (b.year || 0) - (a.year || 0));
    const kinds = new Map();
    for (const x of list) {
      if (!kinds.has(x.kind)) kinds.set(x.kind, []);
      kinds.get(x.kind).push(x);
    }
    // (Grouped as they were: left as they are, so what has focus keeps it.)
    const shape = JSON.stringify([!kinds.size && st.settled, [...kinds].map(([k, xs]) => [k, xs.map((x) => [x.m.ratingKey, x.year])])]);
    if (shape === painted) return;
    painted = shape;
    const blocks = RELEASE_KINDS.filter(([k]) => kinds.has(k)).map(([k, name]) => {
      const cards = kinds.get(k).map((x) => albumCard(x.m, { subtitle: x.year ? String(x.year) : '' }));
      if (k === 'albums') return h('section.block', { dataset: { group: name } }, sectionHeader(name), grid(cards, { centered: true }));
      const strip = shelf(cards);
      return h('section.block', { dataset: { group: name } }, sectionHeader(name, null, null, strip), strip);
    });
    albumsBox.replaceChildren(...(blocks.length ? blocks : st.settled ? [emptyState('No albums for this artist.')] : []));
  };

  // Artists of the same name (mb.js apartFromNamesakes): the albums of
  // another artist of theirs that Plex has here, from what MusicBrainz says
  // of the others of their name, once their albums and their own release
  // groups are in, and only where one of their albums isn't one MusicBrainz
  // has for them. Without Plex's word for who they are (their MusicBrainz
  // id, and MusicBrainz found them by it: one it doesn't know has it look
  // them up by name), they're the one of the name MusicBrainz has most of
  // the page's albums for, if that's plain (two at least, and more than the
  // one it found by name).
  let apartAsked = false;
  const lookApart = async () => {
    if (apartAsked || various || !mbOn('mbNamesakes') || !mb?.artist || !st.settled) return;
    const byId = !!mbidOf(artist) && mb.artist.id === mbidOf(artist);
    const albums = albumsNow();
    const near = (gs, m) => (gs || []).some((g) => sameTitle(albumKey(g.title), albumKey(m.title)));
    if (albums.every((m) => near(mb.groups, m))) return;
    apartAsked = true;
    let got;
    try {
      got = await artistOnMB(artist.title, { id: mbidOf(artist), namesakes: true });
    } catch {
      return;
    }
    if (ctrl.signal.aborted) return;
    let others = (got?.namesakes || []).filter((n) => n?.id && n.id !== mb.artist.id && Array.isArray(n.groups));
    if (!others.length) return;
    const items = albums.map((m) => ({ id: idOf(m), title: m.title, year: Number(year(m)) || null }));
    let capped = !!(got?.capped ?? mb.capped);
    if (!byId) {
      const count = (gs) => albums.filter((m) => near(gs, m)).length;
      const best = others.reduce((a, n) => (count(n.groups) > count(a.groups) ? n : a));
      if (count(best.groups) >= 2 && count(best.groups) > count(mb.groups)) {
        others = [{ id: mb.artist.id, name: mb.artist.name, note: '', groups: mb.groups, capped }, ...others.filter((n) => n !== best)];
        mb = { ...mb, artist: { ...mb.artist, id: best.id, name: best.name }, groups: best.groups, capped: !!best.capped };
        capped = !!best.capped;
      }
    }
    apart = apartFromNamesakes(items, { name: artist.title, groups: mb.groups, capped, byId, namesakes: others });
    paintAlbums();
    paintPopular();
  };
  let apartPainted = '';
  const paintApart = () => {
    const of = new Map();
    for (const m of albumsNow()) {
      const n = apart.get(idOf(m));
      if (!n) continue;
      if (!of.has(n)) of.set(n, []);
      of.get(n).push(m);
    }
    // (As it was: left as it is, so what has focus keeps it.)
    const shape = JSON.stringify([...of].map(([n, list]) => [n.id, list.map(idOf)]));
    if (shape === apartPainted) return;
    apartPainted = shape;
    apartBox.replaceChildren(
      ...[...of].map(([n, list]) =>
        h(
          'section.block.artist-namesake',
          { dataset: { namesake: n.id } },
          sectionHeader(`Another artist called ${n.name || artist.title}`),
          h(
            'p.hint.pad',
            null,
            `By a different artist with this name on MusicBrainz${n.note ? ` (“${n.note}”)` : ''}, so left out of Play and Shuffle here. `,
            h('a', { href: `https://musicbrainz.org/artist/${n.id}`, target: '_blank', rel: 'noopener noreferrer' }, 'See them on MusicBrainz'),
          ),
          grid(
            list
              .slice()
              .sort((a, b) => (Number(year(b)) || 0) - (Number(year(a)) || 0))
              .map((m) => albumCard(m, { subtitle: year(m) ? String(year(m)) : '' })),
            { centered: true },
          ),
        ),
      ),
    );
  };

  // Not in your library (Missing albums on artist pages): their release
  // groups on MusicBrainz that none of the library's albums is, of the
  // kinds chosen (Kinds…), newest first, by kind, each linked to
  // MusicBrainz; to copy or download, all of them.
  // (What the library has is known once all of their albums are in: until
  // then, nothing's said to be missing.)
  let missingPainted = '';
  const paintMissing = (albums) => {
    const groups = mb?.groups || [];
    if (!mbOn('mbMissingAlbums') || !groups.length || !st.settled) {
      missingPainted = '';
      return missingBox.replaceChildren();
    }
    const have = new Set();
    const titles = new Set();
    for (const m of albums) {
      const g = matchGroup(groups, m.title, releaseKind(m, st), Number(year(m)) || null);
      if (g) have.add(g.id);
      titles.add(albumKey(m.title));
    }
    const chosen = missingKinds();
    const missing = groups
      .filter((g) => !have.has(g.id) && !titles.has(albumKey(g.title)) && chosen.includes(kindOf(g.primary, g.secondary)))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    // (As it was: left as it is, so what has focus keeps it.)
    const shape = JSON.stringify([chosen, missing.map((g) => g.id)]);
    if (shape === missingPainted) return;
    missingPainted = shape;
    // (Which kinds are shown is the server's owner's to choose, for everyone.)
    const kindsButton = canSetFeatures() ? h('button.link-btn.mb-kinds-btn', { type: 'button', onclick: () => chooseMissingKinds(() => paintMissing(albumsNow())) }, 'Kinds…') : null;
    const head = sectionHeader('Not in your library', null, kindsButton);
    if (!missing.length) {
      missingBox.replaceChildren(h('section.block.mb-missing', null, head, h('p.hint.pad', null, `You have everything MusicBrainz lists for ${artist.title}.`)));
      return;
    }
    const name = (g) => KIND_NAMES[kindOf(g.primary, g.secondary)];
    const line = (g) => [artist.title, g.title, name(g), firstYear(g)].filter(Boolean).join(' — ');
    const link = (g) => `https://musicbrainz.org/release-group/${g.id}`;
    const blocks = RELEASE_KINDS.map(([k, label]) => [label, missing.filter((g) => kindOf(g.primary, g.secondary) === k)])
      .filter(([, list]) => list.length)
      .map(([label, list]) =>
        h(
          'div.mb-missing-kind',
          { dataset: { kind: label } },
          h('h3.mb-missing-head.pad', null, `${label} (${fmt.number(list.length)})`),
          h(
            'div.rows',
            null,
            list.slice(0, MISSING_SHOWN).map((g) =>
              h(
                'a.row.mb-missing-row',
                { href: link(g), target: '_blank', rel: 'noopener noreferrer' },
                h('div.row-main', null, h('div.row-title', null, g.title), h('div.row-sub', null, firstYear(g) ? `First released in ${firstYear(g)}` : 'When it came out isn’t known')),
                icon('external', 20, 'chev'),
              ),
            ),
          ),
          list.length > MISSING_SHOWN ? h('p.hint.pad', null, `and ${fmt.number(list.length - MISSING_SHOWN)} more (in the copy and download)`) : null,
        ),
      );
    const fileName = `${artist.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'artist'}`;
    missingBox.replaceChildren(
      h(
        'section.block.mb-missing',
        null,
        head,
        h(
          'p.hint.pad',
          null,
          `${artist.title}’s releases on MusicBrainz that you don’t have.`,
        ),
        ...blocks,
        h(
          'div.pad.button-row.mb-missing-actions',
          null,
          h(
            'button.btn.btn-secondary.mb-missing-copy',
            { type: 'button', onclick: async () => toast((await copyText(`${missing.map(line).join('\n')}\n`)) ? 'Copied: artist — album — kind — year, one to a line' : 'Couldn’t copy here. Download it instead.') },
            icon('stack', 20),
            h('span', null, 'Copy the list'),
          ),
          h(
            'button.btn.btn-secondary.mb-missing-csv',
            {
              type: 'button',
              onclick: () => {
                const rows = missing.map((g) => [artist.title, g.title, name(g), firstYear(g) || '', g.id, link(g)]);
                download(toCsv(['Artist', 'Album', 'Kind', 'First released', 'MusicBrainz release group', 'Link'], rows), `missing-albums-${fileName}-${fileDate()}.csv`, 'text/csv;charset=utf-8');
                toast('Downloaded, to open in a spreadsheet');
              },
            },
            icon('arrowDown', 20),
            h('span', null, 'Download (CSV)'),
          ),
        ),
      ),
    );
  };

  // (Asked of the library the artist's in; let go of if the page is.)
  const ctrl = new AbortController();
  onDispose(() => ctrl.abort());
  const listedP = s.artistAlbums(artist.librarySectionID ?? sec, artist.ratingKey, { signal: ctrl.signal, guids: mbOn('mbOriginalYears') }).catch(() => null);
  const properP = s.children(artist.ratingKey).catch(() => null);
  // (Once they're first shown: what comes after them waits for no more.)
  let shown;
  const shownP = new Promise((r) => (shown = r));
  const albumsP = Promise.all([listedP, properP]).then(async ([listed, proper]) => {
    if (!listed && !proper) throw new Error('Plex didn’t say what albums they have.');
    st.listed = listed || [];
    st.properList = (proper || []).filter((m) => m?.type === 'album');
    st.proper = proper ? new Set(st.properList.map(idOf)) : null;
    st.separated = !!st.proper && ownAlbums(me, st.listed).some((m) => !st.proper.has(idOf(m)));
    // The release types of those that don't say (but albums proper, where
    // Plex keeps those apart).
    const ask = ownAlbums(me, st.listed, st.properList)
      .filter((m) => !(st.separated && st.proper.has(idOf(m))) && !plexKind(m))
      .slice(0, TYPES_ASKED);
    const typesP = (ask.length ? s.albumTypes(ask.map(idOf)) : Promise.resolve([])).then(
      (got) => (st.types = new Map(ask.map((m, i) => [idOf(m), got[i]]).filter(([, t]) => t))),
      () => null,
    );
    const rowsP = hubsP.then((rows) => (st.rows = rows));
    const mbIn = mbP.then((got) => (mb = got));
    const all = Promise.all([typesP, rowsP]).then(() => (st.settled = true));
    Promise.all([all, mbIn])
      .then(lookApart)
      .catch(() => {});
    const soon = await Promise.race([Promise.all([all, mbIn]).then(() => true), new Promise((r) => setTimeout(r, TYPES_WAIT))]);
    if (soon) return paintAlbums();
    // (Shown as it is, then again with each, as it comes.)
    paintAlbums();
    shown();
    await Promise.all([typesP.then(paintAlbums), rowsP.then(paintAlbums), mbIn.then(paintAlbums), all.then(paintAlbums)]);
  });
  // (Where Plex couldn't say what albums they have, that says so, with
  // the page again from Try again.)
  albumsP
    .finally(() => shown())
    .catch(() => {
      if (!gone) albumsBox.replaceChildren(errorState('Couldn’t load their albums.', () => refresh()));
    });

  // Appears on: others' albums they're on, newest first, as Plex's rows
  // for the page have them (and the library's albums by them, where those
  // take in what they're on), or else as its search finds them. (Not for
  // Various Artists, who are on everything of theirs.)
  const appearsP = various
    ? null
    : Promise.all([hubsP, listedP]).then(async ([rows, listed]) => {
        const seen = new Set();
        const theirs = [...(rows?.appears || []), ...(listed || []).filter((m) => m?.type === 'album' && isId(m.parentRatingKey) && String(m.parentRatingKey) !== me)].filter(
          (m) => !seen.has(idOf(m)) && seen.add(idOf(m)),
        );
        const albums = theirs.length ? theirs : await appearsBySearch(s, sec, artist);
        if (!albums.length) return;
        const cards = albums
          .slice()
          .sort((a, b) => (Number(year(b)) || 0) - (Number(year(a)) || 0))
          .map((m) => albumCard(m, { subtitle: [m.parentTitle, year(m)].filter(Boolean).join(' · ') }));
        const strip = shelf(cards);
        appearsBox.replaceChildren(h('section.block', { dataset: { group: 'Appears on' } }, sectionHeader('Appears on', null, null, strip), strip));
      });

  // Appears in: your playlists and collections with their music in them
  // (see appearsInShelf), looked for once their albums are shown (not
  // waiting for MusicBrainz) and the page has come near it. (Not for
  // Various Artists, who are in everything.)
  if (!various) {
    shownP
      .then(() => whenNear(inBox, ctrl.signal))
      .then(() => appearsInShelf(inBox, artist, ctrl.signal))
      .catch(() => {});
  }

  // Similar artists (Plex's, those in this library) and sonically similar
  // ones, each a shelf, with a page of more.
  const artistShelf = (slot, heading, href, artists) => {
    if (!artists.length) return;
    const strip = shelf(artists.map(artistCard));
    slot.replaceWith(h('section.block', { dataset: { similar: href.split('/').pop() } }, sectionHeader(heading, href, null, strip), strip));
  };
  const similarP = similarInLibrary(s, sec, artist, SHELF_ARTISTS).then((artists) => artistShelf(similarSlot, 'Similar artists', `/artist/${artist.ratingKey}/similar`, artists));
  const sonicP = sonicallySimilar(s, artist, { limit: SHELF_ARTISTS }).then((artists) => artistShelf(sonicSlot, 'Sonically similar artists', `/artist/${artist.ratingKey}/sonic`, artists));

  // (Appears in isn't waited for: it's looked for as the page is read.)
  await Promise.allSettled([popularP, albumsP, appearsP, similarP, sonicP]);
}

// Once `el` is near being seen (or at once, where the browser can't tell),
// unless `signal` says the page has gone.
function whenNear(el, signal) {
  return new Promise((resolve, reject) => {
    const gone = () => reject(Object.assign(new Error('aborted'), { aborted: true }));
    if (signal.aborted) return gone();
    if (!('IntersectionObserver' in window)) return resolve();
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        resolve();
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(el);
    signal.addEventListener('abort', () => {
      io.disconnect();
      gone();
    });
  });
}

// An artist's Appears in (membership.js artistAppearsIn), in `box`: a shelf
// of your playlists, then the collections, each by name, as they're found,
// each saying how many of theirs it has. While they're looked for, it says
// so; with none, it goes.
const LOOKING_IN = 'Looking through your playlists and collections…';
const byName = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
async function appearsInShelf(box, artist, signal) {
  const status = h('p.hint.pad.appears-in-status', { role: 'status' }, LOOKING_IN);
  const strip = shelf([]);
  const track = strip.firstElementChild;
  box.replaceChildren(h('section.block', { dataset: { group: 'Appears in' } }, sectionHeader('Appears in', null, null, strip), status, strip));
  const of = (n, one, many) => (n === 1 ? one : `${fmt.number(n)} ${many}`);
  const say = (kind, e) => {
    if (kind === 'playlist') return of(e.count, 'A track of theirs', 'of their tracks');
    if (e.via === 'artist') return 'Artist collection';
    return e.via === 'album' ? of(e.count, 'An album of theirs', 'of their albums') : of(e.count, 'A track of theirs', 'of their tracks');
  };
  const add = (kind, e) => {
    const c = (kind === 'playlist' ? playlistCard : collectionCard)(e.list, { subtitle: say(kind, e) });
    c.dataset.inKind = kind === 'playlist' ? '0' : '1';
    c.dataset.inTitle = e.list.title || '';
    // (Playlists first, then collections, each by name. A shelf at its
    // start stays there: the browser would keep the card it was on in view.)
    const after = [...track.children].find((x) => x.dataset.inKind > c.dataset.inKind || (x.dataset.inKind === c.dataset.inKind && byName.compare(x.dataset.inTitle, c.dataset.inTitle) > 0));
    const atStart = strip.scrollLeft <= 1;
    track.insertBefore(c, after || null);
    if (atStart) strip.scrollLeft = 0;
  };
  try {
    const res = await artistAppearsIn(artist, {
      signal,
      onFound: add,
      onProgress: (done, total) => {
        status.textContent = total ? `${LOOKING_IN} ${fmt.number(done)} of ${fmt.number(total)}` : LOOKING_IN;
      },
    });
    if (signal.aborted) return;
    if (!res.playlists.length && !res.collections.length) return box.replaceChildren();
    if (res.skipped.length) status.textContent = `Too long to look through, so not included: ${res.skipped.map((l) => l.title).join(', ')}.`;
    else status.remove();
  } catch (err) {
    if (signal.aborted || err?.aborted) return;
    if (track.children.length) status.textContent = describeError(err);
    else box.replaceChildren();
  }
}

// All of an artist's similar artists in the library (`kind`: 'similar',
// Plex's; 'sonic', those that sound like it, further than the shelf goes).
const SONIC_FURTHER = 0.4; // how unlike it they may sound on this page (the shelf has plex.js nearest's 0.25)
export async function similarArtistsView({ el, params, kind }) {
  const s = app.server;
  const sec = app.source.sectionKey;
  const artist = await s.metadata(params.id);
  if (!artist || artist.type !== 'artist') throw Object.assign(new Error('Not found'), { status: 404 });
  const sonic = kind === 'sonic';
  el.append(backHeader(sonic ? `Sounds like ${artist.title}` : `Similar to ${artist.title}`, { fallback: `/artist/${artist.ratingKey}` }));
  const artists = sonic ? await sonicallySimilar(s, artist, { limit: ALL_ARTISTS, maxDistance: SONIC_FURTHER }) : await similarInLibrary(s, sec, artist, ALL_ARTISTS);
  el.append(
    h('p.lede', null, sonic ? `Artists in your library who sound like ${artist.title}.` : `Artists in your library that Plex says are like ${artist.title}.`),
    artists.length
      ? grid(artists.map(artistCard), { centered: true })
      : emptyState(sonic ? 'None found. Your server needs sonic analysis for this.' : `None of the artists Plex says are like ${artist.title} are in your library.`),
  );
}

// ---------- editing (playlists and collections) ----------
// Lists are locked: rows play when tapped, and nothing can be moved or
// removed by accident. Unlocking (the lock button) shows a handle to drag
// each row and a button to remove it; every change is saved to Plex at
// once, removals can be undone, and the list locks again when you leave.

function lockButton(label, onToggle) {
  const btn = iconButton('lock', `Edit ${label}`, onToggle);
  btn.classList.add('lock-btn');
  return {
    el: btn,
    set(on) {
      btn.replaceChildren(icon(on ? 'unlock' : 'lock', 24));
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? `Lock ${label}` : `Edit ${label}`);
      btn.title = on ? `Done (lock the ${label})` : `Edit ${label} (unlock)`;
    },
  };
}

// The bar over an unlocked list: what you can do, Sort, and Done. While a
// sort is being saved it says how far it's got, with a Stop button: every
// so often, not at every move, as a screen reader reads out each.
const SORT_PROGRESS_MS = 1500; // between what a sort says of how far it's got
function editBar(text, { onDone, onSort }) {
  const textEl = h('span.edit-bar-text', { role: 'status' }, text);
  const sortBtn = onSort ? h('button.btn.btn-secondary.edit-sort', { type: 'button', onclick: onSort }, icon('sort', 18), h('span', null, 'Sort')) : null;
  const doneBtn = h('button.btn.btn-primary.edit-done', { type: 'button', onclick: onDone }, 'Done');
  const actions = h('div.edit-bar-actions', null, sortBtn, doneBtn);
  const el = h('div.edit-bar', { hidden: true }, icon('unlock', 20), textEl, actions);
  let saidAt = 0;
  let sayTimer = 0;
  let latest = '';
  const sayNow = () => {
    sayTimer = 0;
    saidAt = Date.now();
    textEl.textContent = latest;
  };
  const stopSaying = () => {
    clearTimeout(sayTimer);
    sayTimer = 0;
  };
  return {
    el,
    working(message, onStop) {
      stopSaying();
      saidAt = Date.now();
      el.classList.add('busy');
      textEl.textContent = message;
      actions.replaceChildren(h('button.btn.btn-secondary.edit-stop', { type: 'button', onclick: onStop }, 'Stop'));
    },
    say(message) {
      latest = message;
      if (!sayTimer) sayTimer = setTimeout(sayNow, Math.max(0, saidAt + SORT_PROGRESS_MS - Date.now()));
    },
    idle() {
      stopSaying();
      el.classList.remove('busy');
      textEl.textContent = text;
      actions.replaceChildren(...[sortBtn, doneBtn].filter(Boolean));
    },
  };
}

// This page again, as it is now (`path`: its own): at once where it's
// still the one on screen, else when it's opened again. (The router's
// refresh() alone is whichever page is on screen by then.)
function pageAgain(el, path) {
  if (el.isConnected) refresh();
  else dropCached((p) => p === path);
}

// "Sort by": the ways a list of tracks, albums or artists can be sorted.
function chooseSort(kind, title, onPick) {
  const icons = { artist: 'mic', title: kind === 'album' ? 'disc' : 'note', album: 'disc', year: 'calendar', reverse: 'arrowUp' };
  sheet({
    title: 'Sort by',
    subtitle: `“${title}” is saved to Plex in its new order.`,
    actions: sortChoices(kind).map(([by, label]) => ({ icon: icons[by] || 'sort', label, onSelect: () => onPick(by, label) })),
  });
}

// What a sort says while it's saved, and after.
const sortWords = (by, label) =>
  by === 'reverse' ? ['Reversing the order', 'Reversed'] : [`Sorting by ${label.toLowerCase()}`, `Sorted by ${label.toLowerCase()}`];

// While it's saved: how many of those that need moving have moved, and how
// many were in place already ("458" is moves, not tracks: the other 42 of
// a list of 500 stay where they are).
const movedWords = (doing, n, of, { total, checking }) =>
  checking ? `Making sure it’s all in order… ${fmt.number(n)} of ${fmt.number(of)} moved` : `${doing}… ${fmt.number(n)} of ${fmt.number(of)} moved${total > of ? ` (${fmt.number(total - of)} already in place)` : ''}`;

// And after: "Sorted by artist: 458 of 500 tracks moved".
const doneWords = (done, { moved, total }, one, many) => `${done}: ${fmt.number(moved)} of ${fmt.count(total, one, many)} moved`;

const SORT_LIMIT = 5000; // entries; longer lists aren't sorted here
const tooLongToSort = (what, unit) => Object.assign(new Error(`${what} of more than ${fmt.number(SORT_LIMIT)} ${unit} can’t be sorted here.`), { tooLong: true });

// Sorting a playlist or a collection, as "Sort by" chooses: the new order
// is worked out from every entry (`read`, each with its id: `idOf`), then
// saved with the fewest moves (`move`; see sorting.js), after `prepare`
// where there's something to do first. Undo puts it back the same way.
// While it's saved, the list (`listEl()`) waits, the lock stays as it is,
// and live updates don't reload the page under it; the bar says how far
// it's got. Then `settle({ moved, failed })` shows the list as Plex has it
// now (`onMoved`: once something has). Gives sortBy(by, label).
function listSorter({ el, bar, lock, listEl, what, units, idOf, read, move, prepare, onMoved, settle }) {
  let sorting = null;
  const busy = (on) => {
    listEl()?.classList.toggle('sorting', on);
    el.classList.toggle('is-sorting', on);
    if (lock) lock.el.disabled = on;
  };
  async function reorder(makeTarget, [doing, done]) {
    if (sorting) return;
    const ctrl = new AbortController();
    sorting = ctrl;
    busy(true);
    bar.working(`${doing}…`, () => ctrl.abort());
    let moved = false;
    let failed = null;
    try {
      await prepare?.();
      const result = await saveOrder({ read, idOf, target: makeTarget, move, signal: ctrl.signal, onProgress: (n, of, p) => bar.say(movedWords(doing, n, of, p)) });
      if (!result.moved) {
        toast('It’s in that order already.');
        return;
      }
      moved = true;
      onMoved();
      const before = result.before;
      const undo = { action: 'Undo', onAction: () => reorder((now) => restoreOrder(now.map(idOf), before), ['Putting it back', 'Put back']), timeout: 8000 };
      toast(result.stopped ? 'Stopped, part way through.' : doneWords(done, result, ...units), undo);
    } catch (err) {
      failed = err;
      toast(err?.tooLong ? err.message : failMessage(err, what));
    } finally {
      sorting = null;
      busy(false);
      bar.idle();
      settle({ moved, failed });
    }
  }
  return (by, label) => reorder((entries) => sortedOrder(entries, by).map(idOf), sortWords(by, label));
}

// The remove button and drag handle on a row in an unlocked list.
function addEditControls(r, label, onRemove) {
  if (r.querySelector(':scope > .row-remove')) return;
  r.prepend(
    h('button.icon-btn.row-remove', { type: 'button', 'aria-label': `Remove ${label}`, title: 'Remove', onclick: () => onRemove(r) }, icon('remove', 22)),
  );
  r.append(h('span.drag-handle', { title: 'Drag to reorder', 'aria-hidden': 'true' }, icon('grip', 22)));
}

function removeEditControls(r) {
  r.querySelector(':scope > .row-remove')?.remove();
  r.querySelector(':scope > .drag-handle')?.remove();
}

const failMessage = (err, what) => (err?.status === 401 || err?.status === 403 ? `You can’t change this ${what}.` : describeError(err));

// ---------- a playlist's or collection's picture ----------

// Pictures are made smaller in the browser before they go to Plex: this many
// pixels across at most, as a JPEG of this quality.
const PICTURE_SIZE = 1200;
const PICTURE_QUALITY = 0.88;

async function shrinkPicture(file) {
  let source;
  let fileUrl = null; // (for an <img>: let go of once it's drawn, or couldn't be)
  const canvas = document.createElement('canvas');
  try {
    try {
      source = await createImageBitmap(file);
    } catch {
      // (Safari before 17 can't make one from some files: an <img> can.)
      fileUrl = URL.createObjectURL(file);
      source = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(Object.assign(new Error('Not a picture'), { badImage: true }));
        img.src = fileUrl;
      });
    }
    const w = source.width || source.naturalWidth;
    const ht = source.height || source.naturalHeight;
    if (!w || !ht) throw Object.assign(new Error('Not a picture'), { badImage: true });
    const scale = Math.min(1, PICTURE_SIZE / Math.max(w, ht));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(ht * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#16171b'; // under any see-through parts
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  } finally {
    source?.close?.();
    if (fileUrl) URL.revokeObjectURL(fileUrl);
  }
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', PICTURE_QUALITY));
  if (!blob) throw Object.assign(new Error('Not a picture'), { badImage: true });
  return blob.arrayBuffer();
}

// The artwork at the top of a playlist or collection. While it's unlocked
// a pencil sits over it (on a computer, when the pointer is over it), which
// opens the choice of picture: upload one, go back to one it had, or to the
// one Plex makes. `load` fetches the item again once its picture changes.
// (`phone`: another picture of it on the phone, as art() has it.)
function pictureBox(path, { what, id, title, load, onChanged, phone = null }) {
  let current = art(path, { size: 480, cls: 'hero-art', fallback: 'list', phone });
  // (Its click, from the sheet, mustn't reach the box: that would open the
  // sheet again.)
  const input = h('input.picture-input', { type: 'file', accept: 'image/*', tabindex: '-1', 'aria-hidden': 'true', onclick: (e) => e.stopPropagation() });
  const pencil = h('button.hero-art-edit', { type: 'button', 'aria-label': `Change the ${what}’s picture`, title: 'Change the picture', onclick: (e) => (e.stopPropagation(), choose()) }, icon('edit', 28));
  const box = h('div.hero-art-box', { onclick: () => box.classList.contains('editable') && choose() }, current, pencil, input);
  let busy = false;

  const setBusy = (on) => {
    busy = on;
    box.classList.toggle('busy', on);
    pencil.replaceChildren(on ? h('span.picture-spinner', { 'aria-hidden': 'true' }) : icon('edit', 28));
    pencil.setAttribute('aria-label', on ? 'Changing the picture…' : `Change the ${what}’s picture`);
  };

  async function showNewPicture() {
    const fresh = await load().catch(() => null);
    const next = fresh ? fresh.thumb || fresh.composite : null;
    if (fresh) onChanged?.(fresh);
    const el = art(next, { size: 480, cls: 'hero-art', fallback: 'list', phone });
    current.replaceWith(el);
    current = el;
  }

  async function change(job, done) {
    if (busy) return;
    setBusy(true);
    try {
      await job();
      await showNewPicture();
      toast(done);
    } catch (err) {
      toast(err?.badImage ? 'That picture couldn’t be read. Try a JPEG or PNG.' : failMessage(err, what));
    } finally {
      setBusy(false);
    }
  }

  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) return toast('That isn’t a picture.');
    change(async () => app.server.uploadPoster(id, await shrinkPicture(file)), 'Picture changed');
  });

  // (Not over another page, if you've gone to one while it's asked.)
  async function choose() {
    if (busy) return;
    const posters = await app.server.posters(id).catch(() => []);
    if (!box.isConnected) return;
    const earlier = posters.filter((p) => !p.selected).slice(0, 12);
    const custom = posters.some((p) => p.selected && /^upload:\/\//.test(p.id));
    const grid = earlier.length
      ? h(
          'div.picture-choices',
          null,
          h('div.picture-choices-label', null, 'Pictures it’s had'),
          h(
            'div.picture-grid',
            null,
            earlier.map((p, i) =>
              h(
                'button.picture-choice',
                {
                  type: 'button',
                  'aria-label': `Use picture ${i + 1}`,
                  onclick: async () => {
                    await popOverlay();
                    change(() => app.server.selectPoster(id, p.id), 'Picture changed');
                  },
                },
                art(p.thumb, { size: 120, fallback: 'list' }),
              ),
            ),
          ),
        )
      : null;
    sheet({
      title: 'Picture',
      subtitle: `For “${title()}”`,
      content: grid,
      actions: [
        // (The file picker opens straight from the tap: browsers want that.)
        { icon: 'image', label: 'Upload a picture…', description: 'From this device. It’s made smaller for Plex.', now: true, onSelect: () => input.click() },
        custom && {
          icon: 'refresh',
          label: what === 'playlist' ? 'Use its tracks’ covers' : 'Remove this picture',
          description: what === 'playlist' ? 'Back to the covers Plex puts together' : 'Back to the picture Plex gives it',
          onSelect: () => change(() => app.server.removePoster(id), what === 'playlist' ? 'Back to its tracks’ covers' : 'Picture removed'),
        },
      ],
    });
  }

  return {
    el: box,
    open: choose,
    setEditing(on) {
      box.classList.toggle('editable', on);
    },
  };
}

// ---------- Playlist ----------

export async function playlistView({ el, params, onDispose, onHide }) {
  // Downloaded to the phone (the Android app), and the server can't be
  // reached, or is slow to answer: as it was downloaded (the server's, once
  // it's answered: see askOrPhone and offlinePlaylistView).
  const offline = (later = null) => offlinePlaylistView({ el, id: params.id, onDispose, later });
  if (offlineNow() && isDownloaded(params.id)) return offline();
  const s = app.server;
  const hash = location.hash;
  // (The shares are waited for a few seconds at most, so a slow service
  // doesn't hold the playlist back. Till they're in, it can't be unlocked
  // (one shared with you to view only mustn't change); once they are, it
  // can, or, where it turns out to be shared, the page is shown again (or,
  // put aside, the next time it's opened), as that changes what can be
  // done with it. Where they can't be had, it's taken as not shared, as
  // before.)
  let found;
  try {
    found = await askOrPhone(Promise.all([s.playlist(params.id), sharingOn() ? sharesSoon() : []]), () => isDownloaded(params.id));
  } catch (err) {
    if (isDownloaded(params.id) && unreachable(err)) return offline(err.later);
    throw err;
  }
  const [pl, shares] = found;
  if (!pl) throw Object.assign(new Error('Not found'), { status: 404 });
  let sharesKnown = shares !== null;
  // Shared with friends (yours), or shared with you (see sharing.js).
  const share = shareOf(pl.ratingKey);
  // Smart playlists follow their rules in Plex; they can't be edited here.
  // Nor can one shared with you to view only (changes would be undone).
  const editable = !pl.smart && (pl.playlistType || 'audio') === 'audio' && share?.role !== 'view';
  const canEdit = () => editable && sharesKnown;
  let editing = false;
  let total = pl.leafCount || 0;
  let pager = null;

  const lock = editable ? lockButton('playlist', () => canEdit() && setEditing(!editing)) : null;
  lock?.set(false);
  if (lock && !sharesKnown) {
    lock.el.disabled = true;
    lock.el.title = 'Checking whether it’s shared…';
  }
  if (!sharesKnown) {
    freshShares()
      .catch(() => null)
      .then(() => {
        if (shareOf(pl.ratingKey)) {
          // (Any other kept page of it too: built again when it's opened.)
          dropCached((p) => p === `/playlist/${pl.ratingKey}`);
          if (location.hash === hash) refresh();
          return;
        }
        sharesKnown = true;
        if (lock) {
          lock.el.disabled = false;
          lock.set(editing);
        }
      });
  }
  // Until the lock has been used, a reminder of what it's for.
  const hint = lock ? pointOut(lock.el, 'Locked. Tap the lock to edit.', { key: 'lock' }) : () => {};
  const picture = pictureBox(playlistArt(pl), {
    what: 'playlist',
    id: pl.ratingKey,
    title: () => pl.title,
    load: () => s.playlist(pl.ratingKey),
    onChanged: (fresh) => {
      pl.thumb = fresh.thumb;
      pl.composite = fresh.composite;
      dropCached((p) => p === '/' || p === '/playlists' || p === '/library/playlists');
    },
    // (Downloaded: its first album's cover, from the phone, where its own
    // picture can't be had.)
    phone: () => downloadedCover(pl.ratingKey),
  });
  // (Shared, or not shared any more: this page again.)
  const sharingChanged = () => pageAgain(el, `/playlist/${pl.ratingKey}`);
  // A smart playlist can't be unlocked (its rules decide what's in it), but
  // its picture can still change, from its menu.
  // (Not till what's shared is known: it decides which they are.)
  const shareActions = () => {
    if (!sharingOn() || !sharesKnown) return [];
    if (share && share.role !== 'owner') {
      return [{ icon: 'together', label: 'Stop sharing it with me…', description: `Keep it as a playlist of your own, without ${share.owner.title}’s changes`, onSelect: () => leaveDialog(share, { onChange: sharingChanged }) }];
    }
    if (pl.smart || (pl.playlistType || 'audio') !== 'audio') return [];
    return [
      share
        ? { icon: 'together', label: 'Sharing…', description: shareLine(share), onSelect: () => openShareDialog(pl, { onChange: sharingChanged }) }
        : { icon: 'together', label: 'Share with friends…', description: 'Friends get a copy that stays in sync with yours', onSelect: () => openShareDialog(pl, { onChange: sharingChanged }) },
    ];
  };
  const menu = iconButton('more', 'More options', () =>
    playlistMenu(pl, {
      edit: editing ? { onRename: rename, onDelete: remove } : null,
      picture: editing || pl.smart ? () => picture.open() : null,
      extra: shareActions(),
    }),
  );
  const head = backHeader(pl.title, { collapse: true, fallback: '/playlists', actions: [lock?.el, menu] });
  const title = h('h1.hero-title', null, pl.title);
  const countEl = h('span', null, fmt.count(total, 'track', 'tracks'));
  const lengthEl = h('span', null, pl.duration ? `, ${fmt.long(pl.duration)}` : '');
  el.append(
    head,
    h(
      'section.hero.hero-album',
      null,
      picture.el,
      h(
        'div.hero-info',
        null,
        title,
        h('div.hero-meta', null, countEl, lengthEl),
        pl.smart ? h('div.hero-meta', null, 'Smart playlist') : null,
        share
          ? share.role === 'owner'
            ? h('button.hero-meta.share-line.link-btn', { type: 'button', onclick: () => openShareDialog(pl, { onChange: sharingChanged }) }, icon('together', 18), h('span', null, shareLine(share)))
            : h('div.hero-meta.share-line', null, icon('together', 18), h('span', null, shareLine(share)))
          : null,
        downloadLine(pl, onDispose),
        actionButtons([
          { icon: 'play', label: 'Play', primary: true, onClick: () => playPlaylist(pl) },
          { icon: 'shuffle', label: 'Shuffle', onClick: () => playPlaylist(pl, { shuffle: true }) },
          { icon: 'radio', label: 'Radio', onClick: () => playlistRadio(pl) },
        ]),
      ),
    ),
  );
  picture.el.append(sharedMark(pl.ratingKey));
  collapseWhenHidden(head, title);
  if (pl.summary) el.append(h('div.pad.hero-summary', null, clampText(pl.summary, 3)));

  const list = numberedList({ total, album: true });
  const bar = editBar('Drag to reorder, or remove tracks: changes save to Plex as you go.', {
    onDone: () => setEditing(false),
    onSort: () => chooseSort('track', pl.title, (by, label) => sortBy(by, label)),
  });
  el.append(bar.el, list);

  const rows = () => [...list.children].filter((r) => r.matches('.track'));
  const setCount = (n) => {
    total = Math.max(0, n);
    pl.leafCount = total;
    countEl.textContent = fmt.count(total, 'track', 'tracks');
    list.style.setProperty('--pos-digits', String(Math.max(2, String(total).length)));
  };
  const changed = () => {
    dropCached((p) => p === '/' || p === '/playlists' || p === '/library/playlists');
    // Shared: everyone's copy gets it.
    sharedPlaylistChanged(pl.ratingKey);
  };
  // Opened: brought up to date with everyone else's changes (the page loads
  // again if there were any).
  if (share) syncShare(share).catch(() => {});

  // (Only an entry Plex gave its id for, in the playlist, can be moved or
  // removed: the id says which. Moved after one, it's the nearest above
  // that has one.)
  const hasPid = (r) => /^\d+$/.test(r?.dataset.pid || '');
  const pidBefore = (r) => {
    for (let x = r.previousElementSibling; x; x = x.previousElementSibling) if (hasPid(x)) return x.dataset.pid;
    return null;
  };

  function controls(r) {
    if (editing && hasPid(r)) addEditControls(r, `“${r.dataset.title}” from the playlist`, removeRow);
    else removeEditControls(r);
  }

  function editActions(r) {
    if (!editing) {
      // Locked: the way in, for anyone looking here to remove a track.
      return canEdit() ? [{ icon: 'unlock', label: 'Edit playlist', description: 'Unlock it to reorder or remove tracks', onSelect: () => setEditing(true) }] : [];
    }
    if (!hasPid(r)) return [];
    return [
      r !== rows()[0] && { icon: 'moveTop', label: 'Move to top', onSelect: () => moveTo(r, 'top') },
      r !== rows().at(-1) && { icon: 'arrowDown', label: 'Move to bottom', onSelect: () => moveTo(r, 'bottom') },
      { icon: 'remove', label: 'Remove from playlist', danger: true, onSelect: () => removeRow(r) },
    ];
  }

  function rowFor(m) {
    const t = normTrack(m);
    const r = trackRow(t, {
      showArt: true,
      position: true,
      album: true,
      onPlay: () => playPlaylist(pl, { start: Math.max(0, rows().indexOf(r)) }),
      onMenu: ({ select }) => trackMenu(t, { extra: editActions(r), select: editing ? null : select }),
    });
    r.dataset.pid = m.playlistItemID ?? '';
    r.dataset.title = t.title;
    controls(r);
    return r;
  }

  function setEditing(on) {
    // (Unlocked, its tracks are moved or removed, not chosen.)
    if (on) clearSelection();
    editing = on;
    el.classList.toggle('is-editing', on);
    list.classList.toggle('editing', on);
    bar.el.hidden = !on;
    lock?.set(on);
    picture.setEditing(on);
    rows().forEach(controls);
    if (on) {
      learned('lock');
      hint();
    }
  }
  onHide(() => {
    hint();
    if (editing) setEditing(false);
  });

  async function removeRow(r) {
    const next = r.nextElementSibling;
    const prevPid = pidBefore(r);
    r.remove();
    setCount(total - 1);
    try {
      await s.removeFromPlaylist(pl.ratingKey, r.dataset.pid);
    } catch (err) {
      list.insertBefore(r, next && next.parentElement === list ? next : null);
      setCount(total + 1);
      toast(failMessage(err, 'playlist'));
      return;
    }
    pager?.shift(-1);
    changed();
    toast(`Removed “${r.dataset.title}”`, { action: 'Undo', onAction: () => undoRemove(r, prevPid, next), timeout: 6000 });
  }

  // Put it back where it was: add it again (it goes to the end), then move
  // the new entry after the one that was before it.
  async function undoRemove(r, prevPid, next) {
    try {
      const updated = await s.addToPlaylist(pl.ratingKey, [r.dataset.trackId]);
      const n = updated?.leafCount ?? total + 1;
      const { items } = await s.playlistItems(pl.ratingKey, { start: Math.max(0, n - 1), size: 1 });
      const entry = items.at(-1);
      if (!entry) throw new Error('The playlist didn’t answer.');
      await s.movePlaylistItem(pl.ratingKey, entry.playlistItemID, prevPid);
      r.dataset.pid = entry.playlistItemID;
      const before = next && next.parentElement === list ? next : prevPid ? rows().find((x) => x.dataset.pid === prevPid)?.nextElementSibling : rows()[0];
      list.insertBefore(r, before || null);
      pager?.shift(1);
      setCount(n);
      controls(r);
      changed();
    } catch (err) {
      toast(failMessage(err, 'playlist'));
      reload();
    }
  }

  async function moveTo(r, where) {
    try {
      if (where === 'top') {
        list.prepend(r);
        await s.movePlaylistItem(pl.ratingKey, r.dataset.pid, null);
      } else if (pager?.done) {
        const last = rows().filter((x) => x !== r && hasPid(x)).at(-1);
        list.append(r);
        await s.movePlaylistItem(pl.ratingKey, r.dataset.pid, last?.dataset.pid || null);
      } else {
        // Not all of it is loaded: move it after the last entry, then load
        // the list again.
        const { items } = await s.playlistItems(pl.ratingKey, { start: Math.max(0, total - 1), size: 1 });
        await s.movePlaylistItem(pl.ratingKey, r.dataset.pid, items.at(-1)?.playlistItemID || null);
        changed();
        reload();
        return;
      }
      changed();
    } catch (err) {
      toast(failMessage(err, 'playlist'));
      reload();
    }
  }

  enableDrag(list, {
    item: '.track',
    onDrop: async ({ item }) => {
      try {
        await s.movePlaylistItem(pl.ratingKey, item.dataset.pid, pidBefore(item));
        changed();
      } catch (err) {
        toast(failMessage(err, 'playlist'));
        reload();
      }
    },
  });

  async function rename() {
    const name = await askText({ title: 'Rename playlist', label: 'Name', value: pl.title });
    if (!name || name === pl.title) return;
    try {
      await s.renamePlaylist(pl.ratingKey, name);
      pl.title = name;
      title.textContent = name;
      head.querySelector('.back-title').textContent = name;
      changed();
    } catch (err) {
      toast(failMessage(err, 'playlist'));
    }
  }

  async function remove() {
    const others = share?.role === 'owner' ? (share.members || []).length : 0;
    const sure = await confirmAction({
      title: `Delete “${pl.title}”?`,
      message: `The playlist is deleted from Plex. The tracks in it stay in your library.${
        others ? ` It stops being shared: the ${others === 1 ? 'friend' : `${others} friends`} you shared it with keep their copies.` : share ? ' It stops being shared with you.' : ''
      }`,
      confirm: 'Delete playlist',
    });
    if (!sure) return;
    try {
      if (share) await (share.role === 'owner' ? stopSharing(share) : leaveShared(share)).catch(() => {});
      await s.deletePlaylist(pl.ratingKey);
      setEditing(false);
      changed();
      toast(`Deleted “${pl.title}”`);
      back('/playlists');
    } catch (err) {
      toast(failMessage(err, 'playlist'));
    }
  }

  // ---------- sorting (see listSorter) ----------

  // Every entry, page by page (as many as the server gives at a time).
  async function allEntries() {
    const out = [];
    for (;;) {
      const { items, total: t } = await s.playlistItems(pl.ratingKey, { start: out.length, size: 500 });
      out.push(...items);
      if (out.length > SORT_LIMIT) throw tooLongToSort('Playlists', 'tracks');
      if (!items.length || out.length >= t) break;
    }
    return out;
  }

  const sortBy = listSorter({
    el,
    bar,
    lock,
    listEl: () => list,
    what: 'playlist',
    units: ['track', 'tracks'],
    idOf: (m) => String(m.playlistItemID),
    read: allEntries,
    move: (id, after) => s.movePlaylistItem(pl.ratingKey, id, after),
    onMoved: changed,
    // (Failed, unless it was too long to sort: some may have moved.)
    settle: ({ moved, failed }) => (moved || (failed && !failed.tooLong)) && reload(),
  });

  // A smart playlist's count, and its length, as its list has them: Plex's
  // can be behind its rules (tracks rated since, say). A count that's
  // changed has no length till the list is all in.
  const ownCount = {
    onTotal: (n) => {
      if (n === total) return;
      setCount(n);
      lengthEl.textContent = '';
    },
    onDone: (all) => {
      if (all.length !== total) setCount(all.length);
      const ms = all.reduce((sum, m) => sum + (Number(m.duration) || 0), 0);
      lengthEl.textContent = ms ? `, ${fmt.long(ms)}` : '';
    },
  };

  // (One list at a time, let go of with the page.)
  onDispose(() => pager?.dispose());
  function showList() {
    pager = pagedList(list, {
      pageSize: 100,
      fetchPage: (start, size) => s.playlistItems(pl.ratingKey, { start, size }),
      render: (m) => rowFor(m),
      empty: 'This playlist is empty.',
      ...(pl.smart ? ownCount : {}),
    });
  }

  // The list again, from the top, as Plex now has it.
  function reload() {
    pager?.destroy();
    list.replaceChildren();
    showList();
  }

  showList();
}

// ---------- Collection ----------

const KIND_UNITS = { artist: ['artist', 'artists'], album: ['album', 'albums'], track: ['track', 'tracks'] };
// What's in a collection is asked for this many at a time, as the list is
// scrolled (a smart one can have thousands; some servers refuse more than
// 120 of a collection's at once: see membership.js).
const COLLECTION_PAGE = 100;

export async function collectionView({ el, params, onDispose, onHide }) {
  const s = app.server;
  // (Its details: what's in it comes a page at a time, below.)
  const meta = await s.metadata(params.id);
  if (!meta || meta.type !== 'collection') throw Object.assign(new Error('Not found'), { status: 404 });
  // Only the server's admin can change a collection; smart ones follow
  // their rules.
  const editable = !meta.smart && (await isAdmin());
  let editing = false;
  let total = 0;
  let pager = null;
  let shown = null; // the list on screen, locked or unlocked
  onDispose(() => pager?.dispose());

  const lock = editable ? lockButton('collection', () => setEditing(!editing)) : null;
  lock?.set(false);
  const hint = lock ? pointOut(lock.el, 'Locked. Tap the lock to edit.', { key: 'lock' }) : () => {};
  const picture = pictureBox(meta.thumb || meta.composite, {
    what: 'collection',
    id: meta.ratingKey,
    title: () => meta.title,
    load: () => s.metadata(meta.ratingKey),
    onChanged: (fresh) => {
      meta.thumb = fresh.thumb;
      meta.composite = fresh.composite;
      dropCached((p) => p === '/' || p === '/search' || p.startsWith('/browse/collections'));
    },
  });
  const menu = iconButton('more', 'More options', () =>
    collectionMenu(meta, { edit: editing ? { onRename: rename, onDelete: remove } : null, picture: editing ? () => picture.open() : null }),
  );
  const head = backHeader(meta.title, { collapse: true, actions: [lock?.el, menu] });
  const title = h('h1.hero-title', null, meta.title);
  const countEl = h('div.hero-meta');
  const buttons = actionButtons([
    { icon: 'play', label: 'Play', primary: true, onClick: () => playCollection(meta) },
    { icon: 'shuffle', label: 'Shuffle', onClick: () => playCollection(meta, { shuffle: true }) },
  ]);
  el.append(
    head,
    h('section.hero.hero-album', null, picture.el, h('div.hero-info', null, title, countEl, buttons)),
  );
  collapseWhenHidden(head, title);
  const bar = editBar('Drag to reorder, or remove items: changes save to Plex as you go.', {
    onDone: () => setEditing(false),
    onSort: () => chooseSort(meta.subtype || 'album', meta.title, (by, label) => sortBy(by, label)),
  });
  const body = h('div.collection-body');
  el.append(bar.el, body);
  const changed = () => dropCached((p) => p === '/' || p === '/search' || p.startsWith('/browse/collections'));
  // How many are in it: as its details say, till its pages do.
  const setCount = (n) => {
    total = Math.max(0, n);
    countEl.textContent = fmt.count(total, 'item', 'items');
    buttons.hidden = !total;
    meta.childCount = total;
    shown?.style.setProperty('--pos-digits', String(Math.max(2, String(total).length)));
  };
  if (meta.childCount != null) setCount(Number(meta.childCount) || 0);

  // A page of what's in it, in its order. (Where Plex doesn't say how
  // many there are: on, while pages come full.)
  // (A server that doesn't page sends all of it at once, or the same page
  // again: that's the end, as plex.js readPages has it.)
  let firstOfPage = null;
  async function fetchPage(start, size) {
    const page = await s.collectionItems(meta.ratingKey, { start, size });
    const first = page.items[0]?.ratingKey ?? null;
    if (start > 0 && first !== null && first === firstOfPage) return { items: [], total: start };
    firstOfPage = first;
    const n = page.counted ?? (page.items.length !== size ? start + page.items.length : null);
    if (n !== null) setCount(n);
    return { items: page.items, total: n ?? start + page.items.length + 1 };
  }

  // Locked: tracks as a track list (each plays from there on, with those
  // shown so far), albums and artists as cards.
  const unlock = [{ icon: 'unlock', label: 'Edit collection', description: 'Unlock it to reorder or remove tracks', onSelect: () => setEditing(true) }];
  const context = { title: meta.title, href: `/collection/${params.id}` };
  function lockedItem(m, i, all) {
    if (m.type !== 'track') return m.type === 'artist' ? artistCard(m) : m.type === 'collection' ? collectionCard(m) : albumCard(m);
    const t = normTrack(m);
    return trackRow(t, {
      showArt: true,
      position: true,
      album: true,
      onPlay: () => {
        const tracks = all.filter((x) => x.type === 'track');
        playList(tracks.map(normTrack), tracks.indexOf(m), context);
      },
      onMenu: editable ? ({ select }) => trackMenu(t, { extra: unlock, select }) : undefined,
    });
  }

  // Unlocked: everything as rows, to drag or remove.
  function itemRow(m) {
    const t = m.type === 'track' ? normTrack(m) : null;
    const sub = t ? [t.artist, t.album].filter(Boolean).join(' — ') : m.type === 'album' ? m.parentTitle : '';
    const r = row({ image: t ? t.thumb : m.thumb, round: m.type === 'artist', fallback: m.type === 'artist' ? 'mic' : m.type === 'track' ? 'note' : 'disc', title: m.title, subtitle: sub });
    r.classList.add('edit-row');
    r.dataset.key = m.ratingKey;
    r.dataset.title = m.title;
    addEditControls(r, `“${m.title}” from the collection`, removeItem);
    return r;
  }

  // The list, locked or unlocked, from the top, as Plex now has it.
  function showItems() {
    pager?.destroy();
    shown = editing ? h('div.rows.edit-rows') : meta.subtype === 'track' ? numberedList({ total, album: true }) : grid([], { centered: true });
    if (editing) enableDrag(shown, { item: '.edit-row', onDrop: dropped });
    body.replaceChildren(shown);
    pager = pagedList(shown, { pageSize: COLLECTION_PAGE, fetchPage, render: editing ? itemRow : lockedItem, empty: 'This collection is empty.' });
  }

  function setEditing(on) {
    if (on) clearSelection();
    editing = on;
    el.classList.toggle('is-editing', on);
    bar.el.hidden = !on;
    lock?.set(on);
    picture.setEditing(on);
    if (on) {
      learned('lock');
      hint();
    }
    showItems();
  }
  onHide(() => {
    hint();
    if (editing) setEditing(false);
  });

  async function removeItem(r) {
    const list = r.parentElement;
    const key = r.dataset.key;
    const next = r.nextElementSibling;
    const prevKey = r.previousElementSibling?.dataset.key || null;
    r.remove();
    setCount(total - 1);
    try {
      await s.removeFromCollection(meta.ratingKey, key);
    } catch (err) {
      list.insertBefore(r, next && next.parentElement === list ? next : null);
      setCount(total + 1);
      toast(failMessage(err, 'collection'));
      return;
    }
    if (list === shown) pager?.shift(-1);
    changed();
    toast(`Removed “${r.dataset.title}”`, { action: 'Undo', timeout: 6000, onAction: () => undoRemove(r, list, prevKey, next) });
  }

  // Put it back where it was: add it again, then, in a custom order, move
  // it after the one that was before it. (Shown there, in the list it was
  // in, if that's the one on screen still; else the list again.)
  async function undoRemove(r, list, prevKey, next) {
    try {
      await s.addToCollection(meta.ratingKey, [r.dataset.key]);
      if (meta.collectionSort === 2) await s.moveCollectionItem(meta.ratingKey, r.dataset.key, prevKey);
      setCount(total + 1);
      changed();
      if (list === shown) {
        const after = prevKey ? [...list.children].find((x) => x.dataset.key === prevKey) : null;
        list.insertBefore(r, next?.parentElement === list ? next : after ? after.nextElementSibling : prevKey ? null : list.firstElementChild);
        pager?.shift(1);
      } else showItems();
    } catch (err) {
      toast(failMessage(err, 'collection'));
      showItems();
    }
  }

  async function dropped({ item }) {
    const prev = item.previousElementSibling;
    try {
      // A collection keeps a custom order only when sorted that way.
      if (meta.collectionSort !== 2) {
        await s.customOrder(meta.ratingKey);
        meta.collectionSort = 2;
      }
      await s.moveCollectionItem(meta.ratingKey, item.dataset.key, prev?.dataset.key || null);
      changed();
    } catch (err) {
      toast(failMessage(err, 'collection'));
      showItems();
    }
  }

  async function rename() {
    const name = await askText({ title: 'Rename collection', label: 'Name', value: meta.title });
    if (!name || name === meta.title) return;
    try {
      await s.renameCollection(app.source.sectionKey, meta.ratingKey, name);
      meta.title = name;
      title.textContent = name;
      head.querySelector('.back-title').textContent = name;
      changed();
    } catch (err) {
      toast(failMessage(err, 'collection'));
    }
  }

  async function remove() {
    const unit = KIND_UNITS[meta.subtype] || ['item', 'items'];
    const sure = await confirmAction({
      title: `Delete “${meta.title}”?`,
      message: `The collection is deleted from Plex. The ${unit[1]} in it stay in your library.`,
      confirm: 'Delete collection',
    });
    if (!sure) return;
    try {
      await s.deleteCollection(meta.ratingKey);
      setEditing(false);
      changed();
      toast(`Deleted “${meta.title}”`);
      back('/search');
    } catch (err) {
      toast(failMessage(err, 'collection'));
    }
  }

  // ---------- sorting (see listSorter) ----------

  const sortBy = listSorter({
    el,
    bar,
    lock,
    listEl: () => shown,
    what: 'collection',
    units: ['item', 'items'],
    idOf: (m) => String(m.ratingKey),
    // A collection keeps an order of its own only when sorted "custom".
    // Its custom order can differ from the one it was showing, so the
    // moves are worked out from the order Plex has once it's custom.
    prepare: async () => {
      if (total > SORT_LIMIT) throw tooLongToSort('Collections', 'items');
      if (meta.collectionSort !== 2) {
        await s.customOrder(meta.ratingKey);
        meta.collectionSort = 2;
      }
    },
    read: async () => {
      const { items: now } = await s.collection(meta.ratingKey);
      if (now.length > SORT_LIMIT) throw tooLongToSort('Collections', 'items');
      return now;
    },
    move: (id, after) => s.moveCollectionItem(meta.ratingKey, id, after),
    onMoved: changed,
    // (Whatever came of it: in its custom order now, it can show another
    // order with nothing moved.)
    settle: () => showItems(),
  });

  showItems();
}
