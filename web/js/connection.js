// Whether the app can reach its Plex server, as it last found out: lost
// once something it needed from the server couldn't get there (a track, a
// play to report, a rating: the browser's offline, or the server isn't
// answering it), and back once the server answers again. app.js shows it
// (the banner) and asks again every so often meanwhile; the player (a
// track waiting for the connection) and the outbox (plays and ratings kept
// meanwhile: see outbox.js) carry on once it's back.
import { app } from './state.js';
import { reach } from './plex.js';

export const connection = Object.assign(new EventTarget(), { lost: false });

export function connectionLost() {
  if (connection.lost) return;
  connection.lost = true;
  reach.lost = true;
  slowButThere = false;
  connection.dispatchEvent(new Event('lost'));
}

export function connectionBack() {
  if (!connection.lost) return;
  connection.lost = false;
  reach.lost = false;
  connection.dispatchEvent(new Event('back'));
}

// How long a page that has something of its own to show without the server
// (in the Android app, what's on the phone) waits for it first: see inTime.
export const SLOW_MS = 3000;

// Whether the server's answered, if slowly, since it was last out of reach:
// pages then wait for it, as it's there.
let slowButThere = false;
export const waitsForServer = () => slowButThere;

// `promise` (a request of the server's), as such a page waits for it: no
// longer than `ms` (null: as long as it takes), nor once the server's known
// to be out of reach (a phone that's left the Wi-Fi can't reach a server at
// home, and isn't told so: its requests aren't refused, they're never
// answered). Given up on, it's an error, as a request that didn't reach the
// server is (`slow`), with the request itself (`later`), which carries on:
// answered after all, the server's there, and pages wait for it from then on
// (till it's next out of reach).
export function inTime(promise, ms = SLOW_MS) {
  return new Promise((resolve, reject) => {
    let over = false;
    const giveUp = () => {
      if (over) return;
      over = true;
      clean();
      reject(Object.assign(new Error('Your server didn’t answer in time.'), { network: true, slow: true, later: promise }));
    };
    const timer = ms !== null && !slowButThere ? setTimeout(giveUp, ms) : 0;
    const clean = () => {
      clearTimeout(timer);
      connection.removeEventListener('lost', giveUp);
    };
    connection.addEventListener('lost', giveUp);
    promise.then(
      (value) => {
        if (over) {
          if (!connection.lost) slowButThere = true;
          return;
        }
        over = true;
        clean();
        resolve(value);
      },
      (err) => {
        if (over) return;
        over = true;
        clean();
        reject(err);
      },
    );
    if (connection.lost) giveUp();
  });
}

// The same, given up on only once the server's known to be out of reach.
export const untilLost = (promise) => inTime(promise, null);

// A request (as plex.js throws them) that didn't reach a Plex server that
// could answer it: no answer at all, or one from in between (the
// container's /pms/ proxy while your Plex server is down or restarting, a
// 502 or a 503, say, or an answer that isn't Plex's, as a Wi-Fi sign-in
// page's isn't), or from another Plex server at its address (`other`: see
// plex.js checkIdentity), or a server not working (a 500).
export const unreachable = (err) => !!err?.network || !!err?.unreadable || !!err?.other || err?.status >= 500;

// Whether the server answers right now: any answer from it, even a
// refusal, says it's there (but not one from in between, nor from another
// server at its address: see unreachable). Not while the browser says it's
// offline (and never from the browser's cache).
export async function serverAnswers() {
  const s = app.server;
  if (navigator.onLine === false || !s) return false;
  try {
    await s.checkIdentity({ timeout: 5000, cache: 'no-store' });
    return true;
  } catch (err) {
    // (Plex says who it is to anyone: a refusal there, 401, 403 or 404, is
    // from something in between, a proxy's or a firewall's, not the server.)
    return !unreachable(err) && !(err.status >= 400 && err.status < 500);
  }
}

// A request that failed for want of the connection (`err`, as plex.js
// throws them), rather than the server saying no: and the server isn't
// answering now either.
export async function offlineFor(err) {
  if (!unreachable(err)) return false;
  if (await serverAnswers()) return false;
  connectionLost();
  return true;
}
