// Playback engine: queue, shuffle/repeat, transitions between tracks on two
// audio elements (gapless, or crossfading where the music really ends),
// server-side conversion fallback, lock-screen controls and play reporting
// back to Plex.
//
// In a Play Together session the queue belongs to the session: transport
// and queue changes are sent to it (this.remote), and its state comes back
// through syncRemote(), which keeps local playback on the session's clock.
//
// Casting to another Plex player (this.cast, see cast.js), this device
// plays nothing: transport and queue changes go to that player, and what it
// does comes back through castUpdate().
import { app, on } from './state.js';
import { store, canPlayCodec, canPlayHlsNatively, isLossless, playbackId } from './plex.js';
import { shuffleArray, toast } from './ui.js';
import { debugLog, debugOn, megabytes, seconds } from './debug.js';
import { followsOnAlbum, canFade, audioStream, gainsFrom, quietChange } from './transitions.js';
import { keptLoudness, learnLoudness, keepGains } from './loudness.js';
import { Prefetcher, cachedLoader, recordingLoader, LONG_FORM_MS } from './prefetch.js';
import { connection, connectionLost, connectionBack, serverAnswers } from './connection.js';
import { keepPlayed, flush } from './outbox.js';
import { downloads, downloadsKnown, whenDownloadsKnown, keepsDownloads, localUrl, isLocal, notPlayable, playableHere, phoneOnly, phoneUrl, phoneThumbUrl, phoneCover, coverOnPhone } from './downloads.js';

// (Tracks at least this long count as long-form: see prefetch.js, which
// this module imports, so it's kept there.)
export { LONG_FORM_MS };

const PRELOAD_AT = 25; // seconds before the next track starts
// ...once this one has loaded to its end, or has this much buffered (and,
// playing a file as it is, the browser isn't still fetching it): on a slow
// connection the next track's download would take what this one needs.
const PRELOAD_AHEAD = 15;
// Loading ahead (prefetch.js), the next track is waited for until this
// long before it's due, then streamed as usual.
const PRELOAD_LAST = 10;
// A next track that failed to load ahead of its turn isn't loaded again for
// this long (ms), or until it's the one playing.
const PRELOAD_RETRY_MS = 10000;
// A converted next track loads this many seconds while it waits its turn
// (past where its music starts, for a smart crossfade).
const PRELOAD_BUFFER = 10;
// An element takes a moment to start sounding, so for a gapless change the
// next track is started this much before the current one ends.
const GAPLESS_LEAD = 0.06;
// ...and should its end not come, the change is made this long after it was due.
const GAPLESS_GUARD = 2;
// How often a crossfade steps (ms).
const FADE_STEP_MS = 40;
// An element this close to where it's to be (seconds) is there already.
const SEEK_SLACK = 0.3;
const MAX_SKIP_IN = 20; // at most this much silence is skipped at the start of a track
// A track's loudness analysis that couldn't be had (the connection dropped a
// moment, say) is asked for again after this long (ms).
const LEARN_AGAIN_MS = 10000;
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
// Apple's browsers (Safari, and every browser on an iPhone or iPad) let an
// audio element start playback on its own only once it's played after a
// tap (see Player.unlock). Others mostly go by the page (once it's been
// tapped, anything on it can play), but not all: an Android app's web view
// may want a tap for each element too. Elsewhere the silent sound is
// muted: starting audibly as a track does, it now and then stops the
// track, in Chrome. (Apple's have it as they always have.)
const APPLE = /Apple/.test(globalThis.navigator?.vendor || '');
// Bundled into the image at a pinned version (see the Dockerfile), so no
// code is ever loaded from another site.
const HLS_JS = 'vendor/hls.min.js';

// Long-form progress (see savedProgress): kept from this far into a track
// (seconds), and not once it's this near its end; for this many tracks.
const PROGRESS_FROM = 15;
const PROGRESS_BEFORE_END = 30;
const PROGRESS_KEPT = 100;
// How many tracks played this session are remembered (see history), and
// how many tracks' smart-fade spans (see learn).
const HISTORY_KEPT = 300;
const SPANS_KEPT = 40;
// Plex hears how a track's going at most this often (ms), but for changes.
const REPORT_EVERY_MS = 10000;
// The queue's saved this long (ms) after it last changed; where you are in
// the track, this often while it plays.
const SAVE_QUEUE_AFTER_MS = 800;
const SAVE_POSITION_EVERY_MS = 5000;
// A track that won't play here: on to the next after this long (ms), as
// the player says so.
const SKIP_AFTER_MS = 1200;
// Play Together: this device moved on to the next track a moment before
// the session did (see onEnded), and stays there for this long (ms).
const AHEAD_OF_SESSION_MS = 5000;
// ...and keeps to the session's clock (see followClock): further from it
// than `jump` seconds, it's moved there (`land` seconds ahead, as a move
// takes a moment), and left alone for `holdMs` after; further than `nudge`
// seconds, it plays a little slower or faster until it's back.
const DRIFT = { jump: 1.5, land: 0.15, holdMs: 3000, nudge: 0.15, slower: 0.97, faster: 1.03 };

// A converted stream that fails part-way (see onStreamError): with no more
// than this missing at its end (or before the change to the next track),
// the track ends where what's buffered does.
const END_SLACK = 5;
// Otherwise it's started again where it got to: at most this many times
// without getting this many seconds further (once for a track that never
// started), after these waits, and not while there's more than this left
// of what's buffered to play.
// An original file waiting for data part-way (no more of it coming, as a
// proxy that holds the connection open without sending anything does):
// said after `say` ms (in debug mode), and loaded again from where it got
// to after `reload` ms with nothing more come in, once a track. One fading
// out as the next track fades in: on to that one after `fade` ms.
const STALL = { say: 8000, reload: 30000, fade: 3000 };
// ...loaded again as long as it waits, each time this many times longer
// after the last (to four times as long at most).
const STALL_AGAIN = 2;
const STALL_LONGEST = 4;
// A track that's waited this long for data (ms) is loaded again straight
// away when the page is looked at again, or the connection's back (a phone
// whose screen was off may have held the browser back meanwhile).
const STALL_KICK = 4000;
// Debug mode: waits for data part-way through a track are written from
// this long (seconds: as short as a stutter can be), at most STALL_LINES of
// them a minute (see noteStall).
const STALL_NOTED_S = 0.05;
const STALL_LINES = 30;
// A track whose connection drops again, after playing on this many seconds
// since it last did, is as one whose connection drops the first time (see
// dropped).
const DROPS_FORGOTTEN_S = 60;
// A file the server fails (an answer of 500 or more) this many times, over
// this long at least (riding out a moment's trouble: Plex starting up, say),
// is a track that won't play here (see couldntPlay).
const FILE_FAILS = { times: 3, overMs: 30000 };
// How long the server has to answer for a track's file (ms: see fileAnswer).
const FILE_ANSWER_WAIT_MS = 8000;
// A file whose connection keeps dropping (see dropped): loaded again this
// long after the second time (ms), and twice as long each time after, up
// to `mostMs`.
const DROP_WAIT = { firstMs: 2000, mostMs: 30000 };
// A track waiting for the connection (see holdFor): asked for again this
// long after (ms), and twice as long each time after, up to `mostMs`.
const HOLD_ASK = { firstMs: 2500, mostMs: 30000 };
// ...and, with the connection gone, after this long (ms), the next track
// that's on the phone plays instead (at once, where the connection was gone
// already: see moveOnFrom).
const HOLD_MOVE_ON_MS = 8000;
// A download that stopped playing from the phone (see phoneFailed): loaded
// from there again, from where it got to, this many times (counted afresh
// once it's played on DROPS_FORGOTTEN_S seconds since).
const PHONE_TRIES = 2;
const RESCUE_TRIES = 3;
const RESCUE_PROGRESS = 20;
const RESCUE_WAITS = [250, 3000, 6000];
const RESCUE_LEFT = 3;
// A dropped connection with at least this much still to play is tried
// again on the same stream (nothing is heard of it), up to this many times.
const RESCUE_AHEAD = 10;
const RESCUE_SOFT = 4;

// How hls.js fetches a stream the server converts. Left to itself, it gives
// up on a stream at the start if the browser calls the first request a
// network error, or the server answers it with an error (a proxy that drops
// a connection now and then, Plex still starting the conversion): that ends
// the track. These try again, and give up at once only when the server
// refuses (signed out, no access).
function retries(maxNumRetry, retryDelayMs, maxRetryDelayMs) {
  return {
    maxNumRetry,
    retryDelayMs,
    maxRetryDelayMs,
    shouldRetry: (_config, count, _timeout, res) => retryable(res?.code, count, maxNumRetry),
  };
}
// Client errors that say to try again later (no answer in time, too early,
// too many requests): not refusals.
const TRY_LATER = new Set([408, 425, 429]);
// The decision, by the status of the answer (0 or none: no answer at all).
export function retryable(code, count, most) {
  if (code === 401 || code === 403) return false;
  // Other client errors (a playlist that isn't there): one more try.
  if (code >= 400 && code < 500 && !TRY_LATER.has(code)) return count < Math.min(1, most);
  return count < most;
}

// What the server's answer to a track's file says of it (see
// Player.fileAnswer), by its status (0: none, the connection dropping):
// true, it hands it over; false, no answer; 'failed', the server failing it
// (500 or more: Plex starting up, say, see FILE_FAILS); or the server saying
// no, which no asking again will change: 'gone' (404, 410: not on the
// server any more) or 'refused' (401, 403: signed out everywhere, say, or no
// longer shared with you; and any other client error but those to try again
// later). A media element's error can't tell these apart: Chromium's says
// the format's wrong whichever it is.
export function fileComes(status) {
  if (!status) return false;
  if (status === 404 || status === 410) return 'gone';
  if (status >= 400 && status < 500 && !TRY_LATER.has(status)) return 'refused';
  return status < 500 ? true : 'failed';
}
const loadPolicy = (maxTimeToFirstByteMs, maxLoadTimeMs, timeoutRetry, errorRetry) => ({
  default: { maxTimeToFirstByteMs, maxLoadTimeMs, timeoutRetry, errorRetry },
});
export const HLS_CONFIG = {
  // How far ahead: hls.js loads until it has maxBufferLength seconds or
  // maxBufferSize bytes, whichever is more, up to maxMaxBufferLength
  // seconds; for music that's the whole track, or ten minutes of it (these
  // are hls.js's own). Half a minute is kept behind the playhead (by
  // default hls.js keeps everything already played, which for a long mix
  // adds up).
  maxBufferLength: 30,
  maxBufferSize: 60 * 1000 * 1000,
  maxMaxBufferLength: 600,
  backBufferLength: 30,
  manifestLoadPolicy: loadPolicy(Infinity, 30000, retries(2, 0, 0), retries(3, 1000, 4000)),
  playlistLoadPolicy: loadPolicy(15000, 30000, retries(2, 0, 0), retries(3, 1000, 4000)),
  // A part of the stream: hls.js tries it again whatever went wrong (the
  // stream has no alternatives), this many times.
  fragLoadPolicy: loadPolicy(15000, 120000, retries(3, 0, 0), retries(5, 500, 2000)),
};

// For the debug log: what went wrong in a converted stream (never its
// address, which names the stream's session).
function streamTrouble(data) {
  if (!data) return 'stream error';
  const part = Number.isInteger(data.frag?.sn) ? ` (part ${data.frag.sn})` : '';
  const code = data.response?.code;
  const answer = code ? `, HTTP ${code}` : code === 0 ? ', no answer' : '';
  return `${data.details || data.type || 'stream error'}${part}${answer}`;
}

// A converted stream's element that won't play on from where it is: after
// a decoding problem (the browser's or hls.js's), or with nothing loaded.
function isStuck(el, data) {
  return data?.type === 'mediaError' || !!el.error || el.readyState < 1;
}

// Where what's buffered from `t` on ends (`t` itself if nothing is).
function bufferedEnd(el, t) {
  const b = el.buffered;
  for (let i = 0; i < (b?.length || 0); i++) {
    if (b.start(i) <= t + 0.5 && b.end(i) > t) return b.end(i);
  }
  return t;
}

// Whether a deck has its track loaded as `src` (see sourceFor) would load
// it: as the file (from the server, or the phone), or converted at the same
// bitrate.
function sameSource(deck, src) {
  return deck.isHls === src.hls && deck.local === !!src.local && (!src.hls || deck.kbps === src.kbps);
}

// An element with what it needs to play from where it is (not still
// moving there: some browsers lower readyState only once a seek is under
// way).
const canSound = (el) => el.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && !el.seeking;

// Loudness levelling (Settings › Playback). Plex's loudness analysis gives
// each track a gain, and its album one: the change in dB that brings it to
// ReplayGain's reference loudness, −18 LUFS. Tracks are brought to 4 dB
// above that (−14 LUFS, where Spotify and TIDAL play, and what Plexamp's
// +4 dB preamp aims for), and only ever turned down, as TIDAL does: nothing
// is boosted, so nothing clips, and no limiter is needed.
const LEVEL_ABOVE_REFERENCE = 4;
// How long a track waits for its details (its gains) before it plays.
const LEVEL_WAIT = 1500;
export function levelFor(gains, useAlbum) {
  const g = !gains ? null : useAlbum ? (gains.album ?? gains.track) : (gains.track ?? gains.album);
  return Number.isFinite(g) ? 10 ** (Math.min(0, g + LEVEL_ABOVE_REFERENCE) / 20) : 1;
}

// A track's gains (dB), from its full details; null if it isn't analysed.
// Kept on this device (loudness.js): from there where they are, so a
// downloaded track has them with no connection (and nothing's asked).
export async function gainsOf(track) {
  const kept = keptLoudness(track)?.gains;
  if (kept !== undefined) return kept;
  // (Not another server's, played from the phone: this one hasn't got it.)
  const d = track?.id && app.server && !phoneOnly(track) ? await app.server.trackDetail(track.id) : null;
  const gains = gainsFrom(audioStream(d));
  if (d) keepGains(track, gains);
  return gains;
}

let hlsLoader = null;
function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  hlsLoader ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = HLS_JS;
    // (Not kept, once it's failed, or loaded without the stream player in
    // it: tried again the next time.)
    const failed = () => {
      hlsLoader = null;
      reject(new Error('Could not load the stream player.'));
    };
    s.onload = () => (window.Hls ? resolve(window.Hls) : failed());
    s.onerror = failed;
    document.head.append(s);
  });
  return hlsLoader;
}

// What a change of track went by (see Player.nextPlan), for the log in
// debug mode: as the next track starts.
function planText(plan) {
  const s = (x) => `${x.toFixed(1)} s`;
  const from = plan.startAt ? `, from ${s(plan.startAt)} (the silence before its music skipped)` : '';
  switch (plan.why) {
    case 'quiet':
      return `a crossfade over its quiet ending, ${s(plan.fade)} long (as long as it takes to die away)${from}`;
    case 'always':
      return `a crossfade over its last ${s(plan.fade)} (Always)`;
    case 'cold':
      return `it ends with a bang, so it plays out, and the next starts straight after${from}`;
    case 'loud':
      return `it doesn't go quiet enough (Quiet endings) before its music ends, so it plays out, and the next starts straight after${from}`;
    case 'never':
      return `Quiet endings is Never, so it plays out, and the next starts straight after${from}`;
    case 'unknown':
      return `how it ends isn't known (no loudness analysis from the server, nor kept here), so it plays out, and the next starts straight after${from}`;
    case 'album':
      return 'gaplessly: the next track on its album';
    case 'off':
      return 'gaplessly: Crossfade is off';
    case 'no-fade':
      return `straight on: this browser can't fade${from}`;
    default:
      return plan.kind;
  }
}

let qidSeq = 1;
const withQid = (t) => ({ ...t, qid: qidSeq++ });
// A value, or what a function giving it gives now (a Play Together
// session's clock, say).
const valueNow = (v) => (typeof v === 'function' ? v() : v);
const tokenKey = (server) => `${server.id}|${server.token}`;

// One <audio> element plus, when needed, an hls.js instance feeding it.
export class Deck {
  constructor() {
    this.el = new Audio();
    this.el.preload = 'auto';
    this.hls = null;
    this.qid = null;
    this.loadingQid = null;
    this.isHls = false;
    this.onFatal = null;
    this.gain = 1; // this element's part in a crossfade (its volume is the player's times this)
    // Loudness levelling: the track's gains (see gainsOf; undefined until
    // asked for), whether its album's is used, and what its volume is
    // multiplied by.
    this.gains = undefined;
    this.useAlbum = false;
    this.level = 1;
    this.playback = null; // the track's playback, as Plex knows it (see playbackId)
    this.kbps = null; // a converted stream's bitrate
    this.endsAt = null; // a stream that stopped short: where its sound ends (see onStreamError)
    this.played = false; // has played since it was loaded
    // Converted whatever Streaming quality says, as the file doesn't play
    // as it is here (see couldntPlay).
    this.forced = false;
    this.stall = null; // debug mode: playback waiting for data, since when
    this.waitingSince = 0; // performance.now() since it's been waiting for data (0: not waiting)
    this.prefetched = null; // what was loaded ahead for its track, played from memory (see prefetch.js)
    this.recording = null; // ...or, a converted stream coming in, what's kept of it as it comes (to play again)
    this.local = false; // ...or, a download, played from the phone (see downloads.js)
    this.gen = 0;
  }

  // `playback`: the track's playback (see playbackId); `startAt`: where a
  // converted stream starts (seconds); `ahead`: if set, it loads only that
  // many seconds ahead (until loadAhead); `kbps`: a converted stream's
  // bitrate; `prefetched`: the track, loaded ahead (played from memory);
  // `recording`: a converted stream's entry to keep what's read in (see
  // Prefetcher.record).
  async load(url, isHls, { playback = null, startAt = 0, ahead = null, kbps = null, prefetched = null, recording = null } = {}) {
    this.reset();
    // (What was loaded ahead, let go of meanwhile: from the network, then,
    // the same way.)
    if (prefetched && !(isHls ? prefetched.data : prefetched.blob)) prefetched = null;
    const gen = this.gen;
    this.isHls = isHls;
    this.kbps = isHls ? kbps : null;
    this.playback = playback;
    this.prefetched = prefetched;
    this.recording = !prefetched && isHls && !canPlayHlsNatively() ? recording : null;
    this.local = !isHls && !prefetched && isLocal(url);
    if (isHls && !canPlayHlsNatively()) {
      const Hls = await loadHls();
      if (gen !== this.gen) throw new DOMException('Another track was loaded.', 'AbortError');
      if (!Hls.isSupported()) throw new Error('This browser cannot play converted streams.');
      // (From memory, it's all buffered at once.)
      const limit = ahead && !prefetched ? { maxBufferLength: ahead, maxBufferSize: 0 } : {};
      const from = prefetched ? { loader: cachedLoader(Hls, prefetched) } : this.recording ? { loader: recordingLoader(Hls, this.recording) } : {};
      const hls = new Hls({ ...HLS_CONFIG, ...limit, ...from, startPosition: startAt > 0 ? startAt : -1 });
      this.hls = hls;
      // Called once hls.js has decided (it's tried again by then, as far as
      // it will): a fatal error goes to the player, the rest to the debug log.
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (this.hls !== hls) return;
        if (data?.fatal) this.onFatal?.(data);
        else if (data?.type === 'networkError' && debugOn()) debugLog('player', `converted stream: ${streamTrouble(data)}, trying again`);
      });
      hls.loadSource(url);
      hls.attachMedia(this.el);
    } else {
      this.el.src = prefetched && !isHls ? prefetched.objectUrl() : url;
      this.el.load();
    }
  }

  hasSource() {
    return !!(this.el.getAttribute('src') || this.hls);
  }

  // A converted stream loaded as the next track, now playing: it loads as
  // far ahead as usual.
  loadAhead() {
    if (!this.hls) return;
    this.hls.config.maxBufferLength = HLS_CONFIG.maxBufferLength;
    this.hls.config.maxBufferSize = HLS_CONFIG.maxBufferSize;
  }

  reset() {
    this.gen += 1;
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    if (this.el.getAttribute('src') !== null) {
      this.el.removeAttribute('src');
      this.el.load();
    }
    this.qid = null;
    this.loadingQid = null;
    this.isHls = false;
    this.gain = 1;
    this.gains = undefined;
    this.useAlbum = false;
    this.level = 1;
    this.playback = null;
    this.kbps = null;
    this.endsAt = null;
    this.played = false;
    this.forced = false;
    this.stall = null;
    this.waitingSince = 0;
    this.prefetched = null;
    this.recording = null;
    this.local = false;
  }
}

class Player extends EventTarget {
  constructor() {
    super();
    this.decks = [new Deck(), new Deck()];
    this.active = 0;
    this.queue = [];
    this.original = null; // unshuffled order
    this.index = -1;
    this.context = null; // { title, href } — "Playing from"
    this.shuffle = false;
    this.repeat = 'off'; // off | all | one
    this.state = 'idle'; // idle | loading | playing | paused
    this.why = null; // debug mode: why it's about to pause (see noteWhy)
    this.volume = store.get('volume', 1);
    this.muted = false;
    this.speed = 1;
    this.transcoding = false; // the track playing (or loading) is converted by the server
    // A track preview plays (preview.js) while a Play Together session does:
    // this device's sound is off meanwhile.
    this.mutedForPreview = false;
    this.errorsInRow = 0;
    // A converted stream being started again (see onStreamError): how it's
    // gone for this track, and the wait before the next start.
    this.rescue = null; // { qid, from, tries, played, soft (times carried on on the same stream) }
    this.rescueTimer = null;
    this.rescueOnline = null;
    this.rescueGo = null;
    this.drops = null; // { qid, n, at }: how many times the connection to a track's stream has dropped (see dropped)
    this.phoneTries = null; // { qid, n, at }: how many times a download has stopped playing from the phone (see phoneFailed)
    this.asIs = null; // the track whose file has played as it is here (see couldntPlay)
    this.fileFails = null; // { qid, n }: how many times the server failed a track's file, asked for it (see couldntPlay)
    // A file that didn't play as it came has played read in full (see
    // fromMemoryOrConverted): files are read in full from then on, on this
    // connection (a network that doesn't pass a player's stream won't for
    // the next track either).
    this.readInFull = false;
    this.stallRetry = null; // the one loaded again after waiting for data too long (see watchStall)
    this.stallLimits = { ...STALL };
    this.learnAgainMs = LEARN_AGAIN_MS; // (as stallLimits: tests make it shorter)
    this.stallLines = null; // debug mode: waits written this minute (see noteStall)
    this.restoredAt = 0;
    this.pendingSeek = null; // seconds, or a function returning seconds (see setPendingSeek)
    this.startingAt = null; // where it was when set, in seconds
    this.loadToken = 0;
    this.loadingQid = null;
    this.loadAutoplay = false;
    this.lastReport = 0;
    this.lastPersist = 0;
    this.persistTimer = null;
    this.persistPending = false;
    this.lastPosState = 0;
    this.lastProgress = 0;
    this.timeQueued = false;
    this.unlocked = false;
    this.switching = false; // ignore the pause event fired while changing tracks
    this.sleepAt = null; // epoch ms when the sleep timer pauses playback
    this.sleepEndOfTrack = false;
    this.sleepTimer = null;
    // Play Together: the session's controls while in one, else null.
    this.remote = null;
    // Casting to a Plex player: its controls (cast.js), else null.
    this.cast = null;
    // For AirPlay and Google Cast through the browser: a temporary token from
    // the server, used in media addresses while they go to another device.
    this.mediaToken = null; // { value, key }: the server's temporary token, for one server and account
    this.useMediaToken = false;
    this.failedQid = null; // a session track this device couldn't play
    this.held = null; // a track waiting for the connection (see holdFor)
    this.driftHold = 0;
    this.aheadOf = null;
    this.preloadFailed = null; // { qid, until }: a next track that failed to load ahead of its turn (see maybePreload)

    this.history = []; // ids of tracks played this session, oldest first (DJ modes avoid repeats)
    // The change to the next track under way: { plan, out, inn } (see nextPlan).
    this.transition = null;
    this.transitionTimer = null;
    this.fadeTimer = null;
    this.spans = new Map(); // track id -> where its music starts and ends, null if unknown
    this.learning = new Set(); // track ids whose spans are being asked for (see learn)
    this.learnAfter = new Map(); // track id -> when its span's asked for again, having failed (performance.now())

    this.decks.forEach((d, i) => this.bind(d, i));
    this.ahead = new Prefetcher(this); // loading ahead (Settings › Playback)
    this.addEventListener('track', () => {
      const t = this.current;
      if (!t || this.history[this.history.length - 1] === t.id) return;
      this.history.push(t.id);
      if (this.history.length > HISTORY_KEPT) this.history.splice(0, this.history.length - HISTORY_KEPT);
    });
    this.applyVolume();
    this.setupMediaSession();
    // (A phone's screen on again, the page back from being frozen, the
    // connection back or changed: see kickStalled. The connection back, or
    // another kind of one, Wi-Fi to mobile data, say: files are tried as
    // they come again, see readInFull. Not as only how fast it is changes,
    // which Chrome says often.)
    document.addEventListener('visibilitychange', () => !document.hidden && this.kickStalled('the page was looked at again'));
    document.addEventListener('resume', () => this.kickStalled('the browser let the page go on again'));
    window.addEventListener('online', () => {
      this.readInFull = false;
      this.kickStalled('the connection came back');
    });
    let connectionType = navigator.connection?.type;
    navigator.connection?.addEventListener?.('change', () => {
      if (navigator.connection.type !== connectionType) {
        connectionType = navigator.connection.type;
        this.readInFull = false;
      }
      this.kickStalled('the connection changed');
    });
    // (Plex hears the track's playback here has stopped, paused too: its
    // dashboard would show it going on a while otherwise.)
    window.addEventListener('pagehide', () => {
      if (this.persistPending) this.persist(true);
      this.savePosition();
      this.saveProgress(true);
      this.endHere(this.current);
    });
    // Another server: what's known of tracks by their ids goes (they're
    // each server's own), and its own queue comes back.
    on('source', ({ serverChanged }) => {
      if (!serverChanged) return;
      this.spans.clear();
      this.learnAfter.clear();
      this.history = [];
      this.restore();
    });
    // Signing out (or switching to someone else in your Plex Home), while
    // the sign-in still works: so too.
    on('signing-out', () => this.endHere(this.current));
    on('signout', () => {
      this.mediaToken = null;
      this.useMediaToken = false;
      this.reset();
    });
    this.quality = app.settings.quality;
    this.qualityLater = false; // a change of Streaming quality waiting for a change of track to finish
    this.loudness = !!app.settings.loudness;
    this.resumeAs = null; // { qid, playback, forced }: a paused track's source, dropped as Streaming quality changed (see qualityChanged)
    on('settings', (s) => {
      if (!s.playbackSpeed && this.speed !== 1) this.setSpeed(1);
      // Its button gone, a sleep timer that's set goes too.
      if (!s.sleepTimer && this.sleepActive) this.setSleep(null);
      if (s.quality !== this.quality) {
        this.quality = s.quality;
        this.qualityChanged();
      }
      if (!!s.loudness !== this.loudness) {
        this.loudness = !!s.loudness;
        for (const d of this.decks) this.levelDeck(d);
      }
      this.setupMediaSession();
      this.updateMediaSession();
    });
    if (app.settings.playbackSpeed) this.speed = Number(app.settings.speed) || 1;
    // What's on the phone changed (the Android app: see downloads.js).
    downloads.addEventListener('change', () => {
      this.downloadsChanged();
      // (The cover the lock screen shows, now on the phone.)
      if (this.current && this.sessionCover(this.current) !== this.sessionArt) this.updateMediaSession();
    });
  }

  // ---------- getters ----------

  get deck() {
    return this.decks[this.active];
  }
  get spare() {
    return this.decks[this.active ^ 1];
  }
  get audio() {
    return this.deck.el;
  }
  get current() {
    return this.queue[this.index] || null;
  }
  get upcoming() {
    return this.queue.slice(this.index + 1);
  }
  // How many tracks are to come (without copying them, as upcoming does).
  get upcomingCount() {
    return Math.max(0, this.queue.length - this.index - 1);
  }
  get time() {
    if (this.cast) return this.cast.time();
    // Waiting for the connection (see holdFor): where it goes on from.
    if (this.held && this.held.qid === this.current?.qid) return this.held.at;
    // Starting part-way (a stream started again, say): there until it's
    // ready to be moved there.
    if (this.startingAt != null && (!this.deck.hasSource() || this.audio.readyState < 1)) return this.startingAt;
    if (!this.deck.hasSource()) return this.restoredAt || 0;
    return this.audio.currentTime || 0;
  }
  get duration() {
    const d = this.cast ? this.cast.duration() : this.audio.duration;
    const length = Number.isFinite(d) && d > 0 ? d : (this.current?.duration || 0) / 1000;
    // A converted stream that stopped short ends where its sound does.
    const end = this.cast ? null : this.deck.endsAt;
    return end != null && end > 0 && end < length ? end : length;
  }
  // Playing through AirPlay or Google Cast (the browser's own picker): the
  // browser sends this element's sound to the device, so playback stays on
  // this one element (no crossfades: the other element isn't connected).
  get routed() {
    return this.deck.el.remote?.state === 'connected';
  }
  get isPlaying() {
    return this.state === 'playing' || this.state === 'loading';
  }
  get isLongForm() {
    return (this.current?.duration || 0) >= LONG_FORM_MS;
  }

  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  // ---------- element events ----------

  bind(deck, i) {
    const el = deck.el;
    const mine = () => i === this.active;
    // (Pauses asked for here are told apart from the browser's own: see
    // 'pause' below.)
    const pause = el.pause.bind(el);
    el.pause = () => {
      if (!el.paused) el.pausedHere = true;
      return pause();
    };
    // (Loading something else drops the 'pause' still to come: so it's
    // forgotten as the audio loads, or plays, again.)
    const forget = () => (el.pausedHere = false);
    el.addEventListener('play', forget);
    el.addEventListener('emptied', forget);
    // (A change of track paused part-way goes on as it plays again: see
    // driveTransition.)
    el.addEventListener('play', () => {
      const tr = this.transition;
      if (tr && !this.fadeTimer && (tr.out === deck || tr.inn === deck)) this.driveTransition();
    });
    // A next track that fails to load ahead of its turn (or as it fades in:
    // the change is called off): it's loaded again when it's due, and not
    // ahead of its turn again for a while (see maybePreload).
    const spareFailed = () => {
      const qid = deck.qid ?? deck.loadingQid;
      if (qid != null) this.preloadFailed = { qid, until: performance.now() + PRELOAD_RETRY_MS };
      if (this.transition?.inn === deck) this.cancelTransition();
      deck.reset();
    };
    deck.onFatal = (data) => (mine() ? this.onStreamError(deck, data) : spareFailed());
    el.addEventListener('playing', () => {
      // (A next track starts playing before it's the current one.)
      if (!deck.played) this.notePlays(deck);
      deck.played = true;
      if (this.rescue && this.rescue.qid === deck.qid) this.rescue.played = true;
      deck.waitingSince = 0;
      if (!mine()) return;
      if (deck.prefetched?.now) this.readInFull = true;
      this.switching = false;
      this.errorsInRow = 0;
      this.noteStall(deck, true);
      this.unwatchStall(deck);
      this.setState('playing');
    });
    el.addEventListener('pause', () => {
      const here = el.pausedHere;
      el.pausedHere = false;
      if (el.ended || this.switching) return;
      const tr = this.transition;
      if (tr) {
        // During a change of track it's paused once both tracks are (and
        // the change waits: see driveTransition).
        if (tr.out.el.paused && tr.inn.el.paused) {
          if (!here) this.noteWhy(this.notHere(el), { warn: true });
          this.holdTransition();
          this.setState('paused');
          this.saveProgress(true);
        }
        return;
      }
      if (!mine()) return;
      if (!here) this.noteWhy(this.notHere(el), { warn: true });
      this.setState('paused');
      this.saveProgress(true);
    });
    el.addEventListener('waiting', () => {
      if (!mine() || this.endReached(deck, 1)) return;
      deck.waitingSince ||= performance.now();
      this.noteStall(deck);
      this.watchStall(deck);
      this.setState('loading');
      // A stream waiting to be started again (see onStreamError) that's
      // run out of what's buffered, or been moved past it: now. One that
      // stopped short of its end, moved back from there: from there.
      if (this.rescueTimer) this.rescueGo?.();
      else if (deck.endsAt != null && !this.rescueOnline) {
        deck.endsAt = null;
        this.onStreamError(deck, { type: 'networkError', details: 'moved back into a stream that had stopped' });
      }
    });
    el.addEventListener('timeupdate', () => mine() && this.onTime());
    el.addEventListener('durationchange', () => mine() && this.queueTime());
    el.addEventListener('loadedmetadata', () => {
      // (A file that's played as it is here: see couldntPlay.)
      if (mine() && !deck.isHls && deck.qid != null) this.asIs = deck.qid;
      if (!mine() || this.pendingSeek == null) return;
      try {
        el.currentTime = valueNow(this.pendingSeek);
      } catch {
        /* not seekable yet */
      }
      this.setPendingSeek(null);
      this.queueTime();
    });
    el.addEventListener('ended', () => mine() && this.onEnded());
    el.addEventListener('error', () => {
      if (!deck.hasSource()) return;
      if (!mine()) spareFailed(); // a failed preload: just load it normally later
      else if (deck.isHls) this.onStreamError(deck, { type: 'mediaError', details: `media error ${el.error?.code ?? ''}`.trim() });
      else this.onError();
    });
  }

  queueTime() {
    if (this.timeQueued) return;
    this.timeQueued = true;
    requestAnimationFrame(() => {
      this.timeQueued = false;
      this.emit('time');
    });
  }

  onTime() {
    if (this.sleepAt && Date.now() >= this.sleepAt) this.fireSleep();
    if (this.endReached(this.deck)) return;
    this.queueTime();
    this.learnSpans();
    this.maybePreload();
    this.planTransition();
    this.followClock();
    if (this.state === 'playing') this.report('playing');
    const now = Date.now();
    if (now - this.lastPersist > SAVE_POSITION_EVERY_MS) {
      this.lastPersist = now;
      this.savePosition();
      this.saveProgress();
    }
    if (now - this.lastPosState > 1000) {
      this.lastPosState = now;
      this.updatePositionState();
    }
  }

  setState(s) {
    if (s === this.state) return;
    // (Not while another device or a Plex player plays: it paused there,
    // and says why there.)
    // A load that wasn't to play ends paused too: from loading, only when
    // something was noted.
    const noted = this.why && performance.now() - this.why.at < 5000 ? this.why : null;
    if (s === 'paused' && (this.state === 'playing' || (this.state === 'loading' && noted)) && debugOn() && !this.cast) {
      const t = this.current;
      debugLog('player', `paused${t ? ` “${t.title}” at ${this.time.toFixed(1)} s` : ''}${this.state === 'loading' ? ' (while loading)' : ''}: ${noted?.text || 'no reason noted'}`, noted?.warn ? 'warn' : 'info');
    }
    if (s === 'paused' || s === 'playing') this.why = null;
    this.state = s;
    const ms = navigator.mediaSession;
    if (ms && s !== 'loading' && app.settings.mediaSession !== false) ms.playbackState = s === 'playing' ? 'playing' : s === 'paused' ? 'paused' : 'none';
    if (s === 'playing' || s === 'paused') this.report(s, this.current, this.time, true);
    this.emit('state');
  }

  // ---------- sources ----------

  // Given to AirPlay and Cast: the server's temporary token, never the account's own.
  setMediaToken(value) {
    this.mediaToken = app.server ? { value, key: tokenKey(app.server) } : null;
  }

  // `playback`: the track's playback, for a converted stream (see playbackId).
  sourceFor(track, forceTranscode, playback) {
    // Another server's, downloaded to the phone (see downloads.js): from
    // there, as it is, always. It's never asked of this server (where it
    // isn't on the phone any more, it isn't found, and it's skipped).
    if (phoneOnly(track)) return { url: phoneUrl(track), hls: false, kbps: null, local: true };
    // Downloaded to the phone (the Android app), and Play downloads says to
    // play it from there now, or the server can't be reached: from there,
    // as it is. (Not to AirPlay or Cast, which play from the server.)
    const local = !forceTranscode && !this.useMediaToken ? localUrl(track) : null;
    if (local) return { url: local, hls: false, kbps: null, local: true };
    const s = app.server;
    const quality = app.settings.quality;
    // On AirPlay or Cast, a temporary token for another server or account
    // isn't used, and neither is the account's own: nothing plays until
    // there's one for this server.
    const token = this.useMediaToken ? (this.mediaToken?.key === tokenKey(s) ? this.mediaToken.value : '') : undefined;
    // A lower quality is asked for: tracks already at it or below (a 128 kbps
    // MP3, say) play as they are; converting them would only use more data.
    const already = quality !== 'original' && !isLossless(track.codec) && track.bitrate > 0 && track.bitrate <= (Number(quality) || 320);
    const direct = (quality === 'original' || already) && !forceTranscode && track.partKey && (!track.codec || canPlayCodec(track.codec));
    if (direct) return { url: s.directUrl(track, token), hls: false, kbps: null };
    const kbps = quality === 'original' ? 320 : Number(quality) || 320;
    return { url: s.transcodeUrl(track, kbps, token, playback), hls: true, kbps };
  }

  // `transcode`: converted whatever Streaming quality says (see
  // Deck.forced); `resume`: the same track again, as the same playback (a
  // stream started again, or the server converting a file that didn't play
  // as it is); `viaMemory`: its file read in full first, and played from
  // memory (it came, but didn't play as it came: see fromMemoryOrConverted);
  // `asStream`: as it comes, even on a connection where files are read in
  // full (one that's more than can be kept: see readInFull).
  async load(index, { autoplay = true, startAt = 0, transcode = false, reportPrev = true, resume = false, viaMemory = false, asStream = false } = {}) {
    this.cancelTransition();
    this.cancelRescue();
    for (const d of this.decks) this.unwatchStall(d);
    this.qualityLater = false; // (it loads as Streaming quality now says)
    if (!resume) {
      this.rescue = null;
      this.drops = null;
      this.phoneTries = null;
      this.fileFails = null;
      this.stallRetry = null;
    }
    const prev = this.current;
    // (A track held while paused, as Streaming quality changed, is played
    // again as the same playback: see qualityChanged.)
    const held = this.heldWhilePaused(prev) ? this.resumeAs : null;
    if (reportPrev) this.endHere(prev);
    this.resumeAs = null;
    this.saveProgress(true);
    // (Only now: a track waiting for the connection was where its hold has
    // it, for the two above: see time.)
    this.cancelHold();
    this.index = index;
    const track = this.current;
    if (!track || !app.server) return this.reset();

    const token = ++this.loadToken;
    // The Android app, just opened, and yet to say what's on the phone: a
    // moment for it to (see whenDownloadsKnown), so a track that's there
    // isn't streamed from the server meanwhile. (Played or paused while it
    // waits: as asked then.)
    if (!downloadsKnown()) {
      this.loadingQid = track.qid;
      this.loadAutoplay = autoplay;
      if (autoplay) this.setState('loading');
      await whenDownloadsKnown();
      if (token !== this.loadToken) return;
      autoplay = this.loadAutoplay;
    }
    const quality = app.settings.quality;
    // Loaded ahead, or kept once played (prefetch.js): from memory, as the
    // playback it was loaded ahead as (or, played again, another). Not to
    // start a track again, which goes back to its stream.
    let pre = !resume && !transcode ? this.ahead.ready(track, this.sourceFor(track, false)) : null;
    const playback =
      (pre && this.ahead.playbackFor(pre)) || (resume && this.deck.qid === track.qid && this.deck.playback) || (resume && held?.qid === track.qid && held.playback) || playbackId();
    // (Read in full first: its file, as it is. So too, on a connection where
    // a file's had to be (see readInFull), but for a long mix, or one more
    // than can be kept, which plays as it comes first, as Load ahead has
    // them: see Prefetcher.canReadInFull.)
    const plain = this.sourceFor(track, false);
    const inFull = viaMemory || (this.readInFull && !asStream && this.ahead.canReadInFull(track) && !this.remote && !this.cast && !this.routed && !plain.hls && !plain.local);
    const memory = inFull && !pre && !transcode;
    let src = memory ? null : pre?.src || this.sourceFor(track, transcode, playback);
    this.transcoding = !!src?.hls;
    this.restoredAt = 0;
    if (!startAt && !this.remote) startAt = this.savedProgress(track);
    this.setPendingSeek(valueNow(startAt) > 0 ? startAt : null);
    this.lastReport = 0;
    this.loadAutoplay = autoplay;
    this.loadingQid = track.qid;
    this.switching = autoplay;
    if (this.failedQid !== track.qid) this.failedQid = null;
    if (this.preloadFailed?.qid === track.qid) this.preloadFailed = null;
    this.setState('loading');
    this.emit('track');
    this.updateMediaSession();
    if (memory) {
      // (The track before goes as this one's read: nothing of it plays on,
      // or moves, meanwhile, and the clock and the length are this one's.)
      this.deck.el.pause();
      this.deck.reset();
      const reading = performance.now();
      try {
        pre = await this.ahead.now(track, playback);
      } catch (err) {
        if (token !== this.loadToken) return;
        this.loadingQid = null;
        debugLog('player', `couldn’t read “${track.title}” in full to play it from memory: ${err?.tooBig ? 'more than can be kept' : err?.message || err?.name}`, 'warn');
        // More than can be kept: read in full as files are on this
        // connection, as it comes instead; one that's come but didn't play
        // as it came, converted (it can't play here otherwise), saying so.
        // The server saying no (see fileComes): a track that won't play
        // here. Not there: a drop.
        // (As it's wanted now: paused, or moved, while it was read.)
        const wanted = { autoplay: this.loadAutoplay, startAt: this.pendingSeek ?? startAt };
        const refusal = fileComes(err?.status);
        if (err?.tooBig && !viaMemory) this.load(this.index, { ...wanted, reportPrev: false, resume: true, asStream: true });
        else if (err?.tooBig) {
          this.emit('converted', { track, kbps: this.sourceFor(track, true).kbps });
          this.load(this.index, { ...wanted, transcode: true, reportPrev: false, resume: true });
        } else if (refusal === 'refused' || refusal === 'gone') {
          // (Only the server's own word, as it answers as itself: a refusal
          // from in between, a proxy's, waits as a drop does.)
          serverAnswers().then((answers) => {
            if (token !== this.loadToken || this.current !== track) return;
            if (answers && !(this.useMediaToken && refusal === 'refused')) this.couldntPlayHere(track, err, { refusal, status: err.status, autoplay: this.loadAutoplay });
            else this.dropped(track, { at: valueNow(wanted.startAt) || 0, ...wanted });
          });
        } else this.dropped(track, { at: valueNow(wanted.startAt) || 0, ...wanted });
        return;
      }
      if (token !== this.loadToken) return;
      src = pre.src;
      debugLog(
        'player',
        `“${track.title}” ${viaMemory ? 'didn’t play as it came, so it was' : 'was'} read in full and plays from memory (${megabytes(pre.bytes)} MB in ${seconds(performance.now() - reading)} s)${viaMemory ? '' : ': files don’t play as they come on this connection'}`,
      );
    }

    const spare = this.spare;
    if (!transcode && !this.routed && spare.qid === track.qid && sameSource(spare, src)) {
      // Already buffered by the preloader: switch decks. Its metadata has
      // loaded already, so a start position is applied here.
      this.deck.el.pause();
      this.deck.reset();
      this.active ^= 1;
      this.deck.loadAhead();
      if (this.pendingSeek != null) {
        if (this.audio.readyState >= 1) {
          try {
            this.audio.currentTime = valueNow(this.pendingSeek);
          } catch {
            /* not seekable yet */
          }
          this.setPendingSeek(null);
        }
      } else if (this.audio.currentTime > SEEK_SLACK) {
        // Waiting where a change of track would have started it: from the top.
        try {
          this.audio.currentTime = 0;
        } catch {
          /* not seekable */
        }
      }
    } else {
      this.deck.el.pause();
      spare.reset();
      // A converted stream played from the top (as Streaming quality has
      // it): kept as it comes in, to play again (Keep played tracks).
      const recording = !pre && !transcode && src.hls && this.startingAt == null ? this.ahead.record(track, src, playback, this.deck) : null;
      try {
        await this.deck.load(src.url, src.hls, { playback, startAt: this.startingAt || 0, kbps: src.kbps, prefetched: pre, recording });
      } catch (err) {
        // (Stopped, as the deck was reset, with no other track loading
        // since: nothing's loading now, either.)
        if (token === this.loadToken) {
          this.loadingQid = null;
          if (err?.name !== 'AbortError') this.onError(err);
        }
        return;
      }
      if (token !== this.loadToken) return;
      this.deck.qid = track.qid;
      this.deck.forced = transcode || false;
    }
    // Loudness levelling: its level before it plays (its details are
    // usually in hand already: Now Playing and smart fades ask for them).
    const levelled = this.levelDeck(this.deck);
    if (this.levelling && this.deck.gains === undefined) {
      await Promise.race([levelled, new Promise((r) => setTimeout(r, LEVEL_WAIT))]);
      if (token !== this.loadToken) return;
    }
    this.loadingQid = null;
    this.applyVolume();
    this.applySpeed();
    this.persist();
    if (this.loadAutoplay) this._play({ loaded: true });
    else this.setState('paused');
    // Streaming quality changed while it loaded: the new way, from here.
    if (app.settings.quality !== quality) this.qualityChanged();
  }

  get fades() {
    return this.remote ? 'off' : app.settings.fades || 'off';
  }

  // Load the next track into the other element a little before it's due.
  maybePreload() {
    if (this.transition || this.repeat === 'one' || this.routed) return;
    if (!app.settings.gapless && this.fades === 'off') return;
    const ni = this.nextIndex();
    if (ni === -1 || !(this.duration > 0)) return;
    const plan = this.nextPlan();
    if ((plan ? plan.at : this.duration) - this.time > PRELOAD_AT) return;
    const next = this.queue[ni];
    const spare = this.spare;
    // (One that failed to just now: not again for a while, or until it's on.)
    if (this.preloadFailed?.qid === next.qid && performance.now() < this.preloadFailed.until) return;
    // Loaded ahead already (prefetch.js), it needs nothing from the network;
    // loading ahead now, it's waited for if it'll be there shortly before
    // it's due.
    const pre = this.ahead.ready(next, this.sourceFor(next, false));
    if (spare.qid === next.qid || spare.loadingQid === next.qid || (!pre && !this.roomToPreload())) return;
    const due = (plan ? plan.at : this.duration) - this.time;
    if (!pre && due > PRELOAD_LAST && this.ahead.waitingFor(next, due - PRELOAD_LAST)) return;
    const playback = (pre && this.ahead.playbackFor(pre)) || playbackId();
    const src = pre?.src || this.sourceFor(next, false, playback);
    // From the top (it may be played from there), as far as where the
    // change of track would start it and some way past. (A converted stream
    // coming in is kept as it comes, to play again: see Prefetcher.record.)
    const ahead = PRELOAD_BUFFER + (plan?.startAt || 0);
    const recording = pre ? null : this.ahead.record(next, src, playback, spare);
    const loading = spare.load(src.url, src.hls, { playback, ahead, kbps: src.kbps, prefetched: pre, recording });
    const gen = spare.gen;
    spare.loadingQid = next.qid;
    // Coming in as it plays: it isn't loaded ahead as well.
    if (!pre) this.ahead.plan();
    loading
      .then(() => {
        if (spare.gen !== gen) return;
        spare.qid = next.qid;
        this.applyVolume();
        this.levelDeck(spare);
      })
      .catch(() => {
        if (spare.gen !== gen) return;
        this.preloadFailed = { qid: next.qid, until: performance.now() + PRELOAD_RETRY_MS };
        spare.reset();
      });
  }

  // Streaming quality changed: the track playing carries on from where it
  // is, the new way (converted as the file doesn't play here, at the new
  // bitrate), and a next track loaded the old way is loaded again when due.
  // During a change of track, once it's done (changing either track then
  // would be heard); paused, once it's played again.
  qualityChanged() {
    if (this.cast) return;
    if (this.transition) {
      this.qualityLater = true;
      return;
    }
    this.qualityLater = false;
    // (A stream that kept dropping is a new one now: see dropped.)
    this.drops = null;
    const ni = this.nextIndex();
    const next = ni === -1 ? null : this.queue[ni];
    const spare = this.spare;
    const preloaded = spare.qid ?? spare.loadingQid;
    if (preloaded != null && next && preloaded === next.qid && !sameSource(spare, this.sourceFor(next, false))) spare.reset();
    const t = this.current;
    const deck = this.deck;
    if (!t || this.routed) return;
    if (!deck.hasSource()) {
      // Paused after an earlier change (see below): it still loads the new way when played.
      if (this.heldWhilePaused(t)) this.transcoding = this.sourceFor(t, this.resumeAs.forced).hls;
      return;
    }
    if (deck.qid !== t.qid) return;
    const forced = deck.forced === true;
    if (sameSource(deck, this.sourceFor(t, forced))) return;
    const at = this.time;
    const playing = this.isPlaying && !deck.el.paused;
    if (!playing && !this.remote) {
      // Paused: it loads the new way when played, from where it is, as the
      // same playback (still converted, if the file doesn't play here).
      // Nothing is fetched meanwhile, or shown to your other devices as
      // playing.
      this.savePosition();
      this.saveProgress(true);
      this.cancelRescue();
      this.setPendingSeek(null);
      this.resumeAs = { qid: t.qid, playback: deck.playback, forced };
      deck.reset();
      this.restoredAt = at;
      this.transcoding = this.sourceFor(t, forced).hls;
      this.queueTime();
      return;
    }
    this.load(this.index, {
      autoplay: playing,
      startAt: this.restartAt(t, at),
      transcode: forced,
      reportPrev: false,
      resume: true,
    });
  }

  // What's on the phone changed (the Android app: downloads.js), or Play
  // downloads did: the track playing, if it's coming from the server and
  // is on the phone now, plays from the phone from where it is (paused, it
  // does once it's played again: nothing more's fetched for it meanwhile),
  // as one waiting for the connection does at once (see fromPhoneInstead);
  // a next track loaded the other way is loaded again when it's due; and
  // loading ahead looks again. (One playing from the phone carries on from
  // there, whatever's changed: it's there already.)
  downloadsChanged() {
    if (this.cast || this.remote || this.routed || this.useMediaToken) return;
    const ni = this.nextIndex();
    const next = ni === -1 ? null : this.queue[ni];
    const spare = this.spare;
    const preloaded = spare.qid ?? spare.loadingQid;
    if (!this.transition && preloaded != null && next && preloaded === next.qid && !sameSource(spare, this.sourceFor(next, false))) spare.reset();
    this.ahead.plan();
    if (this.held && this.fromPhoneInstead(this.held)) return;
    const t = this.current;
    const deck = this.deck;
    if (!t || this.transition || this.loadingQid != null || deck.qid !== t.qid || !deck.hasSource() || deck.local || deck.forced) return;
    if (!this.sourceFor(t, false).local) return;
    const at = this.time;
    const playing = this.isPlaying && !deck.el.paused;
    debugLog('downloads', `“${t.title}” is on the phone: it plays from there${playing ? ` now, from ${at.toFixed(1)} s` : ' once it’s played again'}`);
    if (!playing) {
      this.savePosition();
      this.saveProgress(true);
      this.cancelRescue();
      this.setPendingSeek(null);
      this.resumeAs = { qid: t.qid, playback: deck.playback, forced: false };
      deck.reset();
      this.restoredAt = at;
      this.transcoding = false;
      this.queueTime();
      return;
    }
    this.load(this.index, { autoplay: true, startAt: this.restartAt(t, at), reportPrev: false, resume: true });
  }

  // Where `track`, loaded again, starts: at `at`, or in a Play Together
  // session, where the session's clock has got to by then (if it's playing).
  restartAt(track, at) {
    return this.remote ? () => this.remote?.expectedTime(track.sid) ?? at : at;
  }

  // Debug mode: how long playback waited for data part-way through a track
  // (`over`: it plays again), however short (a stutter can be a tenth of a
  // second), how the track plays, how much was buffered, and what else was
  // loading as it started to wait. At most STALL_LINES waits a minute are
  // written, saying how many weren't (a connection that keeps it waiting
  // would fill the log).
  noteStall(deck, over = false) {
    if (!debugOn()) return;
    const el = deck.el;
    if (!over) {
      if (deck.played && !deck.stall) {
        const t = el.currentTime;
        deck.stall = { since: performance.now(), t, ahead: bufferedEnd(el, t) - t, moved: el.seeking, meanwhile: this.loadingMeanwhile() };
      }
      return;
    }
    const s = deck.stall;
    deck.stall = null;
    const now = performance.now();
    if (!s || now - s.since < STALL_NOTED_S * 1000) return;
    let lines = this.stallLines;
    if (!lines || now - lines.since >= 60000) lines = this.stallLines = { since: now, n: 0, left: lines?.left || 0 };
    if (lines.n >= STALL_LINES) {
      lines.left += 1;
      return;
    }
    lines.n += 1;
    const left = lines.left ? `; ${lines.left} more waits before this one weren’t written` : '';
    lines.left = 0;
    debugLog(
      'player',
      `waited ${seconds(now - s.since)} s for “${this.current?.title}” at ${s.t.toFixed(1)} s of ${this.duration.toFixed(1)}${s.moved ? ', moved to there' : ''} (${this.howItPlays(deck)}, ${s.ahead.toFixed(1)} s buffered, ${s.meanwhile}${left})`,
    );
  }

  // Debug mode: how a deck's track plays, from memory (loaded ahead, kept,
  // or read in full: see prefetch.js) or as it comes from the server; its
  // file, or converted.
  howItPlays(deck) {
    const e = deck.prefetched;
    const from = e ? `from memory${e.now ? ', read in full' : ''}, ${megabytes(e.bytes)} MB` : 'as it comes from the server';
    return deck.isHls ? `converted${deck.kbps ? ` to ${deck.kbps} kbps` : ''}, ${from}` : from;
  }

  // Debug mode: what else is loading, besides the track playing: the next
  // track coming in as it will play, and what Load ahead is reading.
  loadingMeanwhile() {
    const spare = this.spare;
    const also = [];
    if (spare.hasSource() && !spare.prefetched) also.push('the next track coming in');
    const busy = this.ahead.busy;
    if (busy) also.push(`Load ahead reading “${busy.track?.title}”${busy.keep ? ' to keep' : ''}`);
    return also.length ? also.join(' and ') : 'nothing else loading';
  }

  // Debug mode: how each track plays, as it starts (or starts again, loaded
  // again part-way). One read in full was said as it was (see load).
  notePlays(deck) {
    if (!debugOn() || deck.prefetched?.now) return;
    const qid = deck.qid ?? deck.loadingQid;
    const track = qid == null ? null : this.queue.find((t) => t.qid === qid);
    const t = deck.el.currentTime;
    if (track) debugLog('player', `“${track.title}” starts playing${t >= 1 ? ` at ${t.toFixed(1)} s` : ''}: ${this.howItPlays(deck)}`);
  }

  // An original file waiting for data: said once it's waited a while (debug
  // mode), and if nothing more has come in after a longer while, it's loaded
  // again from where it got to, and again as long as it waits, a longer
  // while each time (STALL_AGAIN). Converted streams have their own (see
  // onStreamError).
  watchStall(deck) {
    this.unwatchStall(deck);
    const el = deck.el;
    const qid = deck.qid;
    const gen = deck.gen;
    const t0 = el.currentTime;
    const got = bufferedEnd(el, t0);
    // (Still this load of this track, waiting: not one loaded since, the
    // same track again, say. During a change of track: see stallFade.)
    const stillHere = () => deck.gen === gen && deck.qid === qid && this.deck === deck && this.state === 'loading' && !el.paused;
    const waiting = () => stillHere() && !this.transition;
    deck.stallSay = setTimeout(() => {
      if (!stillHere()) return;
      debugLog(
        'player',
        `still waiting for data for “${this.current?.title}” at ${el.currentTime.toFixed(1)} s, after ${this.stallLimits.say / 1000} s (${deck.isHls ? 'converted' : 'original file'}, buffered to ${bufferedEnd(el, el.currentTime).toFixed(1)} s, network ${el.networkState}, ready ${el.readyState})`,
        'warn',
      );
    }, this.stallLimits.say);
    // Fading out as the next track fades in: the fade (timed by this one)
    // would wait with it, so it's done with, and the next one plays on.
    deck.stallFade = setTimeout(() => {
      if (!stillHere() || this.transition?.out !== deck) return;
      debugLog('player', `“${this.current?.title}” stopped coming as it faded out: on to the next track`, 'warn');
      this.finishTransition();
      const now = this.deck.el;
      if (!now.paused && now.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) this.setState('playing');
    }, this.stallLimits.fade);
    if (deck.isHls) return;
    const tries = this.stallRetry?.qid === qid ? this.stallRetry.n : 0;
    const after = this.stallLimits.reload * STALL_AGAIN ** Math.min(tries, Math.log(STALL_LONGEST) / Math.log(STALL_AGAIN));
    deck.stallReload = setTimeout(() => {
      // Offline: watched again once it's back.
      if (navigator.onLine === false) return waiting() && window.addEventListener('online', () => waiting() && this.watchStall(deck), { once: true });
      if (bufferedEnd(el, el.currentTime) > got + 0.5) return waiting() && this.watchStall(deck); // something came in: wait again
      this.reloadStalled(deck, `nothing more of it came in for ${Math.round(after / 1000)} s`);
    }, after);
  }

  // A track waiting for data, loaded again from where it got to (see
  // watchStall), if it's still this load of it, still waiting.
  reloadStalled(deck, why) {
    const track = this.current;
    const el = deck.el;
    if (!track || deck !== this.deck || deck.qid !== track.qid || this.state !== 'loading' || el.paused || this.transition || deck.isHls) return false;
    const n = (this.stallRetry?.qid === track.qid ? this.stallRetry.n : 0) + 1;
    this.stallRetry = { qid: track.qid, n };
    const at = el.currentTime;
    debugLog('player', `“${track.title}” waited for data (${why}): loading the file again from ${at.toFixed(1)} s (${n === 1 ? 'the first time' : `${n} times now`})`, 'warn');
    // (In a Play Together session, from where the session has got to.)
    this.load(this.index, { startAt: this.restartAt(track, at), reportPrev: false, resume: true });
    return true;
  }

  // The page looked at again, or the connection back, or another one (a
  // phone whose screen was off, say: the browser may have been held back
  // meanwhile): a track that's waited a while for data is loaded again now,
  // rather than when its watch says (which a page in the background may not
  // have kept to).
  kickStalled(why) {
    const deck = this.deck;
    if (deck.waitingSince && performance.now() - deck.waitingSince >= STALL_KICK) this.reloadStalled(deck, why);
  }

  unwatchStall(deck) {
    clearTimeout(deck.stallSay);
    clearTimeout(deck.stallReload);
    clearTimeout(deck.stallFade);
    deck.stallSay = deck.stallReload = deck.stallFade = 0;
  }

  // Whether the next track can start loading without taking what this one
  // still needs: this one has loaded to its end, or has PRELOAD_AHEAD
  // seconds buffered (playing a file as it is, with the browser no longer
  // fetching it: it has what it wants for now).
  roomToPreload() {
    const el = this.audio;
    const t = el.currentTime || 0;
    const ahead = bufferedEnd(el, t) - t;
    const left = this.duration - t;
    if (ahead >= left - 0.5) return true;
    if (this.deck.isHls) return ahead >= Math.min(PRELOAD_AHEAD, left);
    return ahead >= PRELOAD_AHEAD && el.networkState !== HTMLMediaElement.NETWORK_LOADING;
  }

  // Whether loading ahead (prefetch.js) can use the connection now: the
  // track playing has what it needs (it plays from memory, or has loaded to
  // its end, or, a file, as far as the browser wants for now), and the next
  // one isn't coming from the network.
  roomToFetch() {
    if (this.cast || this.routed || !this.deck.hasSource() || this.state === 'loading' || this.loadingQid != null) return false;
    const spare = this.spare;
    if (spare.loadingQid != null && !spare.prefetched) return false;
    if (this.aheadUnlimited()) return true;
    const el = this.audio;
    const t = el.currentTime || 0;
    return !this.deck.isHls && bufferedEnd(el, t) - t >= PRELOAD_AHEAD && el.networkState !== HTMLMediaElement.NETWORK_LOADING;
  }

  // Whether the track playing has all it'll need from the network (it plays
  // from memory, or has loaded to its end): loading ahead goes as fast as
  // the connection allows then. (Before, it's held back: see prefetch.js.)
  aheadUnlimited() {
    if (this.deck.prefetched) return true;
    const el = this.audio;
    const t = el.currentTime || 0;
    return this.duration > 0 && bufferedEnd(el, t) - t >= this.duration - t - 0.5;
  }

  // The track playing's bitrate (kbps) as it comes in: its converted
  // stream's, or its file's (a CD's, if Plex doesn't say).
  playingBitrate() {
    if (this.deck.isHls) return this.deck.kbps || 320;
    return Number(this.current?.bitrate) || 1411;
  }

  // ---------- loudness levelling ----------

  // On, where the browser lets a page set the volume (not iPhone or iPad).
  get levelling() {
    return this.loudness && canFade;
  }

  // An album played in order (the track before or after this one follows
  // on, on the same album): its album's gain, which keeps the album's own
  // ups and downs from track to track.
  albumOrder(i) {
    const t = this.queue[i];
    return !!t && (followsOnAlbum(this.queue[i - 1], t) || followsOnAlbum(t, this.queue[i + 1]));
  }

  setLevel(deck, gains, useAlbum) {
    deck.gains = gains;
    deck.useAlbum = useAlbum;
    deck.level = this.levelling ? levelFor(gains, useAlbum) : 1;
    this.applyVolume();
  }

  // A deck's level, for the track it has (its gains asked for if need be).
  async levelDeck(deck) {
    const qid = deck.qid ?? deck.loadingQid;
    const i = qid == null ? -1 : this.queue.findIndex((t) => t.qid === qid);
    if (i === -1) return;
    const useAlbum = this.albumOrder(i);
    if (!this.levelling || deck.gains !== undefined) {
      this.setLevel(deck, deck.gains, useAlbum);
      return;
    }
    const gains = await gainsOf(this.queue[i]).catch(() => null);
    if ((deck.qid ?? deck.loadingQid) === qid && deck.gains === undefined) this.setLevel(deck, gains, useAlbum);
  }

  // ---------- transitions ----------
  // How the next track takes over, worked out afresh as the end nears:
  //   gapless  it starts as this one ends (albums, or with Crossfade off;
  //            with "smart", a track that plays out: one that's loud to
  //            the last, or never goes quiet enough, or whose ending isn't
  //            known)
  //   fade     it fades in as this one fades out: with "always", over
  //            Crossfade length at the very end; with "smart", over a quiet
  //            ending, from where this one's gone quiet enough (Quiet
  //            endings), within its music's last 30 seconds, for as long as
  //            the ending takes to die away (transitions.js quietChange)
  //   cut      straight on where the music ends: for browsers that can't
  //            fade (Safari on iPhone and iPad), and with "smart", where a
  //            track that plays out has silence after it ("smart" skips
  //            the silence after a track's music, and before the next one's)
  // The next track becomes the current one once the change is done, so its
  // clock then shows how much of it has played already.
  // Returns { ni, next, kind, at, fade, startAt, why } or null; `at` is when
  // the change starts (seconds into this track), `fade` how long it takes,
  // `startAt` where the next track starts, `why` what it went by (for the
  // log in debug mode: see beginTransition). `from`: where this track is,
  // as the change is begun (see beginTransition): Smart's fade over a quiet
  // ending that's due already starts there.
  nextPlan(from = 0) {
    if (this.remote || this.routed || this.repeat === 'one' || this.sleepEndOfTrack) return null;
    const cur = this.current;
    const ni = this.nextIndex();
    const d = this.duration;
    if (!cur || ni === -1 || !(d > 0)) return null;
    const next = this.queue[ni];
    const mode = this.fades;
    // Where the browser can't play two tracks at once reliably (it can't
    // fade either), the next one starts as the current one is stopped.
    const gapless = (why) => (app.settings.gapless ? { ni, next, kind: canFade ? 'gapless' : 'cut', at: Math.max(0, d - GAPLESS_LEAD), startAt: 0, why } : null);
    if (mode === 'off') return gapless('off');
    if (mode === 'smart' && followsOnAlbum(cur, next)) return gapless('album');
    let end = d;
    let startAt = 0;
    let ending = null; // how this track ends, for "smart" (see transitions.js audibleSpan)
    if (mode === 'smart') {
      ending = this.spans.get(cur.id) || null;
      const b = this.spans.get(next.id);
      if (ending) end = Math.min(d, ending.end);
      if (b && b.start <= MAX_SKIP_IN) startAt = b.start;
    }
    // Straight on where this one's music ends, from where the next one's
    // starts: the silence in between is skipped. (With nothing to skip
    // after it, the next starts as it ends, from where its own music starts.)
    const straight = (why) => {
      if (end < d - 1) return { ni, next, kind: 'cut', at: end, startAt, why };
      if (!startAt) return gapless(why);
      return canFade ? { ni, next, kind: 'gapless', at: Math.max(0, d - GAPLESS_LEAD), startAt, why } : { ni, next, kind: 'cut', at: end, startAt, why };
    };
    const quietKind = app.settings.quietEndings ?? 'quiet';
    // Without a fade, a quiet ending plays out: cutting it off part-way
    // would be heard.
    if (!canFade) return straight('no-fade');
    const nextLen = (next.duration || 0) / 1000 || Infinity;
    if (mode === 'smart') {
      // "Smart" goes by how each track ends (its loudness analysis, from the
      // server or kept here: see loudness.js). Where it goes quiet enough
      // (Quiet endings) and stays so to the end of its music, the next one
      // fades in from there as this one fades out, for as long as the
      // ending takes to die away (see transitions.js quietChange). A track
      // that's loud to the last (a song that ends with a bang), or doesn't
      // go quiet enough before its music ends, or whose ending isn't known,
      // plays out, and the next starts straight after, with no fade. (Where
      // the fade's due already, as the ending's known only now, the next
      // track's only now loaded, or this one's moved into its ending, it
      // starts from where this one is.)
      const change = quietChange(ending, quietKind, { end, from, nextLen });
      if (!change) return straight(!ending ? 'unknown' : ending.cold ? 'cold' : quietKind === 'off' ? 'never' : 'loud');
      return { ni, next, kind: 'fade', at: change.at, fade: change.fade, startAt, why: 'quiet' };
    }
    // "Always": the next fades in as this one fades out, over Crossfade
    // length, at the very end.
    const fade = Math.max(0.5, Math.min(Number(app.settings.fadeLength) || 5, end / 3, nextLen / 3));
    return { ni, next, kind: 'fade', at: Math.max(0, end - fade), fade, startAt, why: 'always' };
  }

  // Where the music starts and ends in the current track and the next one
  // (for "smart" crossfades), from the server's loudness analysis.
  learnSpans() {
    if (this.fades !== 'smart') return;
    this.learn(this.current);
    if (this.duration - this.time < 60) {
      const ni = this.nextIndex();
      if (ni !== -1) this.learn(this.queue[ni]);
    }
  }

  // (Known now: kept as the most recently known, SPANS_KEPT of them.)
  knowSpan(id, span) {
    this.spans.delete(id);
    this.spans.set(id, span);
    this.learnAfter.delete(id);
    while (this.spans.size > SPANS_KEPT) this.spans.delete(this.spans.keys().next().value);
  }

  // A track's span: kept on this device already (loudness.js: a downloaded
  // track's are, with no connection), else asked of the server, once at a
  // time, and asked again a little later where that fails (rather than
  // never: the track would play out). One read an older way, or long ago,
  // is used where the server can't be asked, and read again where it can.
  async learn(track) {
    const id = track?.id;
    if (!id || this.spans.has(id) || this.learning.has(id)) return;
    const kept = keptLoudness(track);
    const away = phoneOnly(track) || !app.server || connection.lost;
    if (kept && kept.span !== undefined && (!kept.stale || away)) return this.knowSpan(id, kept.span);
    if (away || performance.now() < (this.learnAfter.get(id) || 0)) return;
    const server = app.source?.serverId;
    this.learning.add(id);
    try {
      const got = await learnLoudness(track);
      // (Not for another server, chosen meanwhile: its track of that id is another.)
      if (got && app.source?.serverId === server) this.knowSpan(id, got.span);
    } catch {
      if (app.source?.serverId !== server) return;
      if (kept?.span !== undefined) this.knowSpan(id, kept.span);
      else this.learnAfter.set(id, performance.now() + this.learnAgainMs);
    } finally {
      this.learning.delete(id);
    }
  }

  // Called as the track plays: when the change is less than a second or so
  // away, time it precisely (time updates only come a few times a second).
  planTransition() {
    if (this.transition || this.transitionTimer || this.state !== 'playing' || this.switching) return;
    const plan = this.nextPlan();
    if (!plan || this.spare.qid !== plan.next.qid) return;
    const wait = (plan.at - this.audio.currentTime) / (this.audio.playbackRate || 1);
    if (wait > 1.2) return;
    this.transitionTimer = setTimeout(() => {
      this.transitionTimer = null;
      this.beginTransition();
    }, Math.max(0, wait * 1000));
  }

  beginTransition() {
    const out = this.deck;
    const inn = this.spare;
    const now = out.el.currentTime;
    const plan = this.nextPlan(now);
    if (!plan || this.transition || this.state !== 'playing' || inn.qid !== plan.next.qid || !inn.hasSource()) return;
    if (plan.at - now > 0.25) return; // not yet (it moved): planned again on the next time update
    const ready = canSound(inn.el) && Math.abs((inn.el.currentTime || 0) - plan.startAt) <= SEEK_SLACK;
    if (debugOn()) debugLog('player', `“${this.current?.title}” to “${plan.next.title}” at ${now.toFixed(1)} s: ${planText(plan)}`);
    if (plan.kind === 'cut' || (plan.kind === 'fade' && now >= plan.at + plan.fade && ready)) {
      this.switchToSpare(plan.ni, { startAt: plan.startAt });
      return;
    }
    // `from` and `p`: the fade's timing (see stepFade), and how far it's got.
    this.transition = { plan, out, inn, from: null, p: 0 };
    try {
      if (Math.abs((inn.el.currentTime || 0) - plan.startAt) > SEEK_SLACK) inn.el.currentTime = plan.startAt;
    } catch {
      /* not seekable: it starts from the top */
    }
    inn.gain = plan.kind === 'fade' ? 0 : 1;
    this.applyVolume();
    this.applySpeed();
    inn.el.play()?.catch(() => this.transition?.inn === inn && this.cancelTransition());
    this.driveTransition();
  }

  // What moves the change under way on: a fade's steps; for a gapless
  // change, which the current track's end completes (onEnded), a guard in
  // case its end never comes. Stopped while both tracks are paused (see
  // holdTransition), and started again as either plays (see bind).
  driveTransition() {
    const tr = this.transition;
    this.holdTransition();
    if (!tr) return;
    if (tr.plan.kind === 'fade') {
      // (The first step at once: it may finish the change, and its timer with it.)
      this.fadeTimer = setInterval(() => this.stepFade(), FADE_STEP_MS);
      this.stepFade();
    } else {
      const left = (this.duration - tr.out.el.currentTime) / (tr.out.el.playbackRate || 1);
      this.fadeTimer = setTimeout(() => !this.transition?.out.el.paused && this.finishTransition(), (left + GAPLESS_GUARD) * 1000);
    }
  }

  holdTransition() {
    clearInterval(this.fadeTimer);
    this.fadeTimer = null;
  }

  // Equal-power crossfade, driven by how far the outgoing track has played
  // (so pausing pauses the fade, and the playback speed is allowed for).
  // It goes on only while the next track sounds: until it does, or while
  // it waits for data part-way (its stream still on its way, on a slow
  // connection), the fade holds where it's got to (this one at full
  // volume, before it starts), and then fits into what's left before this
  // one's music ends.
  stepFade() {
    const tr = this.transition;
    if (!tr || tr.out.el.paused) return;
    if (tr.out.el.ended) {
      this.finishTransition();
      return;
    }
    const now = tr.out.el.currentTime;
    const end = tr.plan.at + tr.plan.fade;
    if (tr.inn.el.paused || !canSound(tr.inn.el)) {
      tr.from = null; // worked out again when it sounds
      return;
    }
    if (tr.from == null) {
      // Timed so that it's `p` of the way through now, and done at `end`.
      const t = Math.max(now, tr.plan.at);
      tr.from = (t - tr.p * end) / (1 - tr.p);
    }
    const p = end > tr.from ? (now - tr.from) / (end - tr.from) : 1;
    if (p >= 1) {
      this.finishTransition();
      return;
    }
    const x = Math.max(0, Math.min(1, p));
    tr.p = x;
    tr.out.gain = Math.cos((x * Math.PI) / 2);
    tr.inn.gain = Math.sin((x * Math.PI) / 2);
    this.applyVolume();
  }

  finishTransition() {
    const tr = this.transition;
    if (!tr) return;
    clearInterval(this.fadeTimer);
    this.fadeTimer = null;
    this.transition = null;
    // Found again: the queue may have moved (a track before it removed).
    const ni = this.queue.indexOf(tr.plan.next);
    this.switchToSpare(ni >= 0 ? ni : tr.plan.ni);
  }

  // Call off a change under way: the next track goes back to waiting where
  // it would start, and the current one plays on at full volume.
  cancelTransition() {
    clearTimeout(this.transitionTimer);
    this.transitionTimer = null;
    const tr = this.transition;
    if (!tr) return;
    clearInterval(this.fadeTimer);
    this.fadeTimer = null;
    this.transition = null;
    tr.inn.el.pause();
    try {
      tr.inn.el.currentTime = tr.plan.startAt || 0;
    } catch {
      /* not seekable */
    }
    tr.out.gain = 1;
    tr.inn.gain = 1;
    this.applyVolume();
    // Streaming quality changed during it: now, once what called it off is
    // done (see qualityChanged).
    if (this.qualityLater) queueMicrotask(() => this.qualityLater && !this.transition && this.qualityChanged());
  }

  // After the queue changes: a change to a track that's no longer next is
  // called off.
  queueChanged() {
    const tr = this.transition;
    if (!tr) return;
    const ni = this.nextIndex();
    if (ni === -1 || this.queue[ni].qid !== tr.plan.next.qid) this.cancelTransition();
  }

  // The other element (with the next track loaded, and perhaps playing)
  // becomes the current one.
  switchToSpare(ni, { reported = false, startAt = null } = {}) {
    this.cancelRescue();
    this.rescue = null;
    this.setPendingSeek(null); // (the next track starts where `startAt` says)
    const prev = this.current;
    if (!reported) {
      this.clearProgress(prev);
      this.report('stopped', prev, this.duration, true);
    }
    const old = this.deck;
    this.active ^= 1;
    this.index = ni;
    const deck = this.deck;
    deck.gain = 1;
    deck.loadAhead();
    this.transcoding = deck.isHls;
    this.lastReport = 0;
    if (startAt != null && deck.el.paused) {
      try {
        if (Math.abs(deck.el.currentTime - startAt) > SEEK_SLACK) deck.el.currentTime = startAt;
      } catch {
        /* not seekable */
      }
    }
    old.el.pause();
    old.reset();
    this.applyVolume();
    this.applySpeed();
    if (deck.el.paused) this.audio.play()?.catch((err) => this.onPlayError(err));
    // Waiting for data already (it says when it plays: see bind).
    else if (deck.el.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) this.setState('loading');
    this.emit('track');
    this.updateMediaSession();
    this.persist();
    // Streaming quality changed during the change of track: now.
    if (this.qualityLater) this.qualityChanged();
  }

  // ---------- transport ----------
  // Public methods are what buttons, keys and the lock screen call. In a
  // Play Together session they go to the session; the _underscored ones
  // act on this device only.

  play(why = 'the app') {
    if (this.remote) return this.remote.play();
    if (this.cast) return this.cast.play();
    this.noteWhy(why, { play: true });
    this._play();
  }

  // (`loaded`: as a track's just been loaded to play, not asked for.)
  _play({ loaded = false } = {}) {
    if (!this.current || this.cast) return;
    this.unlock();
    // (Waiting for the connection: tried again now, playing once it's back.)
    if (this.held?.qid === this.current.qid) {
      this.loadAutoplay = true;
      this.setState('loading');
      this.held.again();
      return;
    }
    // (Still loading, read in full first, say, or waiting for its loudness:
    // it plays once it's loaded, not loaded again.)
    if (this.loadingQid === this.current.qid) {
      this.loadAutoplay = true;
      this.switching = true;
      this.setState('loading');
      return;
    }
    if (!this.deck.hasSource()) {
      const held = this.heldWhilePaused(this.current) ? this.resumeAs : null;
      this.load(this.index, { startAt: this.restoredAt || 0, reportPrev: false, transcode: held?.forced || false, resume: !!held });
      return;
    }
    // (One that couldn't be played, three in a row, say: tried again, where
    // it got to, now that it's asked for. Not as it's just been loaded.)
    if (!loaded && this.audio.error) {
      this.load(this.index, { startAt: this.time || 0, reportPrev: false, resume: true });
      return;
    }
    this.transition?.inn.el.play()?.catch(() => {});
    this.audio.play()?.catch((err) => this.onPlayError(err));
  }

  // `why`: who asked, for the log in debug mode ("the space bar", "a pause
  // from Dan's phone"). In a Play Together session this device pauses too.
  pause(why = 'the app') {
    this.noteWhy(why);
    if (this.remote) return this.remote.pause();
    if (this.cast) return this.cast.pause();
    this._pause();
  }

  _pause() {
    if (this.cast) return;
    this.switching = false;
    this.loadAutoplay = false;
    clearTimeout(this.transitionTimer);
    this.transitionTimer = null;
    this.audio.pause();
    if (this.transition) {
      // Both tracks pause, and the fade carries on from here (once played
      // again: see driveTransition).
      this.transition.inn.el.pause();
      this.holdTransition();
      this.setState('paused');
      this.saveProgress(true);
    }
    if (this.state === 'loading') this.setState('paused');
  }

  toggle(why = 'the play/pause button') {
    this.noteWhy(why, { play: !this.isPlaying });
    if (this.remote) return this.remote.toggle();
    if (this.cast) return this.isPlaying ? this.cast.pause() : this.cast.play();
    if (this.isPlaying) this._pause();
    else this._play();
  }

  // Debug mode: why it's about to pause (logged as it does: see setState),
  // or start playing (logged now). `warn`: not something asked for.
  noteWhy(text, { play = false, warn = false } = {}) {
    if (!debugOn()) return;
    if (play) debugLog('player', `play: ${text}`);
    else this.why = { text, warn, at: performance.now() };
  }

  // A pause of the audio this app didn't ask for: the browser's own, or the
  // system's (its media controls, with Media keys and lock screen off here).
  notHere(el) {
    let buffered = 0;
    try {
      buffered = el.buffered.length ? el.buffered.end(el.buffered.length - 1) : 0;
    } catch {
      /* none */
    }
    const about = [
      document.hidden ? 'the page in the background' : 'the page in view',
      navigator.onLine === false ? 'offline' : '',
      `buffered to ${buffered.toFixed(1)} s`,
      el.error ? `media error ${el.error.code}` : '',
      app.settings.mediaSession === false ? 'Media keys and lock screen off' : '',
    ].filter(Boolean);
    return `the browser or the system, not this app (${about.join(', ')})`;
  }

  seek(sec) {
    if (this.remote) return this.remote.seek(sec);
    if (this.cast) return this.cast.seek(sec);
    this._seek(sec);
  }

  skipBy(sec) {
    this.seek(Math.max(0, this.time + sec));
  }

  _seek(sec, report = true) {
    if (!this.current) return;
    this.cancelTransition();
    const d = this.duration;
    const t = Math.max(0, Math.min(sec, d ? d - 0.25 : sec));
    // (Waiting for the connection: from there once it's back.)
    if (this.held?.qid === this.current.qid) {
      this.held.at = t;
      this.restoredAt = t;
      this.queueTime();
      return;
    }
    if (!this.deck.hasSource()) {
      this.restoredAt = t;
    } else {
      try {
        this.audio.currentTime = t;
      } catch {
        /* not seekable */
      }
    }
    // Still loading, to start part-way, or not yet where it can be moved
    // (read in full first, say): it starts here instead.
    if (this.pendingSeek != null || (this.loadingQid === this.current.qid && this.audio.readyState < HTMLMediaElement.HAVE_METADATA)) this.setPendingSeek(t);
    this.queueTime();
    this.updatePositionState();
    if (report) this.report(this.isPlaying ? 'playing' : 'paused', this.current, t, true);
  }

  // Where the track that's loading starts (seconds, or a function returning
  // them, as a Play Together session's clock), applied once it's loaded;
  // null: from the top. Meanwhile the clock shows where it starts.
  setPendingSeek(v) {
    this.pendingSeek = v;
    this.startingAt = v == null ? null : Number(valueNow(v)) || 0;
  }

  nextIndex() {
    const i = this.index + 1;
    if (i < this.queue.length) return i;
    if (this.repeat === 'all' && this.queue.length && !this.remote) return 0;
    return -1;
  }

  next() {
    if (this.remote) return this.remote.command({ type: 'next' });
    if (this.cast) return this.cast.next();
    if (this.transition) return this.finishTransition(); // already on its way: straight there
    const ni = this.nextIndex();
    if (ni !== -1) this.load(ni);
  }

  prev() {
    if (this.remote) return this.remote.command({ type: 'prev' });
    if (this.cast) return this.cast.prev();
    this.cancelTransition();
    if (this.time > 3 || this.index <= 0) this._seek(0);
    else this.load(this.index - 1);
  }

  onEnded() {
    if (this.transition) {
      this.finishTransition();
      return;
    }
    const track = this.current;
    this.clearProgress(track);
    if (this.remote) {
      // Tell the session, and carry on with the next track straight away
      // (it's usually buffered) rather than waiting to hear back.
      this.report('stopped', track, this.duration, true);
      this.remote.ended(track);
      if (this.index + 1 < this.queue.length) {
        this.aheadOf = { sid: track.sid, until: performance.now() + AHEAD_OF_SESSION_MS };
        this.load(this.index + 1, { reportPrev: false });
      } else {
        this.noteWhy('the end of the Play Together queue');
        this.setState('paused');
      }
      return;
    }
    if (this.sleepEndOfTrack) {
      // Sleep timer set to "end of this track": stop here, ready at the next one.
      this.noteWhy('the sleep timer, at the end of the track');
      this.report('stopped', track, this.duration, true);
      this.sleepEndOfTrack = false;
      const ni = this.nextIndex();
      if (ni !== -1) this.load(ni, { autoplay: false, reportPrev: false });
      else this.setState('paused');
      this.emit('sleep');
      return;
    }
    if (this.repeat === 'one') {
      this.report('stopped', track, this.duration, true);
      this.rescue = null;
      this.audio.currentTime = 0;
      this._play();
      return;
    }
    this.report('stopped', track, this.duration, true);
    const ni = this.nextIndex();
    if (ni === -1) {
      this.noteWhy('the end of the queue');
      this.setState('paused');
      this.deck.reset();
      this.restoredAt = 0;
      this.emit('time');
      return;
    }
    // The next track is usually loaded already (a change that didn't get
    // to start, e.g. while the page was busy): straight on to it.
    if (this.spare.qid === this.queue[ni].qid) this.switchToSpare(ni, { reported: true });
    else this.load(ni, { reportPrev: false });
  }

  onPlayError(err) {
    this.switching = false;
    if (err?.name === 'NotAllowedError') {
      // (Said with the pause line as it pauses, or alone when it was paused.)
      const refused = `the browser wouldn’t start the sound${this.current ? ` of “${this.current.title}”` : ''} without a tap (NotAllowedError)`;
      if (this.state === 'playing' || this.state === 'loading') this.noteWhy(refused, { warn: true });
      else debugLog('player', refused, 'warn');
      this.setState('paused');
      // The browser wants a tap before it plays sound (e.g. after a reload).
      this.remote?.blocked();
    } else if (err?.name === 'NotSupportedError') {
      // (A source that didn't load, or won't play: the element's error too,
      // which is seen to there: a drop, or a file converted. See onError.)
      debugLog('player', `play() failed: ${err.message || err.name}`);
    } else if (err?.name !== 'AbortError' && navigator.onLine !== false) {
      // (Offline, a source that can't load is the element's error, which
      // waits for the connection: see onError.)
      console.warn('play() failed', err);
    }
  }

  onError(err) {
    const track = this.current;
    if (!track) return;
    const media = this.audio.error;
    debugLog(
      'player',
      `couldn’t play “${track.title}” (${track.codec || 'unknown format'}, ${this.deck.local ? 'downloaded to the phone' : this.transcoding ? 'converted by the server' : 'original file'}): ${err?.message || (media ? `media error ${media.code}${media.message ? `, ${media.message}` : ''}` : 'stream error')}`,
      'warn',
    );
    // A download that stopped playing from the phone: see phoneFailed.
    if (this.deck.local) {
      this.phoneFailed(track, err);
      return;
    }
    // Playing through AirPlay or Cast: the server's temporary token may be
    // one it doesn't take any more (it's restarted since, say), so another
    // is asked for (cast.js), for what plays from here.
    if (this.useMediaToken) this.emit('renewtoken');
    // The connection gone (the browser offline, or the server not
    // answering): the track waits for it, where it got to, rather than
    // being converted or skipped as one that won't play is (holdFor). Not
    // in Play Together, which carries on without this device, as below.
    if (!this.remote && !this.cast) {
      const at = this.time;
      const token = this.loadToken;
      const autoplay = this.loadAutoplay || this.state === 'playing';
      serverAnswers().then((answers) => {
        if (this.current !== track || this.loadToken !== token || this.held) return;
        if (answers || this.remote || this.cast) this.couldntPlay(track, err, media, { at, autoplay });
        else this.holdFor(track, at, autoplay);
      });
      return;
    }
    this.couldntPlay(track, err, media);
  }

  // A download that stopped playing from the phone. Nearly always it's the
  // playing that failed, not the file (an app from before 0.3.2 answered
  // the rest of a track, asked for part-way, from the wrong part of it): it's
  // loaded from the phone again, from where it got to (PHONE_TRIES times).
  // Only then does it play from the server instead, from there, this time
  // (see notPlayable: nothing on the phone goes for it), or, with the server
  // out of reach (or another server's, which can't be had from this one),
  // the next track plays, rather than this one waiting in silence. (The
  // server out of reach: the connection's gone, as it is when a track can't
  // load: see holdFor.)
  phoneFailed(track, err) {
    const at = this.time;
    const autoplay = this.loadAutoplay || this.state === 'playing';
    const recent = this.phoneTries?.qid === track.qid && at - this.phoneTries.at < DROPS_FORGOTTEN_S;
    const n = (recent ? this.phoneTries.n : 0) + 1;
    this.phoneTries = { qid: track.qid, n, at };
    if (n <= PHONE_TRIES) {
      debugLog('player', `“${track.title}” stopped playing from the phone at ${at.toFixed(1)} s: loaded from the phone again (${n === 1 ? 'the first time' : `${n} times now`})`, 'warn');
      this.load(this.index, { autoplay, startAt: this.restartAt(track, at), reportPrev: false, resume: true });
      return;
    }
    notPlayable(track);
    if (phoneOnly(track)) {
      this.couldntPlayHere(track, err, { autoplay });
      return;
    }
    const token = this.loadToken;
    serverAnswers().then((answers) => {
      if (this.current !== track || this.loadToken !== token || this.held) return;
      if (answers) {
        this.load(this.index, { autoplay, startAt: this.restartAt(track, at), reportPrev: false, resume: true });
        return;
      }
      connectionLost();
      this.couldntPlayHere(track, err, { refusal: 'offline', autoplay });
    });
  }

  // `at`, `autoplay`: where it had got to as it failed, and whether it was
  // to play (see onError).
  couldntPlay(track, err, media, { at = this.time, autoplay = this.isPlaying } = {}) {
    const startAt = this.restartAt(track, at);
    const code = media?.code;
    // The connection to its stream dropped (the server answering otherwise).
    if (track.partKey && code === MediaError.MEDIA_ERR_NETWORK) {
      this.dropped(track, { at, autoplay, startAt });
      return;
    }
    if (this.transcoding || !track.partKey) {
      this.couldntPlayHere(track, err, { autoplay });
      return;
    }
    // The browser couldn't play the file as it is, it says ("not supported"):
    // as it says too of a file that didn't come (no answer to it, the server
    // failing it, or refusing it: a weak signal, say, or a file that isn't
    // there). A file that's played as it is here: a drop, loaded again at
    // once the first time. Otherwise the server's asked for it first
    // (fileComes): one it says no to (not there any more, or refused) won't
    // play here, however often it's asked for; a file that's played as it
    // is here, or whose connection's dropped, is never converted for this,
    // only loaded again (a drop); one that hasn't played here yet, that the
    // server hands over, is read in full and played from memory, and only
    // then, failing again so, converted (as a file of a format this browser
    // can't play is: see fromMemoryOrConverted). A file the server keeps
    // failing (an answer of 500 or more: FILE_FAILS): a track that won't
    // play here. Another error (it came, but couldn't be decoded): the same,
    // from memory first.
    if (code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
      const asIs = this.asIs === track.qid;
      const dropping = this.drops?.qid === track.qid;
      if (asIs && !dropping) {
        this.dropped(track, { at, autoplay, startAt });
        return;
      }
      const token = this.loadToken;
      this.fileAnswer(track).then((status) => {
        if (this.current !== track || this.loadToken !== token || this.held) return;
        const comes = fileComes(status);
        // (AirPlay's or Cast's temporary token refused: a new one's on its
        // way, so the file's asked for again with it, as for a drop.)
        if (comes === 'refused' && this.useMediaToken && (status === 401 || status === 403)) {
          this.dropped(track, { at, autoplay, startAt });
          return;
        }
        if (comes === 'refused' || comes === 'gone') {
          this.couldntPlayHere(track, err, { refusal: comes, status, autoplay });
          return;
        }
        if (comes === 'failed') {
          const was = this.fileFails?.qid === track.qid ? this.fileFails : { n: 0, since: Date.now() };
          this.fileFails = { qid: track.qid, n: was.n + 1, since: was.since };
          if (this.fileFails.n >= FILE_FAILS.times && Date.now() - was.since >= FILE_FAILS.overMs) {
            this.couldntPlayHere(track, err, { autoplay });
            return;
          }
        } else if (comes === true && !asIs && !dropping) {
          this.fromMemoryOrConverted(track, { startAt, autoplay });
          return;
        }
        this.dropped(track, { at, autoplay, startAt });
      });
      return;
    }
    this.fromMemoryOrConverted(track, { startAt, autoplay });
  }

  // A file that came, but didn't play as it came: read in full, and played
  // from memory, as Load ahead plays tracks (some networks, an office's,
  // say, pass a file read a part at a time, but not as a player streams
  // it). Only once that doesn't play either is it a file this browser can't
  // play as it is, which the server converts (as it does a file of a format
  // it can't play: see sourceFor). Never another quality for the network.
  fromMemoryOrConverted(track, { startAt, autoplay = true }) {
    if (this.deck.prefetched?.qid === track.qid) {
      this.load(this.index, { autoplay, startAt, transcode: true, reportPrev: false, resume: true });
      return;
    }
    this.load(this.index, { autoplay, startAt, reportPrev: false, resume: true, viaMemory: true });
  }

  // The connection to a track's stream dropped, or it didn't come: the same
  // stream again, from where it got to, at once the first time, then a
  // while later each time it drops again (but as the first, once it's
  // played on a minute since: DROPS_FORGOTTEN_S). Never another quality
  // instead (Streaming quality is the listener's to say): once it keeps
  // dropping, the player suggests a lower one ('dropping': see
  // nowplaying.js). In Play Together, which carries on without this device,
  // only a few times, then as a track that won't play here.
  dropped(track, { at, autoplay, startAt }) {
    const recent = this.drops?.qid === track.qid && at - this.drops.at < DROPS_FORGOTTEN_S;
    const n = (recent ? this.drops.n : 0) + 1;
    this.drops = { qid: track.qid, n, at };
    if (n >= 2) this.emit('dropping', { track });
    const again = { autoplay, startAt, transcode: this.deck.forced || false, reportPrev: false, resume: true };
    if (n === 1 || (this.remote && n <= 3)) {
      this.load(this.index, again);
      return;
    }
    if (this.remote) {
      this.couldntPlayHere(track, null);
      return;
    }
    this.holdFor(track, at, autoplay, { delay: Math.min(DROP_WAIT.mostMs, DROP_WAIT.firstMs * 2 ** (n - 2)), gone: false, transcode: again.transcode });
  }

  // The server's answer to a track's file, asked for as it is (see
  // fileComes): its status, or 0 for none (offline, or no answer in time).
  // Only the answer's start is read: the rest is let go.
  async fileAnswer(track) {
    if (!app.server || navigator.onLine === false) return 0;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FILE_ANSWER_WAIT_MS);
    try {
      const res = await fetch(this.sourceFor(track, false).url, { cache: 'no-store', credentials: 'omit', signal: ctrl.signal });
      return res.status;
    } catch {
      return 0;
    } finally {
      clearTimeout(timer);
      ctrl.abort();
    }
  }

  // A track that won't play on this device: the next one, as it can, to
  // play only if this one was to (`autoplay`: one loaded paused, at the end
  // of the sleep timer's track, say, leaves the next one paused too).
  // `refusal`: the server said no to its file (see fileComes), its answer's
  // `status` being this; or 'offline', a download that won't play from the
  // phone, with the server out of reach (see phoneFailed).
  couldntPlayHere(track, err, { refusal = null, status = 0, autoplay = this.loadAutoplay || this.isPlaying } = {}) {
    this.errorsInRow += 1;
    // Why, for what's said (nowplaying.js): a 401 to the account's own
    // token (not the temporary one AirPlay and Cast have) is a sign-in Plex
    // doesn't take any more.
    const why = refusal === 'refused' && status === 401 && !this.useMediaToken ? 'signed-out' : refusal;
    if (this.remote) {
      // Only this device can't play it; the session carries on, and this
      // device picks up again at the next track.
      this.failedQid = track.qid;
      this.noteWhy('this device couldn’t play the track', { warn: true });
      this.setState('paused');
      this.emit('playerror', { track, err, why, remote: true });
      return;
    }
    this.emit('playerror', { track, err, why });
    if (this.errorsInRow >= 3 || this.nextIndex() === -1) {
      this.noteWhy(this.errorsInRow >= 3 ? 'three tracks in a row couldn’t be played' : 'the last track couldn’t be played', { warn: true });
      this.setState('paused');
      return;
    }
    setTimeout(() => {
      if (this.current !== track) return;
      if (autoplay) return this.next();
      const ni = this.nextIndex();
      if (ni !== -1) this.load(ni, { autoplay: false });
    }, SKIP_AFTER_MS);
  }

  // A stream the server converts failed part-way, after hls.js had tried
  // again as far as it would (or the browser gave up on it). A network that
  // drops connections now and then (some office proxies), or a server that
  // stopped the stream (after a long pause, say), shouldn't cost the track:
  //   - changing to the next track already, or with no more than the last
  //     few seconds missing before it would (or before the end), it ends
  //     where what's buffered does;
  //   - a dropped connection with plenty still to play: the same stream,
  //     from where it stopped loading (nothing is heard of it), once;
  //   - otherwise a new stream from the server, from where it got to, once
  //     what's buffered has played (RESCUE_TRIES times without getting
  //     further).
  // Only then is it skipped, as before.
  onStreamError(deck, data = {}) {
    const track = this.current;
    if (!track || deck !== this.deck || this.cast || this.rescueTimer || this.rescueOnline) return;
    const el = deck.el;
    // Where it got to (a stream started again that fails before it's loaded
    // is still where that one was to start).
    const t = this.time;
    const end = bufferedEnd(el, t);
    const d = this.duration;
    // After a decoding problem, or with nothing loaded yet, the element
    // doesn't play on: what's buffered isn't heard.
    const stuck = isStuck(el, data);
    debugLog('player', `converted stream of “${track.title}” stopped at ${t.toFixed(1)} s of ${d.toFixed(1)} (buffered to ${end.toFixed(1)}): ${streamTrouble(data)}`, 'warn');
    const plan = this.transition ? null : this.nextPlan();
    const needed = plan ? Math.min(d, plan.at + (plan.kind === 'fade' ? plan.fade : 0)) : d;
    const reach = stuck ? t : end;
    // (In Play Together, a track ends when the session's clock says so: one
    // this device can't play is started again, then left to the others.)
    if (this.transition || (d > 0 && reach > 0 && reach >= needed - END_SLACK && !(stuck && this.remote))) {
      this.rescue = null;
      this.endStream(deck, stuck, t);
      return;
    }
    const r = this.rescueFor(track, deck, t);
    if (data.type === 'networkError' && deck.hls && r.soft < RESCUE_SOFT && !(data.response?.code >= 400) && end - t >= RESCUE_AHEAD) {
      r.soft += 1;
      deck.hls.startLoad(end, true);
      return;
    }
    if (r.tries >= (r.played ? RESCUE_TRIES : 1)) {
      this.onError(new Error(`the converted stream kept stopping (${streamTrouble(data)})`));
      return;
    }
    // A dropped connection: what's buffered plays first (starting again
    // stops it).
    const left = !stuck && !el.paused ? (end - t - RESCUE_LEFT) / (el.playbackRate || 1) : 0;
    const wait = Math.max(RESCUE_WAITS[r.tries] ?? RESCUE_WAITS[RESCUE_WAITS.length - 1], left * 1000);
    r.tries += 1;
    const go = () => {
      if (this.rescueGo !== go) return;
      this.cancelRescue();
      if (this.current?.qid !== track.qid || this.deck !== deck || deck.qid !== track.qid) return;
      // Where it is now (it may have played on, or been moved, meanwhile).
      const at = this.time;
      if (this.transition) {
        // The change to the next track has started meanwhile.
        this.endStream(deck, isStuck(el, data), at);
        return;
      }
      r.from = at;
      debugLog('player', `starting the converted stream of “${track.title}” again at ${at.toFixed(1)} s (${r.tries} of ${RESCUE_TRIES})`);
      this.load(this.index, {
        autoplay: !el.paused || this.loadAutoplay,
        startAt: this.restartAt(track, at),
        // Converted as the file doesn't play here (or its connection kept
        // dropping), or as Streaming quality says.
        transcode: deck.forced,
        reportPrev: false,
        resume: true,
      });
    };
    this.rescueGo = go;
    if (navigator.onLine === false) {
      // Offline: once the connection is back.
      this.rescueOnline = go;
      window.addEventListener('online', go, { once: true });
    } else {
      // (Sooner if it runs out first: see the waiting event in bind.)
      this.rescueTimer = setTimeout(go, wait);
    }
  }

  // A converted stream that stopped, its track ending: now, if it won't
  // play on from where it is (`stuck`), or else where what's buffered from
  // `t` ends.
  endStream(deck, stuck, t) {
    if (stuck) {
      this.endNow();
      return;
    }
    deck.endsAt = Math.max(bufferedEnd(deck.el, t), t);
    this.endReached(deck, 1);
  }

  // How starting the stream again has gone for this track; it starts
  // afresh once the track has got RESCUE_PROGRESS seconds further, or been
  // moved back.
  rescueFor(track, deck, t) {
    let r = this.rescue;
    if (!r || r.qid !== track.qid || t - r.from >= RESCUE_PROGRESS || t < r.from - 1) {
      r = this.rescue = { qid: track.qid, from: t, tries: 0, played: false, soft: 0 };
    }
    r.played ||= deck.played;
    return r;
  }

  cancelRescue() {
    clearTimeout(this.rescueTimer);
    this.rescueTimer = null;
    if (this.rescueOnline) window.removeEventListener('online', this.rescueOnline);
    this.rescueOnline = null;
    this.rescueGo = null;
  }

  // ---------- the connection gone ----------

  // A track that couldn't load, or stopped coming, as the connection's gone
  // (see onError): it waits for it, at `at` (or where it's moved to
  // meanwhile: see _seek), and once the server answers again loads from
  // there (playing, if it was to play and hasn't been paused since), as the
  // same playback. Asked again as the browser says it's online, or the app
  // finds the connection's back (connection.js), and every so often anyway
  // (a phone that loses its signal doesn't always say it's offline). What's
  // loaded already, and changing to it, needs no connection: Next and the
  // rest still work meanwhile. In the Android app, this one plays from the
  // phone as soon as it can (see fromPhoneInstead); otherwise, once the
  // connection's been gone a while, the next track that's on the phone
  // plays instead, rather than this one waiting in silence (see
  // moveOnFrom). `gone`: false for a stream whose connection keeps
  // dropping, the server answering otherwise (see couldntPlay): it waits
  // `delay` ms, then loads again (as it was: `transcode`), as long as the
  // server answers then.
  holdFor(track, at, autoplay, { delay = HOLD_ASK.firstMs, gone = true, transcode = false } = {}) {
    this.cancelHold();
    // Downloaded to the phone: from there, at once (see sourceFor).
    if (gone && playableHere(track) && !this.deck.local && !this.cast && !this.remote) {
      debugLog('player', `the connection’s gone: “${track.title}” plays from the phone, at ${at.toFixed(1)} s`, 'warn');
      connectionLost();
      this.load(this.index, { autoplay, startAt: at, reportPrev: false, resume: true });
      return;
    }
    // (Gone already as it was loaded: on to one on the phone at once.)
    const goneAlready = connection.lost;
    const qid = track.qid;
    const hold = { qid, at, gone, tries: 0, timer: 0, moveOn: 0 };
    this.held = hold;
    this.loadAutoplay = autoplay;
    this.setState(autoplay ? 'loading' : 'paused');
    if (gone) {
      debugLog('player', `the connection’s gone: “${track.title}” waits for it, at ${at.toFixed(1)} s`, 'warn');
      connectionLost();
    } else {
      debugLog('player', `the connection to “${track.title}” keeps dropping: loaded again in ${Math.round(delay / 1000)} s, from ${at.toFixed(1)} s`, 'warn');
    }
    // (Not once another device or a Plex player plays: that's theirs.)
    const still = () => this.held === hold && this.current?.qid === qid && !this.cast && !this.remote;
    const moveOnLater = (wait) => {
      if (hold.moveOn || !keepsDownloads()) return;
      hold.moveOn = setTimeout(() => {
        if (still() && this.loadAutoplay && this.state !== 'paused') this.moveOnFrom(track);
      }, wait);
    };
    if (gone) moveOnLater(goneAlready ? 0 : HOLD_MOVE_ON_MS);
    hold.again = async () => {
      // (On the phone, as it plays from there now: see fromPhoneInstead.)
      if (!still() || this.fromPhoneInstead(hold) || hold.asking) return;
      clearTimeout(hold.timer);
      hold.asking = true;
      const answers = await serverAnswers();
      hold.asking = false;
      if (!still()) return;
      if (!answers) {
        // (Waiting for a stream that kept dropping, and now the server's
        // not answering either: the connection's gone. One that's on the
        // phone plays from there now, as Play downloads has them offline.)
        if (!hold.gone) {
          hold.gone = true;
          connectionLost();
          if (this.fromPhoneInstead(hold)) return;
          moveOnLater(HOLD_MOVE_ON_MS);
        }
        hold.tries += 1;
        hold.timer = setTimeout(hold.again, Math.min(HOLD_ASK.mostMs, HOLD_ASK.firstMs * 2 ** hold.tries));
        return;
      }
      const play = this.loadAutoplay && this.state !== 'paused';
      this.cancelHold();
      connectionBack();
      debugLog('player', `${hold.gone ? 'the connection’s back' : 'again'}: “${track.title}” from ${hold.at.toFixed(1)} s`);
      this.load(this.index, { autoplay: play, startAt: hold.at, transcode, reportPrev: false, resume: true });
    };
    window.addEventListener('online', hold.again);
    connection.addEventListener('back', hold.again);
    hold.timer = setTimeout(hold.again, delay);
  }

  cancelHold() {
    const hold = this.held;
    if (!hold) return;
    clearTimeout(hold.timer);
    clearTimeout(hold.moveOn);
    window.removeEventListener('online', hold.again);
    connection.removeEventListener('back', hold.again);
    this.held = null;
  }

  // A track waiting for the connection (`hold`: see holdFor) that plays
  // from the phone now: downloaded meanwhile, or the app's only now said it
  // is (just opened), or the connection's gone where Play downloads has
  // them only offline. From there, at once, where it waits (playing, if it
  // was to and hasn't been paused since), rather than waiting for the
  // server, or being skipped for the next one on the phone (see moveOnFrom).
  // Whether it did.
  fromPhoneInstead(hold) {
    const track = this.current;
    if (this.held !== hold || track?.qid !== hold.qid || this.cast || this.remote) return false;
    if (!playableHere(track) || !this.sourceFor(track, false).local) return false;
    const autoplay = this.loadAutoplay && this.state !== 'paused';
    debugLog('downloads', `“${track.title}”, waiting for the connection, is on the phone: it plays from there${autoplay ? '' : ' once it’s played'}, from ${hold.at.toFixed(1)} s`);
    this.load(this.index, { autoplay, startAt: hold.at, reportPrev: false, resume: true });
    return true;
  }

  // The connection gone, and `track`, waiting for it (see holdFor), can't
  // play from the phone (it isn't downloaded, say): the next track in the
  // queue that can plays instead, saying so (the ones between can't either).
  // With none, it waits as it was.
  moveOnFrom(track) {
    const n = this.queue.length;
    for (let step = 1; step < n; step++) {
      let i = this.index + step;
      if (i >= n) {
        if (this.repeat !== 'all') break;
        i -= n;
      }
      const next = this.queue[i];
      if (!playableHere(next)) continue;
      debugLog('player', `the connection’s gone, and “${track.title}” can’t play from the phone: on to “${next.title}”, which can`, 'warn');
      this.emit('playerror', { track, err: null, why: 'offline' });
      this.load(i);
      return;
    }
    debugLog('player', `the connection’s gone, and nothing after “${track.title}” is on the phone: it waits for the connection`, 'warn');
  }

  // A stream that stopped short (see onStreamError): once it's played to
  // where what's buffered ends, the track has ended. `slack`: how close
  // counts.
  endReached(deck, slack = 0.4) {
    if (deck.endsAt == null || deck !== this.deck || deck.el.paused || deck.el.currentTime < deck.endsAt - slack) return false;
    deck.endsAt = null;
    this.endNow();
    return true;
  }

  // The track has ended where its stream stopped.
  endNow() {
    if (this.repeat === 'one' && !this.transition && !this.sleepEndOfTrack && !this.remote) {
      // From the top, from a new stream (this one stopped).
      this.report('stopped', this.current, this.duration, true);
      this.clearProgress(this.current);
      this.load(this.index, { startAt: 0, reportPrev: false });
      return;
    }
    this.onEnded();
  }

  // Apple's browsers, and some Android web views, only let an element start
  // playback on its own once it has played after a tap, so warm up the
  // second element on the first tap (muted, except in Apple's browsers: see
  // APPLE). `all`: warm up both elements, for a tap whose playback starts
  // only after some requests (joining a Play Together session).
  unlock({ all = false } = {}) {
    if (this.unlocked && !all) return;
    this.unlocked = true;
    for (const deck of all ? this.decks : [this.spare]) {
      const s = deck.el;
      if (s.getAttribute('src') || deck.hls) continue;
      if (!APPLE) s.muted = true;
      s.src = SILENT_WAV;
      s.play()
        .then(() => s.pause())
        .catch(() => {})
        .finally(() => {
          if (s.getAttribute('src') === SILENT_WAV) {
            s.removeAttribute('src');
            s.load();
          }
          s.muted = this.muted;
        });
    }
  }

  // ---------- Play Together ----------

  // remote: { play, pause, toggle, seek, command, ended, expectedTime, sleep, blocked }
  setRemote(remote) {
    if (remote === this.remote) return;
    if (remote && this.cast) this.cast.stop({ here: false }); // a session plays here
    this.cancelTransition();
    // (A track waiting for the connection: the session's to play now.)
    this.cancelHold();
    this.remote = remote;
    this.failedQid = null;
    if (remote) {
      this.repeat = 'off';
      this.shuffle = false;
      this.original = null;
      this.setSpeed(1, { save: false });
    } else {
      this.aheadOf = null;
      this.speed = app.settings.playbackSpeed ? Number(app.settings.speed) || 1 : 1;
      this.applySpeed();
      // Keep the session's queue to carry on with, as this device's own.
      this.queue = this.queue.map(({ sid, addedBy, ...t }) => t);
      this.index = Math.min(this.index, this.queue.length - 1);
      this.persist();
      this.emit('queue');
    }
    this.emit('mode');
  }

  // The session's state: { items, index, playing, position() (ms, now),
  // context }. Loads, plays, pauses or seeks so this device matches it.
  syncRemote({ items, index, playing, position, context, force = false }) {
    // What this device had (its own track, when joining): if another takes
    // its place, its playback ends here (see endHere).
    const before = this.current;
    // Keep the objects (and so the qids) of tracks already in the queue, so
    // a preloaded or playing deck still matches them.
    const known = new Map(this.queue.filter((t) => t.sid).map((t) => [t.sid, t]));
    this.queue = items.map((it) => {
      const k = known.get(it.sid);
      return k ? Object.assign(k, it) : { ...it, qid: `s:${it.sid}` };
    });
    // This device moved on to the next track a moment before the session
    // did (see onEnded): stay there rather than going back.
    const ahead = this.aheadOf && performance.now() < this.aheadOf.until && items[index]?.sid === this.aheadOf.sid && index + 1 < items.length;
    if (!ahead) this.aheadOf = null;
    const at = ahead ? index + 1 : index;
    const changedTrack = this.queue[at]?.qid !== before?.qid;
    this.index = this.queue.length ? at : -1;
    this.context = context || null;
    this.emit('queue');
    const cur = this.current;
    if (!cur) {
      this.endHere(before);
      for (const d of this.decks) {
        d.el.pause();
        d.reset();
      }
      this.state = 'idle';
      this.emit('track');
      this.emit('state');
      this.updateMediaSession();
      return;
    }
    if (force) this.failedQid = null;
    const sec = () => position() / 1000;
    if (this.loadingQid === cur.qid) {
      // Already loading it: just update where and whether to start.
      this.setPendingSeek(sec);
      this.loadAutoplay = playing;
      this.switching = playing;
      return;
    }
    if (this.failedQid === cur.qid) {
      if (changedTrack) this.emit('track');
      return;
    }
    if (this.deck.qid !== cur.qid || !this.deck.hasSource()) {
      // (The queue has moved on already, so load() can't tell what's left.)
      if (before?.qid !== cur.qid) this.endHere(before);
      this.load(this.index, { autoplay: playing, startAt: sec, reportPrev: false });
      return;
    }
    if (changedTrack) this.emit('track');
    if (ahead) return; // the session's clock is still on the previous track
    if (playing) {
      if (!this.isPlaying) {
        this._seek(sec(), false);
        this._play();
      } else {
        this.followClock(true);
      }
    } else {
      if (this.isPlaying) {
        this.noteWhy('Play Together: the session paused');
        this._pause();
      }
      if (Math.abs(this.time - sec()) > 0.5) this._seek(sec(), false);
    }
  }

  // Stay on the session's clock: nudge the playback rate for small drift,
  // jump for large drift.
  followClock(now = false) {
    if (!this.remote || this.state !== 'playing' || this.switching) return;
    const t = performance.now();
    if (!now && t < this.driftHold) return;
    const expected = this.remote.expectedTime(this.current?.sid);
    const el = this.audio;
    if (expected == null) {
      el.playbackRate = 1;
      return;
    }
    const d = this.duration;
    if (expected < 1 || (d && expected > d - 2)) {
      el.playbackRate = 1;
      return;
    }
    const drift = el.currentTime - expected; // positive: ahead of the others
    if (Math.abs(drift) > DRIFT.jump) {
      try {
        el.currentTime = expected + DRIFT.land; // a jump takes a moment to land
      } catch {
        /* not seekable */
      }
      el.playbackRate = 1;
      this.driftHold = t + DRIFT.holdMs;
    } else if (Math.abs(drift) > DRIFT.nudge) {
      el.playbackRate = drift > 0 ? DRIFT.slower : DRIFT.faster;
    } else {
      el.playbackRate = 1;
    }
  }

  // ---------- sleep timer ----------

  // minutes: a number, 'track' for the end of the current track, or null to cancel.
  setSleep(minutes) {
    clearTimeout(this.sleepTimer);
    this.sleepAt = null;
    this.sleepEndOfTrack = false;
    if (minutes === 'track') {
      this.cancelTransition(); // stop at the end of this one, not the next
      this.sleepEndOfTrack = true;
    } else if (minutes) {
      this.sleepAt = Date.now() + minutes * 60000;
      this.sleepTimer = setTimeout(() => this.fireSleep(), minutes * 60000);
    }
    this.emit('sleep');
  }

  get sleepActive() {
    return !!(this.sleepAt || this.sleepEndOfTrack);
  }

  fireSleep() {
    clearTimeout(this.sleepTimer);
    this.sleepAt = null;
    this.sleepEndOfTrack = false;
    // In a session, stop listening on this device rather than pausing
    // everyone else.
    this.noteWhy('the sleep timer');
    if (this.remote) this.remote.sleep();
    else if (this.cast) this.cast.pause();
    else this._pause();
    this.emit('sleep');
  }

  // ---------- volume and speed ----------

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.volume > 0) this.muted = false;
    if (this.cast) this.cast.setVolume(this.volume);
    else store.set('volume', this.volume);
    this.applyVolume();
    this.emit('volume');
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.cast) this.cast.setVolume(this.muted ? 0 : this.volume);
    this.applyVolume();
    this.emit('volume');
  }

  applyVolume() {
    for (const d of this.decks) {
      d.el.volume = this.mutedForPreview ? 0 : Math.max(0, Math.min(1, this.volume * d.gain * d.level));
      d.el.muted = this.muted;
    }
  }

  setSpeed(rate, { save = true } = {}) {
    this.speed = Math.max(0.5, Math.min(2, Number(rate) || 1));
    if (this.remote) this.speed = 1;
    this.applySpeed();
    if (save && app.settings.speed !== this.speed) {
      app.settings.speed = this.speed;
      store.set('settings', app.settings);
    }
    this.emit('speed');
  }

  applySpeed() {
    for (const d of this.decks) {
      if ('preservesPitch' in d.el) d.el.preservesPitch = true;
      d.el.playbackRate = this.remote ? 1 : this.speed;
    }
  }

  // ---------- long-form progress ----------
  // With "long-form controls" on, tracks over 20 minutes remember where you
  // stopped (per track, on this device) and start there next time. Each is
  // kept by its server and its id (Plex's ids are each server's own); those
  // kept by the id alone, before, can't be told to be this server's, so
  // they go.

  progressStore() {
    return store.get('progress', {});
  }

  progressKey(track) {
    const server = app.source?.serverId || app.source?.uri;
    return server && track?.id != null ? `${server}|${track.id}` : null;
  }

  savedProgress(track) {
    const key = this.progressKey(track);
    if (!app.settings.longForm || !key || (track.duration || 0) < LONG_FORM_MS) return 0;
    const sec = Number(this.progressStore()[key]) || 0;
    return sec > PROGRESS_FROM && sec < track.duration / 1000 - PROGRESS_BEFORE_END ? sec : 0;
  }

  saveProgress(now = false) {
    const t = this.current;
    const key = this.progressKey(t);
    if (!app.settings.longForm || this.remote || !key || (t.duration || 0) < LONG_FORM_MS || !this.deck.hasSource()) return;
    const at = Date.now();
    if (!now && at - this.lastProgress < SAVE_POSITION_EVERY_MS) return;
    this.lastProgress = at;
    const all = this.progressStore();
    for (const k of Object.keys(all)) if (!k.includes('|')) delete all[k];
    delete all[key];
    all[key] = Math.round(this.time);
    const keys = Object.keys(all);
    if (keys.length > PROGRESS_KEPT) for (const k of keys.slice(0, keys.length - PROGRESS_KEPT)) delete all[k];
    store.set('progress', all);
  }

  clearProgress(track) {
    const key = this.progressKey(track);
    if (!key) return;
    const all = this.progressStore();
    if (all[key] === undefined) return;
    delete all[key];
    store.set('progress', all);
  }

  // ---------- queue ----------
  // In a session these become session commands; the session then sends
  // back the new queue.

  // Another server's tracks, played from the phone (see downloads.js), play
  // on this one only: not on another device, or for everyone listening
  // together, which play from the server. There, they're left out.
  hereOnly(tracks) {
    if (!(this.cast || this.remote) || !tracks.some(phoneOnly)) return tracks;
    toast('Downloads from another server play on this phone only.');
    return tracks.filter((t) => !phoneOnly(t));
  }

  playTracks(tracks, start = 0, { context = null, shuffle = false } = {}) {
    if (!tracks?.length) return;
    const first = tracks[start];
    tracks = this.hereOnly(tracks);
    if (!tracks.length) return;
    start = Math.max(0, tracks.indexOf(first));
    if (this.cast) return this.cast.playTracks(tracks, start, { context, shuffle });
    if (this.remote) {
      let list = tracks.slice(start);
      if (shuffle) list = shuffleArray(tracks);
      return this.remote.command({ type: 'playNow', tracks: list.slice(0, 500), start: 0 });
    }
    let list = tracks.map(withQid);
    this.original = list.slice();
    if (shuffle) {
      const first = start > 0 ? list[start] : list[Math.floor(Math.random() * list.length)];
      list = [first, ...shuffleArray(list.filter((t) => t !== first))];
      start = 0;
    }
    // What was playing ends here, as its own playback, while it's still the
    // queue's (once the new queue is in, the track where it was is another).
    this.endHere(this.current);
    this.shuffle = shuffle;
    this.queue = list;
    this.context = context;
    this.emit('queue');
    this.emit('mode');
    this.emit('started');
    this.load(Math.min(start, list.length - 1), { reportPrev: false });
  }

  playNext(tracks) {
    tracks = this.hereOnly(tracks);
    if (!tracks.length) return;
    if (this.remote) return this.remote.command({ type: 'add', where: 'next', tracks: tracks.slice(0, 500) });
    if (this.cast) return this.cast.add(tracks, { next: true });
    if (!this.current) return this.playTracks(tracks, 0);
    const items = tracks.map(withQid);
    this.queue.splice(this.index + 1, 0, ...items);
    if (this.original) {
      const pos = this.original.indexOf(this.current);
      this.original.splice(pos + 1, 0, ...items);
    }
    this.queueChanged();
    this.emit('queue');
    this.persist();
  }

  addToQueue(tracks) {
    tracks = this.hereOnly(tracks);
    if (!tracks.length) return;
    if (this.remote) return this.remote.command({ type: 'add', tracks: tracks.slice(0, 500) });
    if (this.cast) return this.cast.add(tracks, { next: false });
    if (!this.current) return this.playTracks(tracks, 0);
    const items = tracks.map(withQid);
    this.queue.push(...items);
    this.original?.push(...items);
    this.queueChanged();
    this.emit('queue');
    this.persist();
  }

  replaceUpcoming(tracks, context) {
    tracks = this.hereOnly(tracks);
    if (!tracks.length) return;
    // A shared queue isn't wiped for one person: the tracks go next instead.
    if (this.remote) return this.playNext(tracks);
    if (this.cast) return this.cast.replaceUpcoming(tracks, context);
    const items = tracks.map(withQid);
    this.queue = this.queue.slice(0, this.index + 1).concat(items);
    this.original = this.queue.slice();
    this.shuffle = false;
    if (context) this.context = context;
    this.queueChanged();
    this.emit('queue');
    this.emit('mode');
    this.persist();
  }

  // An upcoming track becomes the next one to play.
  moveToTop(i) {
    const t = this.queue[i];
    if (!t || i <= this.index + 1) return;
    if (this.remote) return this.remote.command({ type: 'move', sid: t.sid, to: this.index + 1 });
    if (this.cast) return this.cast.moveToTop(i);
    this.queue.splice(i, 1);
    this.queue.splice(this.index + 1, 0, t);
    // In the unshuffled order too, so turning shuffle off keeps it next.
    if (this.original && this.original.includes(t) && this.original.includes(this.current)) {
      this.original.splice(this.original.indexOf(t), 1);
      this.original.splice(this.original.indexOf(this.current) + 1, 0, t);
    }
    this.queueChanged();
    this.emit('queue');
    this.persist();
  }

  // An upcoming track goes back after another one still to come (undoing a
  // Guest DJ's move, dj.js). Here only: not on another player.
  putAfter(t, after) {
    if (this.remote || this.cast) return false;
    const i = this.queue.indexOf(t);
    const j = this.queue.indexOf(after);
    if (i <= this.index || j <= this.index || i === j + 1) return false;
    this.queue.splice(i, 1);
    this.queue.splice(this.queue.indexOf(after) + 1, 0, t);
    if (this.original?.includes(t) && this.original.includes(after)) {
      this.original.splice(this.original.indexOf(t), 1);
      this.original.splice(this.original.indexOf(after) + 1, 0, t);
    }
    this.queueChanged();
    this.emit('queue');
    this.persist();
    return true;
  }

  jump(i) {
    if (this.cast) return this.cast.jump(i);
    if (this.remote) {
      if (i === this.index) return this.remote.play();
      return this.queue[i] && this.remote.command({ type: 'jump', sid: this.queue[i].sid });
    }
    if (i === this.index) this._play();
    else if (this.queue[i]) this.load(i);
  }

  remove(i) {
    if (i === this.index || !this.queue[i]) return;
    if (this.remote) return this.remote.command({ type: 'remove', sid: this.queue[i].sid });
    if (this.cast) return this.cast.remove(i);
    const [t] = this.queue.splice(i, 1);
    if (i < this.index) this.index -= 1;
    if (this.original) this.original = this.original.filter((x) => x !== t);
    this.queueChanged();
    if (this.spare.qid === t.qid) this.spare.reset();
    this.emit('queue');
    this.persist();
  }

  clearUpcoming() {
    if (this.remote) return this.remote.command({ type: 'clear' });
    if (this.cast) return this.cast.replaceUpcoming([]);
    this.queue = this.queue.slice(0, this.index + 1);
    this.original = this.queue.slice();
    this.cancelTransition();
    this.spare.reset();
    this.emit('queue');
    this.persist();
  }

  // In a session, shuffling mixes up what's next for everyone, once.
  setShuffle(on) {
    if (this.remote) return this.remote.command({ type: 'shuffle' });
    if (this.cast) return this.cast.setShuffle(on);
    if (on === this.shuffle || !this.queue.length) {
      this.shuffle = on;
      this.emit('mode');
      return;
    }
    const cur = this.current;
    this.shuffle = on;
    if (on) {
      this.original = this.queue.slice();
      this.queue = this.queue.slice(0, this.index + 1).concat(shuffleArray(this.queue.slice(this.index + 1)));
    } else if (this.original) {
      this.queue = this.original.slice();
      this.index = Math.max(0, this.queue.indexOf(cur));
    }
    this.cancelTransition();
    this.spare.reset();
    this.emit('queue');
    this.emit('mode');
    this.persist();
  }

  cycleRepeat() {
    if (this.remote) return false;
    return this.setRepeat({ off: 'all', all: 'one', one: 'off' }[this.repeat] || 'off');
  }

  setRepeat(mode) {
    if (this.remote || !['off', 'all', 'one'].includes(mode)) return false;
    this.repeat = mode;
    this.cast?.setRepeat(this.repeat);
    if (this.repeat === 'one') this.cancelTransition();
    this.emit('mode');
    this.persist();
    return true;
  }

  // Another device's queue becomes this one's (your devices, devices.js):
  // ready at `position` (seconds) in track `index`, or playing from there.
  adoptQueue({ queue, index = 0, position = 0, context = null, shuffle = false, repeat = 'off', play = false }) {
    if (!queue?.length || this.remote) return;
    this.reset();
    this.queue = queue.map(({ qid, pqid, sid, ...t }) => withQid(t));
    this.original = shuffle ? null : this.queue.slice();
    this.index = Math.max(0, Math.min(index, this.queue.length - 1));
    this.context = context;
    this.shuffle = !!shuffle;
    this.repeat = ['off', 'all', 'one'].includes(repeat) ? repeat : 'off';
    this.restoredAt = Math.max(0, position || 0);
    this.state = 'paused';
    this.emit('queue');
    this.emit('mode');
    this.emit('track');
    this.emit('state');
    this.queueTime();
    this.updateMediaSession();
    this.persist(true);
    if (play) this.load(this.index, { startAt: this.restoredAt, autoplay: true, reportPrev: false });
  }

  // ---------- casting ----------

  // Start or stop casting to a Plex player (cast.js): this device stops
  // playing, and keeps the queue on show.
  setCast(c) {
    if (c === this.cast) return;
    this.cancelTransition();
    if (c) {
      // (A track waiting for the connection: the Plex player's now, from
      // where it was waiting, as time has it.)
      this.restoredAt = this.time;
      this.cancelHold();
      this.setPendingSeek(null);
      this.cancelRescue();
      this.resumeAs = null;
      this.loadToken += 1;
      this.loadingQid = null;
      this.switching = false;
      for (const d of this.decks) {
        d.el.pause();
        d.reset();
      }
      this.original = null;
    }
    this.cast = c;
    this.emit('mode');
    this.emit('cast');
  }

  // While casting: what the other player is doing. The queue is the play
  // queue on the server; entries keep their qid while they're in it.
  castUpdate({ queue, index, state, volume, context } = {}) {
    if (!this.cast) return;
    const before = this.current?.qid;
    if (queue) {
      this.queue = queue;
      this.original = null;
    }
    if (index !== undefined) this.index = this.queue.length ? Math.max(0, Math.min(index, this.queue.length - 1)) : -1;
    if (context !== undefined) this.context = context;
    if (queue) this.emit('queue');
    if (this.current?.qid !== before) {
      this.emit('track');
      this.updateMediaSession();
    }
    if (volume != null && Math.abs(volume - this.volume) > 0.004) {
      this.volume = volume;
      this.emit('volume');
    }
    if (state && state !== this.state) this.setState(state);
    this.queueTime();
    this.updatePositionState();
  }

  // Just before the browser's AirPlay or Cast picker opens: the playing
  // track's address changes to the server's temporary token (and carries on
  // from the same spot), so the device it's handed to never gets the
  // account's own token. Converted streams can't be sent to a device anyway.
  // False when there's no temporary token for this server yet.
  prepareRemote() {
    // (Not another server's track, played from the phone: there's none of it to send.)
    if (this.cast || this.remote || !app.server || this.mediaToken?.key !== tokenKey(app.server) || phoneOnly(this.current)) return false;
    this.useMediaToken = true;
    const t = this.current;
    const deck = this.deck;
    if (!t || !deck.hasSource() || deck.hls) return true;
    const at = deck.el.currentTime || 0;
    const playing = !deck.el.paused;
    const src = this.sourceFor(t, this.transcoding, deck.playback);
    this.cancelTransition();
    this.spare.reset();
    this.switching = playing;
    deck.el.src = src.url;
    deck.el.load();
    // (From the network now, not memory: what was loaded ahead for it isn't
    // this deck's any more.)
    deck.prefetched = deck.recording = null;
    this.setPendingSeek(at);
    if (playing) deck.el.play()?.catch((err) => this.onPlayError(err));
    return true;
  }

  // ---------- reporting ----------

  // `track` is being left for another: Plex hears its playback here has
  // stopped, where it got to, if there was one (its stream loaded here, or
  // held while paused: see qualityChanged).
  endHere(track) {
    if (!track || this.state === 'idle') return;
    const here = this.deck.qid === track.qid ? this.deck.hasSource() : this.heldWhilePaused(track);
    if (here) this.report('stopped', track, this.time, true);
  }

  // Whether `track` is the one held while paused (see qualityChanged).
  heldWhilePaused(track) {
    return !!this.resumeAs && this.resumeAs.qid === track?.qid;
  }

  report(state, track = this.current, time = this.time, force = false) {
    // A player we cast to tells Plex what it plays itself. (Another server's
    // track, played from the phone, isn't this server's to hear of.)
    if (!track || !app.server || !app.settings.reportPlays || this.cast || phoneOnly(track)) return;
    const now = Date.now();
    if (!force && now - this.lastReport < REPORT_EVERY_MS) return;
    this.lastReport = now;
    // As the track's playback, which its stream was started with (the
    // playing one's, if both have it: a queue of one track, repeated).
    const deck = this.deck.qid === track.qid ? this.deck : this.decks.find((d) => d.qid != null && d.qid === track.qid);
    const playback = deck?.playback || (this.heldWhilePaused(track) ? this.resumeAs.playback : null);
    // (Whether it may get there: not while the browser's offline.)
    const sentAt = navigator.onLine === false ? null : Date.now();
    const sent = app.server.timeline(track, state, time * 1000, playback);
    // A track's last report (played to its end from what was loaded ahead,
    // say) that couldn't get there (no answer of the server's under 500):
    // kept, and sent from there (outbox.js), so the play counts as it would
    // have (but not twice: not if Plex has it as played already, as it may
    // from this one, its answer lost), once the connection's back, or in a
    // while, if the server answers again already. (Not once another server's
    // been chosen meanwhile; the same one at another address keeps it.)
    if (state !== 'stopped') return;
    const serverId = app.source?.serverId;
    const stillOnIt = () => !!serverId && app.source?.serverId === serverId;
    sent.then(async (status) => {
      if ((status > 0 && status < 500) || !stillOnIt()) return;
      keepPlayed(track, time * 1000, playback, sentAt);
      const answers = await serverAnswers();
      if (!stillOnIt()) return;
      if (answers) flush();
      else connectionLost();
    });
  }

  // ---------- lock screen / media keys ----------

  setupMediaSession() {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const on = app.settings.mediaSession !== false;
    const set = (action, fn) => {
      try {
        ms.setActionHandler(action, on ? fn : null);
      } catch {
        /* unsupported action */
      }
    };
    const keys = 'media keys, a headset or the system’s media controls';
    set('play', () => this.play(keys));
    set('pause', () => this.pause(keys));
    set('stop', () => this.pause(`${keys} (stop)`));
    set('previoustrack', () => this.prev());
    set('nexttrack', () => this.next());
    set('seekto', (d) => this.seek(d.seekTime));
    set('seekbackward', (d) => this.skipBy(-(d.seekOffset || Number(app.settings.skipBack) || 10)));
    set('seekforward', (d) => this.skipBy(d.seekOffset || Number(app.settings.skipForward) || 30));
  }

  // The cover the lock screen and notification show, where it's on the
  // phone (the Android app: downloads.js): a downloaded track's (there with
  // no connection, and not fetched over mobile data), and another server's
  // ('' where it can't be had). Otherwise null: the server's.
  sessionCover(t) {
    const theirs = phoneThumbUrl(t.thumb);
    if (theirs !== null) return theirs;
    return (coverOnPhone(t) && phoneCover(t.thumb)) || null;
  }

  updateMediaSession() {
    const ms = navigator.mediaSession;
    if (!ms || typeof MediaMetadata === 'undefined') return;
    const t = this.current;
    // (As it is now: see the downloads' change, in the constructor.)
    const phone = t ? this.sessionCover(t) : null;
    this.sessionArt = phone;
    if (!t || !app.server || app.settings.mediaSession === false) {
      ms.metadata = null;
      return;
    }
    const art = (n) => ({ src: phone ?? app.server.art(t.thumb, n), sizes: `${n}x${n}`, type: 'image/jpeg' });
    ms.metadata = new MediaMetadata({
      title: t.title,
      artist: t.artist,
      album: t.album,
      artwork: t.thumb && phone !== '' ? [art(256), art(512)] : [],
    });
  }

  updatePositionState() {
    const ms = navigator.mediaSession;
    const d = this.duration;
    if (!ms?.setPositionState || !d || app.settings.mediaSession === false) return;
    try {
      ms.setPositionState({ duration: d, position: Math.min(this.time, d), playbackRate: this.remote ? 1 : this.speed });
    } catch {
      /* invalid state while loading */
    }
  }

  // ---------- persistence ----------

  storeKey() {
    return app.source ? `player.${app.source.serverId || app.source.uri}` : null;
  }

  // The queue is saved when it changes, and where you are in the track every
  // few seconds as a small separate value: the queue can be 1,500 tracks,
  // too much to write over and over while playing.
  persist(now = false) {
    clearTimeout(this.persistTimer);
    this.persistPending = false;
    if (this.remote) return; // the session keeps its own queue
    const save = () => {
      this.persistPending = false;
      const key = this.storeKey();
      if (!key) return;
      store.set(`${key}.at`, null);
      if (!this.queue.length) return store.set(key, null);
      const from = Math.max(0, this.index - 50);
      const slice = this.queue.slice(from, from + 1500).map(({ qid, sid, addedBy, ...t }) => t);
      store.set(key, {
        queue: slice,
        index: this.index - from,
        position: this.time,
        context: this.context,
        shuffle: this.shuffle,
        repeat: this.repeat,
      });
    };
    if (now) save();
    else {
      this.persistPending = true;
      this.persistTimer = setTimeout(save, SAVE_QUEUE_AFTER_MS);
    }
  }

  savePosition() {
    const key = this.storeKey();
    const t = this.current;
    if (this.remote || !key || !t || !this.deck.hasSource()) return;
    store.set(`${key}.at`, { id: t.id, position: Math.round(this.time * 10) / 10 });
  }

  // Bring back the last queue for this server, paused at the saved position.
  restore() {
    this.reset();
    const key = this.storeKey();
    const saved = key && store.get(key);
    if (!saved?.queue?.length) return;
    this.queue = saved.queue.map(withQid);
    this.original = this.queue.slice();
    this.index = Math.max(0, Math.min(saved.index || 0, this.queue.length - 1));
    this.context = saved.context || null;
    this.shuffle = !!saved.shuffle;
    this.repeat = saved.repeat || 'off';
    const at = store.get(`${key}.at`);
    this.restoredAt = (at && at.id === this.current?.id ? at.position : saved.position) || 0;
    this.state = 'paused';
    this.emit('queue');
    this.emit('mode');
    this.emit('track');
    this.emit('state');
    this.queueTime();
    this.updateMediaSession();
  }

  reset() {
    this.cancelTransition();
    this.cancelRescue();
    this.cancelHold();
    this.qualityLater = false;
    this.resumeAs = null;
    this.loadToken += 1;
    this.loadingQid = null;
    this.setPendingSeek(null);
    for (const d of this.decks) {
      d.el.pause();
      d.reset();
    }
    this.queue = [];
    this.original = null;
    this.index = -1;
    this.context = null;
    this.restoredAt = 0;
    this.state = 'idle';
    this.emit('queue');
    this.emit('track');
    this.emit('state');
    this.queueTime();
    this.updateMediaSession();
  }
}

export const player = new Player();
