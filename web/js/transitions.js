// What the player needs to move from one track to the next the way Plexamp
// does: where the music in a track really starts and ends (from the
// server's loudness analysis, so silence before and after can be skipped),
// whether two tracks follow each other on an album (those play gaplessly,
// without a fade), and whether this browser lets a page fade audio at all.

// About two loudness samples a second, at least 160 (the waveform needs
// that many) and at most 1,000 (an hour-long mix). The waveform asks for the
// same number, so both share one request.
export function levelSamples(durationMs) {
  return Math.max(160, Math.min(1000, Math.round((durationMs || 0) / 500)));
}

// A track's audio stream, from its full details (Plex's: trackDetail), or
// null: where its loudness analysis is.
export const audioStream = (detail) => (detail?.Media?.[0]?.Part?.[0]?.Stream || []).find((x) => x.streamType === 2) || null;

// A track's gains (dB), from its audio stream: { track, album } (either
// null where Plex hasn't got it), or null where it isn't analysed. See
// player.js levelFor.
export function gainsFrom(stream) {
  const num = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const loudness = num(stream?.loudness);
  const track = num(stream?.gain) ?? (loudness == null ? null : -18 - loudness);
  const album = num(stream?.albumGain);
  return track == null && album == null ? null : { track, album };
}

// Quiet endings: the last stretch of a track's music, all well under the
// track's loud part, however long: a fade-out, a hushed outro with a beat
// ticking on under it, or a last chord's dying away. "Smart" fades start
// there, and last until the music ends (see quietChange); the "Quiet
// endings" setting picks how far under, in dB.
export const QUIET_ENDINGS = { soft: 15, quiet: 20, hushed: 25 };

// Cold endings: music that stops while it's still loud (a band's last chord
// cut dead, a final hit) rather than dying away. The music's loud where
// it's within LOUD_DROP dB of the track's loud part, and an ending's cold
// where it was loud at most COLD_TAIL seconds (or one sample) before its
// music ends. Smart fades leave those alone: a fade over a song's last
// seconds, as it ends with a bang, is heard (see player.js nextPlan).
const LOUD_DROP = 10;
const COLD_TAIL = 1;

// The middle one of a sample and its neighbours: a lone louder sample (a
// drum hit) doesn't break up a quiet stretch.
function middleOf(v, i) {
  const a = v[Math.max(0, i - 1)];
  const b = v[i];
  const c = v[Math.min(v.length - 1, i + 1)];
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
}

// Where the music starts and ends, in seconds: { start, end, quietFrom,
// loudUntil, cold }. Silence is anything well below the loud part of the
// track (35 dB under it, and never louder than -65 dB), so a quiet piece's
// quiet passages still count as music. Gaps under a second aren't worth
// skipping and are kept. quietFrom: where each kind of quiet ending
// (QUIET_ENDINGS) starts, null for the ones this track doesn't have.
// loudUntil: where the music was last loud; cold: whether it ends there,
// with a bang (see LOUD_DROP).
export function audibleSpan(values, durationSec) {
  if (!Array.isArray(values) || values.length < 8 || !(durationSec > 0)) return null;
  const v = values.map((x) => (Number.isFinite(x) ? x : -200));
  const sorted = [...v].sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.75)];
  if (loud < -90) return null; // nothing but silence: leave it alone
  const quiet = Math.max(loud - 35, -65);
  const step = durationSec / v.length;
  const first = v.findIndex((x) => x > quiet);
  let last = v.length - 1;
  while (last > 0 && v[last] <= quiet) last -= 1;
  if (first < 0) return null;
  // One sample of margin either side: a sample covers `step` seconds.
  let start = Math.max(0, (first - 1) * step);
  let end = Math.min(durationSec, (last + 2) * step);
  if (start < 1) start = 0;
  if (durationSec - end < 1) end = durationSec;
  if (end - start < Math.min(10, durationSec / 2)) return null; // doesn't look like music: don't trust it
  // Each kind of quiet ending: back from the music's last sample while it
  // stays that far under the loud part. (Music that's still louder than that
  // as it stops hasn't got one.)
  const quietFrom = {};
  for (const [kind, drop] of Object.entries(QUIET_ENDINGS)) {
    const under = loud - drop;
    let q = last;
    while (q > first && middleOf(v, q) <= under) q -= 1;
    quietFrom[kind] = q > first && q < last ? Math.min(end, (q + 1) * step) : null;
  }
  // Back from the music's last sample to its last loud one. (Sample by
  // sample: a final hit is loud, alone or not.)
  let loudTo = last;
  while (loudTo > first && v[loudTo] < loud - LOUD_DROP) loudTo -= 1;
  const loudUntil = Math.min(end, (loudTo + 1) * step);
  const cold = (last - loudTo) * step <= Math.max(COLD_TAIL, step);
  return { start, end, quietFrom, loudUntil, cold };
}

// Smart's change of track over a quiet ending (see player.js nextPlan): for
// a track whose ending is `span` (audibleSpan's), with Quiet endings at
// `kind`, { at, fade }: where the next track starts to fade in as this one
// fades out (seconds into this one), and for how long. Null where there's
// none, and the track plays out: it's loud to the last (a song that ends
// with a bang), or isn't quiet enough as its music ends, or its ending
// isn't known.
// The fade starts where the ending's gone quiet enough, but no more than
// MAX_QUIET_LEAD seconds before the music ends (at `end`), nor in the
// track's first half (nor before `from`, where the track is, where that's
// later: the fade's due already). It lasts until the music ends, so the
// next one reaches full volume as this one dies away: a slow fade-out's
// fade is long, a last chord's short. At most a third of the next track
// (`nextLen`).
export const MAX_QUIET_LEAD = 30;
export function quietChange(span, kind, { end = span?.end, from = 0, nextLen = Infinity } = {}) {
  const quietFrom = span && !span.cold ? span.quietFrom?.[kind] : null;
  if (quietFrom == null || !(end > quietFrom)) return null;
  const at = Math.max(quietFrom, end - MAX_QUIET_LEAD, end / 2, from < end ? from : 0);
  return { at, fade: Math.max(0.25, Math.min(end - at, nextLen / 3)) };
}

// Which reading of the analysis audibleSpan gives. What's kept on this
// device (loudness.js) from an earlier reading is still used where the
// server can't be asked, and read again where it can. Raise it whenever
// audibleSpan reads tracks differently.
export const ANALYSIS = 1;

// What's known of a track's loudness, as it's kept on this device
// (loudness.js), and back: { span, gains, v, day }, where span is
// audibleSpan's (null: the server hasn't analysed it, or what it has
// doesn't look like music; undefined: not asked yet), gains is gainsFrom's
// (likewise), v the ANALYSIS it was read with, and day the day it was
// learnt (days since 1970). Kept as [v, day, span, gains], times and gains
// to a hundredth: 0 for null, -1 for undefined.
const hundredth = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const numberOr = (x, or = null) => (typeof x === 'number' && Number.isFinite(x) ? x : or);
export function packLoudness({ span, gains, v = ANALYSIS, day = 0 }) {
  const q = span?.quietFrom || {};
  const s = span === undefined ? -1 : !span ? 0 : [span.start, span.end, q.soft, q.quiet, q.hushed, span.loudUntil].map(hundredth).concat(span.cold ? 1 : 0);
  const g = gains === undefined ? -1 : !gains ? 0 : [hundredth(gains.track), hundredth(gains.album)];
  return [v, day, s, g];
}

// (Anything that isn't as packLoudness keeps it: null.)
export function unpackLoudness(p) {
  if (!Array.isArray(p) || p.length < 4 || numberOr(p[0]) == null || numberOr(p[1]) == null) return null;
  const [v, day, s, g] = p;
  let span;
  if (s === 0) span = null;
  else if (Array.isArray(s) && s.length >= 7 && numberOr(s[0]) != null && numberOr(s[1]) != null) {
    span = { start: s[0], end: s[1], quietFrom: { soft: numberOr(s[2]), quiet: numberOr(s[3]), hushed: numberOr(s[4]) }, loudUntil: numberOr(s[5], s[1]), cold: s[6] === 1 };
  } else if (s !== -1) return null;
  let gains;
  if (g === 0) gains = null;
  else if (Array.isArray(g) && g.length >= 2 && (numberOr(g[0]) != null || numberOr(g[1]) != null)) gains = { track: numberOr(g[0]), album: numberOr(g[1]) };
  else if (g !== -1) return null;
  return { v, day, span, gains };
}

// The next track on the same album, in order (the first track of the next
// disc counts too): albums are played as they were made, without a fade.
export function followsOnAlbum(a, b) {
  if (!a?.albumId || a.albumId !== b?.albumId) return false;
  const da = a.disc ?? 1;
  const db = b.disc ?? 1;
  if (a.index == null || b.index == null) return false;
  return (db === da && b.index === a.index + 1) || (db === da + 1 && b.index === 1);
}

// Some browsers (Safari on iPhone and iPad) don't let a page change an audio
// element's volume, so there's no fading there.
export const canFade = (() => {
  try {
    const a = new Audio();
    a.volume = 0.5;
    return Math.abs(a.volume - 0.5) < 0.01;
  } catch {
    return false;
  }
})();
