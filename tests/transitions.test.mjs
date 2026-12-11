// How the player reads a track's ending from Plex's loudness analysis
// (audibleSpan in web/js/transitions.js), for endings shaped like real
// songs': four minutes long, so about two samples a second, as Plex's
// analysis comes for one. Smart crossfades go by it (quietChange, and
// player.js nextPlan): a song that ends cold isn't faded; one that dies
// away is, from where it's quiet enough, for as long as its ending lasts.
//
//   node --test tests/transitions.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

// (What js/transitions.js and what it imports need of a browser as they load.)
const kept = new Map();
globalThis.localStorage ??= {
  getItem: (key) => (kept.has(key) ? kept.get(key) : null),
  setItem: (key, value) => kept.set(key, String(value)),
  removeItem: (key) => kept.delete(key),
  key: (i) => [...kept.keys()][i] ?? null,
  get length() {
    return kept.size;
  },
};
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
const { audibleSpan, levelSamples, packLoudness, unpackLoudness, gainsFrom, quietChange, MAX_QUIET_LEAD, ANALYSIS } = await import('../web/js/transitions.js');

const SECONDS = 240;

// A song's loudness curve (dB): a short quiet intro, then a loud body
// between -9 and -13 dB, and the ending `end(t, level)` gives, where t is
// seconds from the end of the file. (The same every time: no randomness.)
function song(end) {
  const n = levelSamples(SECONDS * 1000);
  const step = SECONDS / n;
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) * step;
    let level = -9 - 4 * Math.abs(Math.sin(i * 1.7));
    if (t < 2) level -= 20 * (1 - t / 2);
    return end(SECONDS - t, level);
  });
}

const silence = -120;

test('a song that stops dead at the end of its file ends cold', () => {
  const span = audibleSpan(song((_, level) => level), SECONDS);
  assert.equal(span.cold, true);
  assert.equal(span.end, SECONDS);
});

test('one that stops dead with 3 seconds of silence after it ends cold, where its music does', () => {
  const span = audibleSpan(song((left, level) => (left > 3 ? level : silence)), SECONDS);
  assert.equal(span.cold, true);
  assert.ok(span.end > 237 && span.end <= 238, `${span.end}`);
});

test('a last hit ringing for a second, then silence, ends cold', () => {
  const span = audibleSpan(song((left, level) => (left > 3 ? level : left > 2 ? -9 - 30 * (3 - left) : silence)), SECONDS);
  assert.equal(span.cold, true);
});

test('a quiet outro with a last hit at the very end ends cold (the hit is heard, not faded)', () => {
  const span = audibleSpan(song((left, level) => (left > 15 ? level : left > 0.5 ? -32 : -10)), SECONDS);
  assert.equal(span.cold, true);
});

test('a last chord ringing out for 3 seconds doesn\'t end cold: it was last loud as it began to die away', () => {
  const span = audibleSpan(song((left, level) => (left > 4 ? level : left > 1 ? -9 - 12 * (4 - left) : silence)), SECONDS);
  assert.equal(span.cold, false);
  assert.ok(span.loudUntil >= 236.5 && span.loudUntil <= 237.5, `${span.loudUntil}`);
});

test('a 4-second fade-out doesn\'t end cold', () => {
  const span = audibleSpan(song((left, level) => (left > 4 ? level : level - 10 * (4 - left))), SECONDS);
  assert.equal(span.cold, false);
  assert.ok(span.loudUntil < SECONDS - 2.5, `${span.loudUntil}`);
});

test('an 8-second fade-out doesn\'t end cold, and has a quiet ending', () => {
  const span = audibleSpan(song((left, level) => (left > 8 ? level : level - 6 * (8 - left))), SECONDS);
  assert.equal(span.cold, false);
  assert.ok(span.quietFrom.quiet > SECONDS - 6 && span.quietFrom.quiet < SECONDS - 3, `${span.quietFrom.quiet}`);
});

test('a quiet outro with a beat ticking on under it (12 dB down) doesn\'t end cold, and is a quiet ending', () => {
  // (A beat every 2 seconds, to its last: the sample it falls in is louder.)
  const span = audibleSpan(song((left, level) => (left > 15 ? level : Math.round(left * 2) % 4 === 0 ? -22 : -34)), SECONDS);
  assert.equal(span.cold, false);
  assert.ok(span.quietFrom.quiet != null && span.quietFrom.quiet <= SECONDS - 14, `${span.quietFrom.quiet}`);
});

test('a song measured over long windows (its stop smeared over 3 seconds) still ends cold', () => {
  // (Loudness over the last 3 seconds of sound: it falls only as the window
  // fills with silence.)
  const span = audibleSpan(song((left, level) => (left > 4 ? level : left > 1 ? level + 10 * Math.log10(Math.max(1e-9, (left - 1) / 3)) : silence)), SECONDS);
  assert.equal(span.cold, true);
});

// Smart's fade over a song's ending (quietChange), with Quiet endings at
// "quiet" (20 dB under the song's loud part) unless it says otherwise: none
// where it ends loud, else from where it's quiet enough until its music
// ends, so its length is the ending's own.
const fadeOut = (secs) => (left, level) => (left > secs ? level : level - (30 / secs) * (secs - left));
const change = (end, kind = 'quiet', more = {}) => {
  const span = audibleSpan(song(end), SECONDS);
  return { span, change: quietChange(span, kind, { nextLen: SECONDS, ...more }) };
};

test('Smart: a song that ends with a bang gets no fade: it plays out (and so does one with a last hit after a quiet outro)', () => {
  assert.equal(change((_, level) => level).change, null);
  assert.equal(change((left, level) => (left > 15 ? level : left > 0.5 ? -32 : -10)).change, null);
});

test('Smart: one whose softer outro stops dead, never as quiet as Quiet endings asks, gets no fade either', () => {
  const { span, change: c } = change((left, level) => (left > 15 ? level : left > 3 ? -24 : silence));
  assert.equal(span.cold, false);
  assert.equal(c, null);
});

test('Smart: a fade-out: the fade starts where it\'s as quiet as Quiet endings asks, and lasts until its music ends', () => {
  const at = {};
  for (const kind of ['soft', 'quiet', 'hushed']) {
    const { span, change: c } = change(fadeOut(10), kind);
    assert.ok(c, kind);
    assert.equal(c.at, span.quietFrom[kind], kind);
    assert.ok(Math.abs(c.at + c.fade - span.end) < 1e-9, `${kind}: ${c.at} + ${c.fade} vs ${span.end}`);
    at[kind] = c.at;
  }
  assert.ok(at.soft < at.quiet && at.quiet < at.hushed, JSON.stringify(at));
  assert.equal(change(fadeOut(10), 'off').change, null);
});

test('Smart: the fade\'s length follows the song: a slow fade-out\'s is long, a quick one\'s short, a last chord dying away\'s no longer', () => {
  const slow = change(fadeOut(20)).change;
  const quick = change(fadeOut(6)).change;
  const chord = change((left, level) => (left > 4 ? level : left > 1 ? -9 - 12 * (4 - left) : silence)).change;
  assert.ok(slow && quick && chord, JSON.stringify({ slow, quick, chord }));
  assert.ok(slow.fade > 2 * quick.fade && quick.fade >= chord.fade, JSON.stringify({ slow, quick, chord }));
  assert.ok(slow.fade >= 7 && chord.fade <= 2.5, JSON.stringify({ slow, chord }));
});

test('Smart: a long quiet outro: the next starts no more than 30 s before its music ends, and fades in until then', () => {
  const { span, change: c } = change((left, level) => (left > 50 ? level : Math.round(left * 2) % 4 === 0 ? -22 : -34));
  assert.ok(span.quietFrom.quiet <= span.end - 49, `${span.quietFrom.quiet}`);
  assert.equal(c.at, span.end - MAX_QUIET_LEAD);
  assert.equal(c.fade, MAX_QUIET_LEAD);
  // (No longer than a third of the next track.)
  assert.equal(quietChange(span, 'quiet', { nextLen: 60 }).fade, 20);
});

test('Smart: due already (the song moved into its ending): from where it is, until its music ends', () => {
  const { span } = change(fadeOut(20));
  const from = span.end - 3;
  assert.deepEqual(quietChange(span, 'quiet', { from, nextLen: SECONDS }), { at: from, fade: 3 });
  // (Not yet due: as it was.)
  assert.equal(quietChange(span, 'quiet', { from: 100, nextLen: SECONDS }).at, span.quietFrom.quiet);
});

// What's kept on this device of a track's loudness (loudness.js), so a
// downloaded track has it with no connection: kept and read back as it was
// (to a hundredth), what isn't known (undefined) apart from what the server
// hasn't analysed (null), and anything that isn't as it keeps it, not taken.
test('what\'s kept of a track\'s loudness reads back as it was', () => {
  const span = audibleSpan(song((left, level) => (left > 15 ? level : Math.round(left * 2) % 4 === 0 ? -22 : -34)), SECONDS);
  const gains = gainsFrom({ gain: '-3.771', albumGain: -4.2, loudness: -14.2 });
  const back = unpackLoudness(JSON.parse(JSON.stringify(packLoudness({ span, gains, day: 20432 }))));
  assert.deepEqual(back.gains, { track: -3.77, album: -4.2 });
  assert.equal(back.v, ANALYSIS);
  assert.equal(back.day, 20432);
  for (const k of ['start', 'end', 'loudUntil']) assert.ok(Math.abs(back.span[k] - span[k]) <= 0.005, k);
  for (const k of ['soft', 'quiet', 'hushed']) assert.ok(span.quietFrom[k] == null ? back.span.quietFrom[k] === null : Math.abs(back.span.quietFrom[k] - span.quietFrom[k]) <= 0.005, k);
  assert.equal(back.span.cold, span.cold);
  const cold = audibleSpan(song((_, level) => level), SECONDS);
  assert.equal(unpackLoudness(packLoudness({ span: cold, gains: null })).span.cold, true);
});

test('...not analysed (null) is kept apart from not asked yet (undefined)', () => {
  assert.deepEqual(unpackLoudness(packLoudness({ span: null, gains: null, day: 1 })), { v: ANALYSIS, day: 1, span: null, gains: null });
  assert.deepEqual(unpackLoudness(packLoudness({ gains: { track: -2, album: null }, day: 1 })), { v: ANALYSIS, day: 1, span: undefined, gains: { track: -2, album: null } });
  assert.deepEqual(unpackLoudness(packLoudness({ span: null, day: 1 })), { v: ANALYSIS, day: 1, span: null, gains: undefined });
  // (Gains from the track's loudness where Plex gives no gain: to -18 LUFS.)
  assert.deepEqual(gainsFrom({ loudness: -8 }), { track: -10, album: null });
  assert.equal(gainsFrom({}), null);
  assert.equal(gainsFrom(null), null);
});

test('...and what isn\'t as it\'s kept isn\'t taken', () => {
  for (const bad of [null, 'x', [], [1], [1, 2, 3], ['1', 2, 0, 0], [1, 2, 'x', 0], [1, 2, 0, 'y'], [1, 2, [0, null, 1, 2, 3, 4, 0], 0], [1, 2, [1, 2], 0]]) {
    assert.equal(unpackLoudness(bad), null, JSON.stringify(bad));
  }
});
