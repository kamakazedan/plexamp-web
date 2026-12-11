// What the server's loudness analysis says of each track, as the player
// needs it: how its music starts and ends (Smart crossfades: see
// transitions.js audibleSpan) and its gains (loudness levelling), kept on
// this device, each server's apart, so it needn't be asked again. Above
// all, for the tracks downloaded to the phone (the Android app): those are
// filled in ahead while the server can be reached (see fillIn), so they
// have it with no connection at all, where nothing could be asked.
import { app, on } from './state.js';
import { store, asArray } from './plex.js';
import { connection } from './connection.js';
import { debugLog } from './debug.js';
import { ANALYSIS, audibleSpan, audioStream, gainsFrom, levelSamples, packLoudness, unpackLoudness } from './transitions.js';
import { downloads, downloadsHere, downloadsKnown, downloadsMayFetch, downloadedIds, phoneOnly } from './downloads.js';

// Each server's: at most this many tracks' (those used least lately go
// first, but never one on the phone).
const KEEP = 3000;
// That a track isn't analysed is taken as said for this many days, then
// asked again (the server may have analysed it since); what it said of one
// that is, for this many, then read again where the server can be asked
// (its file may have changed since).
const RECHECK_DAYS = 7;
const REFRESH_DAYS = 30;
// Filling in what's on the phone: this long after the page opens (the page's
// own first requests first), then this long after each change; this many
// tracks' details to a request (as Plex takes them), and this many loudness
// requests at a time.
const FILL_FIRST_MS = 8000;
const FILL_AFTER_MS = 3000;
const FILL_DETAILS = 40;
const FILL_LANES = 2;
const SAVE_AFTER_MS = 2000;

const today = () => Math.floor(Date.now() / 86400000);
const keyFor = (server) => `loudness.${server}`;

// server -> Map(track id -> { span, gains, v, day }), each as it's kept
// (the least lately used first), read from the store as it's first needed:
// for whoever's signed in (`owner`, their sign-in). Someone else signed in
// over them, nothing of it is theirs (as nothing else kept for them is:
// see state.js setAuth).
const kept = new Map();
const unsaved = new Set(); // servers whose have changed since they were last kept
let saveTimer = 0;
let owner = null;

function forget() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  unsaved.clear();
  kept.clear();
}

function mine() {
  const who = app.auth?.token || null;
  if (who === owner) return;
  forget();
  owner = who;
}

function tracksOf(server) {
  mine();
  let m = kept.get(server);
  if (m) return m;
  m = new Map();
  const saved = store.get(keyFor(server));
  for (const pair of Array.isArray(saved?.t) ? saved.t : []) {
    const e = Array.isArray(pair) && typeof pair[0] === 'string' ? unpackLoudness(pair[1]) : null;
    if (e) m.set(pair[0], e);
  }
  kept.set(server, m);
  return m;
}

function save() {
  mine();
  clearTimeout(saveTimer);
  saveTimer = 0;
  for (const server of unsaved) {
    const m = kept.get(server);
    if (m) store.set(keyFor(server), { t: [...m].map(([id, e]) => [id, packLoudness(e)]) });
  }
  unsaved.clear();
}

// Where a track's is kept: its server's (another server's, played from the
// phone, is kept as that server's own id for it), or null.
function whereOf(track) {
  if (!track?.id) return null;
  if (phoneOnly(track)) return track.rk != null ? { server: String(track.server), id: String(track.rk) } : null;
  const server = app.source?.serverId;
  return server ? { server: String(server), id: String(track.id) } : null;
}

// Keeps what's been learnt of a track (`got`: { span?, gains? }, either
// left out where it wasn't asked), the most lately used last.
function keep(server, id, got) {
  const m = tracksOf(server);
  const was = m.get(id);
  const e = { span: was?.span, gains: was?.gains, v: was?.v ?? ANALYSIS, day: today() };
  if (got.span !== undefined) {
    e.span = got.span;
    e.v = ANALYSIS;
  }
  if (got.gains !== undefined) e.gains = got.gains;
  m.delete(id);
  m.set(id, e);
  if (m.size > KEEP) {
    const phone = server === String(app.source?.serverId) ? new Set(downloadedIds()) : null;
    for (const old of m.keys()) {
      if (m.size <= KEEP) break;
      if (!phone?.has(old)) m.delete(old);
    }
  }
  unsaved.add(server);
  saveTimer ||= setTimeout(save, SAVE_AFTER_MS);
}

// (Of what's kept: what's as good as known. Analysed, it is; that it isn't
// analysed, for a while; read the analysis an older way, or long ago, it's
// `stale`: used where the server can't be asked, and read again where it
// can.)
function known(e) {
  const age = today() - e.day;
  const span = e.span === null && age >= RECHECK_DAYS ? undefined : e.span;
  const gains = e.gains === null && age >= RECHECK_DAYS ? undefined : e.gains;
  return { span, gains, stale: !!e.span && (e.v !== ANALYSIS || age >= REFRESH_DAYS) };
}

// What's kept of a track here: { span, gains, stale } (each undefined where
// it isn't known, null where the server hasn't analysed it), or null.
export function keptLoudness(track) {
  const at = whereOf(track);
  const e = at && tracksOf(at.server).get(at.id);
  return e ? known(e) : null;
}

// A track's gains, as the player's just had them from the server: kept.
export function keepGains(track, gains) {
  const at = whereOf(track);
  if (at && !phoneOnly(track)) keep(at.server, at.id, { gains: gains || null });
}

// What the server's analysis says of a track, asked of it (its details and
// its loudness, as Now Playing's waveform has them too): { span, gains },
// kept here as it comes. An error where the server can't be asked (to be
// tried again later).
export async function learnLoudness(track) {
  const s = app.server;
  const at = whereOf(track);
  if (!s || !at || phoneOnly(track)) return null;
  const detail = await s.trackDetail(track.id);
  const stream = audioStream(detail);
  const gains = gainsFrom(stream);
  const seconds = (Number(track.duration) || Number(detail?.duration) || 0) / 1000;
  let span = null;
  if (stream?.id && seconds > 0) {
    const values = await s.levels(stream.id, levelSamples(seconds * 1000));
    span = values.length >= 8 ? audibleSpan(values, seconds) : null;
  }
  // (Not for another server, chosen meanwhile: its track of that id is another.)
  if (String(app.source?.serverId) === at.server) keep(at.server, at.id, { span, gains });
  return { span, gains };
}

// ---------- the tracks on the phone, filled in ahead ----------

// Whether to fill in now: in the Android app, signed in with Plex, the
// server in reach, the app's said what's on the phone, the network's one it
// downloads on, and Smart crossfades or loudness levelling want it.
const wanted = () => app.settings.fades === 'smart' || !!app.settings.loudness;
const canFill = () => downloadsHere() && !!app.server && !connection.lost && downloadsKnown() && downloadsMayFetch() && wanted();

let filling = null;
let again = false;
let fillTimer = 0;

function fillSoon(ms = FILL_AFTER_MS) {
  clearTimeout(fillTimer);
  fillTimer = setTimeout(() => {
    fillTimer = 0;
    fillIn();
  }, ms);
}

// Each of this server's tracks on the phone that's not known here yet (or
// was read the older way): its details, FILL_DETAILS to a request, then its
// loudness, FILL_LANES at a time, each kept as it comes. Stops where the
// server can't be asked, and goes on next time (see startLoudness).
export function fillIn() {
  if (filling) {
    again = true;
    return filling;
  }
  filling = (async () => {
    const s = app.server;
    const server = String(app.source?.serverId || '');
    const still = () => canFill() && app.server === s && String(app.source?.serverId || '') === server;
    if (!server || !still()) return;
    const m = tracksOf(server);
    const todo = downloadedIds().filter((id) => {
      const e = m.get(id);
      if (!e) return true;
      const k = known(e);
      return k.span === undefined || k.gains === undefined || k.stale;
    });
    if (!todo.length) return;
    let done = 0;
    try {
      for (let i = 0; i < todo.length && still(); i += FILL_DETAILS) {
        const part = todo.slice(i, i + FILL_DETAILS);
        // (Not kept with the server's other answers: there are hundreds.)
        const details = new Map((await s.metadataMany(part)).map((d) => [String(d.ratingKey), d]));
        const queue = part.slice();
        const lane = async () => {
          for (let id = queue.shift(); id !== undefined && still(); id = queue.shift()) {
            const d = details.get(id);
            const stream = audioStream(d);
            const seconds = (Number(d?.duration) || 0) / 1000;
            let span = null;
            if (stream?.id && seconds > 0) {
              try {
                const mc = await s.get(`/library/streams/${stream.id}/levels`, { subsample: levelSamples(seconds * 1000) });
                const values = asArray(mc.Level).map((l) => Number(l.v));
                span = values.length >= 8 ? audibleSpan(values, seconds) : null;
              } catch (err) {
                // (Refused for this one track, as one not analysed can be: as
                // that. The server not reached: stopped, till next time.)
                if (!(err?.status >= 400 && err.status < 500)) throw err;
              }
            }
            // (One the server hasn't got any more: as not analysed, for a while.)
            if (still()) {
              keep(server, id, { span, gains: gainsFrom(stream) });
              done += 1;
            }
          }
        };
        await Promise.all(Array.from({ length: FILL_LANES }, lane));
      }
    } catch (err) {
      debugLog('loudness', `filling in the loudness of the tracks on the phone stopped (${err?.status || err?.message || err}): ${done} of ${todo.length} done, the rest next time`, 'warn');
      return;
    }
    if (done) debugLog('loudness', `the loudness of ${done} track${done === 1 ? '' : 's'} on the phone is kept here, for when your server can’t be reached`);
  })().finally(() => {
    filling = null;
    if (again) {
      again = false;
      fillSoon();
    }
  });
  return filling;
}

// Once, at start (app.js): kept as the page goes, and filled in as what's on
// the phone, the connection, the server or the settings change.
let started = false;
export function startLoudness() {
  if (started) return;
  started = true;
  window.addEventListener('pagehide', () => unsaved.size && save());
  on('signout', forget);
  downloads.addEventListener('change', () => fillSoon());
  connection.addEventListener('back', () => fillSoon());
  on('source', () => fillSoon());
  on('settings', () => fillSoon());
  fillSoon(FILL_FIRST_MS);
}
