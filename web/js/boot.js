// Opening the page: nothing shows till every one of the player's own scripts
// has arrived (js/app.js and each module it imports, some 65 of them), and
// it's all unstyled without css/app.css. Where one doesn't arrive (a
// connection that drops, or a change of network as the page opens, Wi-Fi to
// mobile data, say, which has the browser give up on what it was still
// fetching), the page would stay that way, with nothing to tap. So it's
// opened again, once, as soon as its address answers; and where that doesn't
// work either, or nothing has started 20 seconds on, it says so, with a way
// to try again.
//
// A plain script, not a module, so it runs whatever happens to those; the
// app says it's started (window.pwBoot.started(), in app.js). In the Android
// app the player's files come from the phone, so only one it hadn't saved
// could fail.
(() => {
  const OPENED_AGAIN = 'pw-opened-again';
  let started = false;

  // The stylesheet arrived: what it sets is set. (This script waits for it,
  // so by now it has, or has failed.)
  const styled = () => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() !== '';
  const whole = () => started && styled();

  const show = (text) => {
    if (started || document.getElementById('boot-failed')) return;
    const offline = navigator.onLine === false;
    const box = document.createElement('div');
    box.id = 'boot-failed';
    box.className = 'error-state';
    const line = document.createElement('p');
    line.textContent = offline ? 'You’re offline.' : text;
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn btn-secondary';
    again.textContent = 'Try again';
    again.addEventListener('click', () => location.reload());
    box.append(line, again);
    (document.getElementById('main') || document.body || document.documentElement).append(box);
    // (And by itself once there's a connection again, unless it's started.)
    if (offline) window.addEventListener('online', () => started || location.reload(), { once: true });
  };

  // Not opened again in the last half minute: once more wouldn't do better.
  // (Nor where the browser keeps nothing for the tab, to be sure it's once.)
  const mayOpenAgain = () => {
    try {
      if (Date.now() - (Number(sessionStorage.getItem(OPENED_AGAIN)) || 0) < 30000) return false;
      sessionStorage.setItem(OPENED_AGAIN, String(Date.now()));
      return true;
    } catch {
      return false;
    }
  };

  // The page's own address answers (else opening it again would only show
  // the browser's own error page).
  const answers = () =>
    fetch(location.pathname, { method: 'HEAD', cache: 'no-store', signal: window.AbortSignal?.timeout?.(5000) }).then(
      (r) => r.ok,
      () => false,
    );

  const failed = async () => {
    if (mayOpenAgain()) {
      for (const wait of [1000, 2000, 4000]) {
        await new Promise((resolve) => setTimeout(resolve, wait));
        if (whole()) return;
        if ((await answers()) && !whole()) return location.reload();
      }
    }
    show('Couldn’t load the player.');
  };

  // (The app's modules have all run, or failed, by DOMContentLoaded: one
  // still on its way holds it up, which is what the 20 seconds are for.)
  const slow = setTimeout(() => show('Couldn’t load the player.'), 20000);
  document.addEventListener('DOMContentLoaded', () => whole() || failed());

  window.pwBoot = {
    started() {
      started = true;
      clearTimeout(slow);
      document.getElementById('boot-failed')?.remove();
    },
  };
})();
