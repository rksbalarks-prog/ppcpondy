/*!
 * Pondy admin switch - one bar in all 4 admin panels:
 *   Matrimony (PM Admin) | Rent Pondy | Pondy Property | Pondy Job
 * The SAME file is served by all four admins (owner, 15 Dec 2026). Change it
 * in one place and copy it to the other three:
 *   PM Admin        js/pondy-admin-switch.js
 *   Rent Pondy      Rent_Pondy Admin/public/pondy-admin-switch.js
 *   Pondy Property  Pondy Properties ADMIN/public/pondy-admin-switch.js
 *   Pondy Job       jobs/admin/public/pondy-admin-switch.js
 *
 * Load it with:  <script src=".../pondy-admin-switch.js" data-app="rp" defer></script>
 *   data-app    pm | rp | pp | pj   (which admin this is)
 *   data-allow  "1" = the page already checked who may see it (PM prints
 *               the tag for anyone signed in)
 *   data-mount  CSS selector to draw the bar INSIDE (PM header); without it
 *               the bar floats at the top centre of the page
 *   data-api    PJ only: API base for /admin/auth/me (default /api)
 *
 * Who sees it: every signed-in staff member (owner, 15 Dec 2026).
 *   PM  printed by the PHP layout for anyone signed in
 *   RP  dashboard pages, signed in (adminToken / adminName in localStorage)
 *   PP  dashboard pages, signed in (adminToken / adminName in localStorage)
 *   PJ  GET /admin/auth/me answers (session cookie)
 * ONE LOGIN: a tap asks this admin's own server to sign "this is me" and
 * goes through the Pondicherry Matrimony admin, which applies the owner's
 * Admin Access rules (what each role becomes in each admin) and signs the
 * person in on the other side - see PM protected/components/AdminHub.php.
 * No access = a page that says so. The other admin opens in its own tab (one
 * named tab per admin, reused). No password or token is read or sent here
 * beyond this admin's own session.
 */
(function () {
  'use strict';
  if (window.__pondyAdminSwitch) return;
  window.__pondyAdminSwitch = true;

  var me = document.currentScript || (function () {
    var s = document.getElementsByTagName('script');
    for (var i = s.length - 1; i >= 0; i--) {
      if ((s[i].src || '').indexOf('pondy-admin-switch') !== -1) return s[i];
    }
    return null;
  })();
  if (!me) return;

  var APP = (me.getAttribute('data-app') || '').toLowerCase();
  var ALLOW = me.getAttribute('data-allow') === '1';
  var MOUNT = me.getAttribute('data-mount') || '';
  var API = me.getAttribute('data-api') || '/api';

  var APPS = [
    { key: 'pm', name: 'Matrimony', full: 'Pondicherry Matrimony admin',
      url: 'https://admin.pondicherrymatrimony.com/', color: '#2e7d32', logo: 'data:image/png;base64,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' },
    { key: 'rp', name: 'Rent', full: 'Rent Pondy admin',
      url: 'https://rentpondy.com/process/', color: '#1f8a3b', logo: 'data:image/png;base64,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' },
    { key: 'pp', name: 'Property', full: 'Pondy Property admin',
      url: 'https://pondyproperty.com/process/', color: '#30747F', logo: 'data:image/png;base64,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' },
    { key: 'pj', name: 'Jobs', full: 'Pondy Job admin',
      url: 'https://pondyjob.com/admin/', color: '#E91E63', logo: 'data:image/png;base64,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' }
  ];
  var known = false;
  for (var a = 0; a < APPS.length; a++) if (APPS[a].key === APP) known = true;
  if (!known) return;

  var MIN_KEY = 'pondyAdminSwitch.min';

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }

  /* ---------- who may see it ---------- */

  // RP + PP: the dashboard pages only (the login page is /process/admin),
  // signed in - any role.
  function nodeAdminOk() {
    if (location.pathname.indexOf('/dashboard') === -1) return false;
    return !!(lsGet('adminToken') && lsGet('adminName'));
  }

  // PJ: ask the server once per page view of a non-login page (any role).
  var pjState = null; // null = not asked, 'wait', true, false
  function pjOk() {
    if (/\/login\/?$/.test(location.pathname)) { pjState = null; return false; }
    if (pjState === true || pjState === false) return pjState;
    if (pjState === 'wait') return false;
    pjState = 'wait';
    var done = function (ok) { pjState = ok; refresh(); };
    try {
      var x = new XMLHttpRequest();
      x.open('GET', API.replace(/\/$/, '') + '/admin/auth/me', true);
      x.withCredentials = true;
      x.onreadystatechange = function () {
        if (x.readyState !== 4) return;
        if (x.status !== 200) return done(false);
        try {
          var j = JSON.parse(x.responseText);
          var d = (j && j.data) || j || {};
          if (d.admin) d = d.admin;
          done(!!(d && d.id));
        } catch (e) { done(false); }
      };
      x.send();
    } catch (e) { done(false); }
    return false;
  }

  function allowed() {
    if (ALLOW) return true;
    if (APP === 'rp' || APP === 'pp') return nodeAdminOk();
    if (APP === 'pj') return pjOk();
    return false;
  }

  /* ---------- drawing ---------- */

  var CSS = '' +
    '#pondy-admin-switch{font:600 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;' +
      'display:flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:#fff;' +
      'border:1px solid rgba(0,0,0,.12);box-shadow:0 4px 16px rgba(0,0,0,.14);color:#333;box-sizing:border-box}' +
    '#pondy-admin-switch *{box-sizing:border-box}' +
    '#pondy-admin-switch.pas-float{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:1040}' +
    '#pondy-admin-switch.pas-inline{display:inline-flex;margin:9px 6px 0;box-shadow:none;vertical-align:top}' +
    '#pondy-admin-switch .pas-lbl{padding:0 8px 0 9px;color:#777;font-weight:700;letter-spacing:.04em;font-size:10px;text-transform:uppercase}' +
    '#pondy-admin-switch a.pas-app,#pondy-admin-switch span.pas-app{display:inline-flex;align-items:center;gap:6px;' +
      'height:28px;padding:0 11px 0 4px;border-radius:999px;color:#333;text-decoration:none;white-space:nowrap;' +
      'transition:background-color .15s ease,color .15s ease}' +
    '#pondy-admin-switch a.pas-app:hover{background:#f1f3f4;color:#111}' +
    '#pondy-admin-switch a.pas-app:focus-visible,#pondy-admin-switch button.pas-min:focus-visible{outline:2px solid #1a73e8;outline-offset:1px}' +
    '#pondy-admin-switch .pas-app img{width:20px;height:20px;border-radius:6px;display:block;flex:none}' +
    '#pondy-admin-switch span.pas-app.pas-on{color:#fff;cursor:default}' +
    '#pondy-admin-switch .pas-ext{opacity:.45;font-size:10px;margin-left:-2px}' +
    '#pondy-admin-switch button.pas-min{border:0;background:transparent;color:#888;width:24px;height:24px;border-radius:50%;' +
      'cursor:pointer;font:700 13px/24px Arial,sans-serif;padding:0;margin-left:1px}' +
    '#pondy-admin-switch button.pas-min:hover{background:#f1f3f4;color:#333}' +
    '#pondy-admin-switch.pas-small .pas-app:not(.pas-on),#pondy-admin-switch.pas-small .pas-lbl{display:none}' +
    '#pondy-admin-switch.pas-small span.pas-app.pas-on{padding-right:6px}' +
    '#pondy-admin-switch.pas-small span.pas-app.pas-on b{display:none}' +
    '@media (max-width:767px){' +
      '#pondy-admin-switch .pas-lbl,#pondy-admin-switch .pas-app b,#pondy-admin-switch .pas-ext{display:none}' +
      '#pondy-admin-switch a.pas-app,#pondy-admin-switch span.pas-app{padding:0 4px}' +
      '#pondy-admin-switch.pas-float{top:auto;bottom:10px}' +
    '}' +
    '@media print{#pondy-admin-switch{display:none!important}}' +
    '@media (prefers-reduced-motion:reduce){#pondy-admin-switch a.pas-app{transition:none}}';

  /* ---------- the one-login hop (RP / PP / PJ; PM is a plain link) ---------- */

  var SELF = null;
  for (var q = 0; q < APPS.length; q++) if (APPS[q].key === APP) SELF = APPS[q];

  // A second tap on the same admin within 3 s only brings its tab forward
  // (two hops at once would race each other for the same sign-in).
  var busy = {};
  function tooSoon(key) {
    var t = new Date().getTime();
    if (busy[key] && t - busy[key] < 3000) return true;
    busy[key] = t;
    return false;
  }
  function focusTab(key) {
    try { var w = window.open('', 'pondy_admin_' + key); if (w) w.focus(); } catch (e) {}
  }

  // Write a short message (and the other admin's own login link) into a tab we opened.
  function say(w, msg, p) {
    try {
      var d = w.document, b = d.body;
      b.innerHTML = '';
      var box = d.createElement('div');
      box.setAttribute('style', 'font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;padding:24px;color:#444;max-width:520px');
      box.appendChild(d.createTextNode(String(msg).slice(0, 300)));
      if (p) {
        var a = d.createElement('a');
        a.href = p.url;
        a.rel = 'noopener';
        a.textContent = 'Open the ' + p.full + ' login';
        a.setAttribute('style', 'display:block;margin-top:14px;color:#1a73e8;font-weight:600;text-decoration:none');
        box.appendChild(a);
      }
      b.appendChild(box);
      return true;
    } catch (e) { return false; }
  }

  // Send the opened tab on. A tab the person already closed stays closed - this
  // page is never dragged away when a tab exists. No tab at all (pop-ups
  // blocked): go in this tab.
  function send(w, url) {
    if (w) {
      if (w.closed) return;
      try { w.location.href = url; } catch (e) {}
      try { w.focus(); } catch (e) {}
      return;
    }
    location.href = url;
  }

  // PM: a plain link to index.php?r=adminHub/go (the server does the rest; a
  // Ctrl / middle click opens it in a new tab and works there too).
  function goPm(p) {
    return function (ev) {
      if (ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button === 1)) return true;
      if (tooSoon(p.key)) { if (ev) ev.preventDefault(); focusTab(p.key); return false; }
      return true;
    };
  }

  // RP / PP / PJ: open the tab first (a tab opened after an await is blocked
  // as a pop-up), ask our own server for the signed hop, then send the tab there.
  // Ctrl / Shift / middle click = a new tab every time, same hop.
  function goVia(p) {
    return function (ev) {
      var fresh = !!(ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button === 1));
      if (ev) ev.preventDefault();
      if (!fresh && tooSoon(p.key)) { focusTab(p.key); return false; }
      var w = null;
      try { w = window.open('', fresh ? '_blank' : 'pondy_admin_' + p.key); } catch (e) {}
      try { if (w) w.focus(); } catch (e) {}
      var blank = false;
      try { blank = !!(w && w.document && w.document.body && !w.document.body.childNodes.length); } catch (e) { blank = false; }
      if (blank) {
        try { w.document.title = p.full; } catch (e) {}
        say(w, 'Opening the ' + p.full + '\u2026', null);
      }
      var done = false;
      var finish = function (url, msg, status) {
        if (done) return;
        done = true;
        // The hop only ever goes to the PM broker.
        if (url && /^https:\/\/admin\.pondicherrymatrimony\.com\//.test(url)) { send(w, url); return; }
        busy[p.key] = 0;
        if (!msg) {
          msg = status === 401 ? 'Your ' + (SELF ? SELF.full : 'admin') + ' session has ended. Sign in again here, then tap the switch.'
                               : 'Could not open the ' + p.full + '. Try again.';
        }
        if (blank && w && !w.closed && say(w, msg, status === 401 ? null : p)) return;
        try { window.alert(msg); } catch (e) {}
      };
      var x = new XMLHttpRequest();
      try {
        if (APP === 'pj') {
          x.open('POST', API.replace(/\/$/, '') + '/admin/hub/go', true);
          x.withCredentials = true;
        } else {
          x.open('POST', '/PPC/PPC/admin-hub/go', true);
          var t = lsGet('adminToken');
          if (t) x.setRequestHeader('Authorization', 'Bearer ' + t);
          // Whose session this is, when the switch opened it (hub-sso.html keeps it).
          var hp = lsGet('adminHubProof');
          if (hp) x.setRequestHeader('X-Admin-Hub-Proof', hp);
        }
        x.setRequestHeader('Content-Type', 'application/json');
        x.timeout = 20000;
      } catch (e) { finish('', '', 0); return false; }
      x.onload = function () {
        var url = '', msg = '';
        try {
          var j = JSON.parse(x.responseText);
          url = (j && (j.url || (j.data && j.data.url))) || '';
          msg = (j && (j.message || j.error)) || '';
        } catch (e) {}
        finish(String(url), x.status === 401 ? '' : String(msg), x.status);
      };
      x.onerror = function () { finish('', 'Could not reach the server. Check the connection and try again.', 0); };
      x.ontimeout = function () { finish('', 'The server did not answer. Try again.', 0); };
      try { x.send(JSON.stringify({ to: p.key })); } catch (e) { finish('', '', 0); }
      return false;
    };
  }

  var box = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.appendChild(document.createTextNode(text));
    return n;
  }

  function build() {
    if (!document.getElementById('pondy-admin-switch-css')) {
      var st = el('style');
      st.id = 'pondy-admin-switch-css';
      st.appendChild(document.createTextNode(CSS));
      (document.head || document.documentElement).appendChild(st);
    }
    var mount = MOUNT ? document.querySelector(MOUNT) : null;
    box = el('div', mount ? 'pas-inline' : 'pas-float');
    box.id = 'pondy-admin-switch';
    box.setAttribute('role', 'navigation');
    box.setAttribute('aria-label', 'Switch admin panel');
    box.appendChild(el('span', 'pas-lbl', 'Admins'));

    for (var i = 0; i < APPS.length; i++) {
      var p = APPS[i];
      var on = p.key === APP;
      var item = el(on ? 'span' : 'a', 'pas-app' + (on ? ' pas-on' : ''));
      if (on) {
        item.style.background = p.color;
        item.setAttribute('aria-current', 'page');
        item.title = 'You are in the ' + p.full;
      } else {
        item.href = APP === 'pm' ? 'index.php?r=adminHub/go&to=' + p.key : p.url;
        item.target = 'pondy_admin_' + p.key; // one tab per admin, reused
        item.onclick = APP === 'pm' ? goPm(p) : goVia(p);
        if (APP !== 'pm') {
          // Middle click: same hop in a new tab (not the other admin's plain login page).
          item.addEventListener('auxclick', (function (h) { return function (ev) { if (ev.button === 1) h(ev); }; })(item.onclick));
        }
        item.title = 'Open the ' + p.full + ' (new tab)';
        item.setAttribute('aria-label', item.title);
      }
      var img = el('img');
      img.src = p.logo;
      img.alt = '';
      img.width = 20;
      img.height = 20;
      item.appendChild(img);
      item.appendChild(el('b', '', p.name));
      if (!on) item.appendChild(el('span', 'pas-ext', '↗'));
      box.appendChild(item);
    }

    if (!mount) {
      var mn = el('button', 'pas-min');
      mn.type = 'button';
      var setMin = function (small) {
        box.className = 'pas-float' + (small ? ' pas-small' : '');
        mn.textContent = small ? '›' : '‹';
        mn.title = small ? 'Show the other admins' : 'Make this bar small';
        mn.setAttribute('aria-label', mn.title);
        mn.setAttribute('aria-expanded', small ? 'false' : 'true');
      };
      mn.onclick = function () {
        var small = box.className.indexOf('pas-small') === -1;
        lsSet(MIN_KEY, small ? '1' : '0');
        setMin(small);
      };
      box.appendChild(mn);
      setMin(lsGet(MIN_KEY) === '1');
      document.body.appendChild(box);
    } else {
      mount.appendChild(box);
    }
  }

  function refresh() {
    var show = allowed();
    if (show && !box) build();
    if (box) box.style.display = show ? '' : 'none';
  }

  function start() {
    refresh();
    if (ALLOW) return;
    // SPAs: login / logout / page changes happen without a reload, so look
    // again every 1.5 s (localStorage + path only; PJ asks the server again
    // only after a visit to its login page, where pjOk resets).
    setInterval(refresh, 1500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
