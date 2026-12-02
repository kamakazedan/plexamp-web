// How the player reads a track's ending from Plex's loudness analysis
// (audibleSpan in web/js/transitions.js), for endings shaped like real
// songs': four minutes long, so about two samples a second, as Plex's
// analysis comes for one. Smart crossfades go by it (player.js nextPlan): a
// song that ends cold isn't faded, one that fades out is.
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
const { audibleSpan, levelSamples } = await import('../web/js/transitions.js');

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
