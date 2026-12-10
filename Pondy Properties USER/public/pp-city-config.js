/*
 * City Settings on the Pondy Property website (10 Dec 2026, same as Rent
 * Pondy's rp-city-config.js). Loaded from index.html before the app bundle.
 * When the admin turns the Chennai section OFF
 * (GET /PPC/PPC/platform-config -> chennaiEnabled:false):
 *   - /chennai... pages go to /pondicherry...,
 *   - /login and /login/chennai go to /login/pondicherry (that page has no
 *     city step),
 *   - the stored city is set to Pondicherry,
 *   - the Pondicherry / Chennai switch bar is hidden.
 * The last answer is remembered (localStorage ppChennaiOff) so this happens
 * before the first paint; the server is asked again on every load.
 * The server stops splitting lists by city by itself, so this is only the look.
 */
(function () {
  var FLAG = 'ppChennaiOff';
  var off = false;
  var observer = null;
  var queued = false;

  function target(p) {
    if (/^\/chennai(\/|$)/i.test(p)) return '/pondicherry' + p.slice(8);
    if (/^\/login\/?$/i.test(p) || /^\/login\/chennai\/?$/i.test(p)) return '/login/pondicherry';
    return null;
  }

  function redirectIfNeeded() {
    if (!off) return false;
    var t = target(location.pathname);
    if (!t) return false;
    location.replace(t + location.search + location.hash);
    return true;
  }

  function hideSwitch() {
    queued = false;
    var buttons = document.querySelectorAll('button[aria-pressed]');
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      if (/Chennai/.test(b.textContent || '') && b.parentElement && b.parentElement.style.display !== 'none') {
        b.parentElement.style.display = 'none';
      }
    }
  }

  function queueHide() {
    if (queued) return;
    queued = true;
    (window.requestAnimationFrame || setTimeout)(hideSwitch);
  }

  // In-app links (React Router) change the address without a page load.
  function hookHistory() {
    if (hookHistory.done || !window.history) return;
    hookHistory.done = true;
    ['pushState', 'replaceState'].forEach(function (name) {
      var orig = history[name];
      if (typeof orig !== 'function') return;
      history[name] = function () {
        var r = orig.apply(this, arguments);
        if (off) setTimeout(redirectIfNeeded, 0);
        return r;
      };
    });
    window.addEventListener('popstate', function () { if (off) redirectIfNeeded(); });
  }

  function apply(isOff) {
    off = isOff;
    if (!off) {
      if (observer) { observer.disconnect(); observer = null; }
      return;
    }
    try { localStorage.setItem('activeBase', 'PY'); } catch (e) { /* private mode */ }
    hookHistory();
    if (redirectIfNeeded()) return;
    queueHide();
    if (!observer && window.MutationObserver) {
      observer = new MutationObserver(queueHide);
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  var cached = false;
  try { cached = localStorage.getItem(FLAG) === '1'; } catch (e) { /* ignore */ }
  apply(cached);

  try {
    fetch('/PPC/PPC/platform-config', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || typeof d.chennaiEnabled !== 'boolean') return;
        var isOff = d.chennaiEnabled === false;
        try { localStorage.setItem(FLAG, isOff ? '1' : '0'); } catch (e) { /* ignore */ }
        if (isOff !== cached) {
          if (!isOff) { location.reload(); return; } // bring the switch back
          apply(true);
        }
      })
      .catch(function () { /* keep the cached choice */ });
  } catch (e) { /* very old browser */ }
})();
