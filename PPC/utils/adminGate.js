/**
 * adminGate: closes the admin data exposure on the admin-only READ routes
 * without touching any router.
 *
 * Mount it ONCE in server.js, before the routers:
 *
 *     app.use('/PPC', require('./utils/adminGate'));
 *
 * It only looks at an explicit list of admin-only routes (method + exact path,
 * or a path with :param segments). Every other request, which means the
 * website, the app, login/OTP and so on, goes straight through untouched.
 *
 * For a listed route it wants a valid admin token (the same
 * `Authorization: Bearer <token>` that utils/adminAuth.js issues at admin
 * login). Two kinds of request always pass:
 *   - internal calls from this server itself (AdminReportMail, AdminExcelMail,
 *     the assistant, the Rent Pondy bot over 127.0.0.1): the remote address is
 *     loopback and there is NO X-Real-IP / X-Forwarded-For header. nginx always
 *     sets both on public traffic, so a public request can never look internal.
 *   - requests carrying a valid admin token.
 *
 * Mode (env ADMIN_GATE, read on the first request):
 *   off      the gate does nothing.
 *   log      (default) never blocks. Logs each request that WOULD be blocked
 *            (console.warn, de-duplicated per method+path+ip for 10 minutes).
 *            Routes named in ADMIN_GATE_ENFORCE are enforced even in log mode.
 *   enforce  every listed route is enforced (401 when no valid token).
 *
 * ADMIN_GATE_ENFORCE (optional, comma separated), used in log mode:
 *   recommended         the built-in RECOMMENDED_ENFORCE subset below
 *   all                 everything (same as ADMIN_GATE=enforce)
 *   GET /points-users   one route (method optional: "/points-users" = all
 *                       listed methods of that path)
 *   e.g. ADMIN_GATE_ENFORCE=recommended,GET /admin-all
 *
 * ADMIN_GATE_LOG_ONLY (optional, comma separated, same syntax): routes that stay
 * log-only even under ADMIN_GATE=enforce (an emergency "let this one through").
 *
 * The 401 body is the same one requireAdmin sends, so the admin app's existing
 * axios handler logs the user out cleanly:
 *     { code: 'TOKEN_INVALID', message: 'Session expired. Please log in again.' }
 *
 * Paths are relative to the /PPC mount (public URL /PPC/PPC/<path>).
 * Matching mirrors Express routing: case-insensitive, trailing slash ignored,
 * and a GET route also matches HEAD.
 */

'use strict';

const { verifyAdminTokenString } = require('./adminAuth');

// ---------------------------------------------------------------------------
// Admin-only routes. Each one was checked against every other caller of this
// API: the website (Pondy Properties USER/src + the live bundle), the PP
// Flutter app, its copies inside the Rent Pondy and Pondy Job apps, the Rent
// Pondy backend and this backend's own internal jobs. None of them call these
// routes (the internal jobs do, but over 127.0.0.1, which always passes).
// ---------------------------------------------------------------------------

// Safe to enforce as soon as this is deployed: the live admin already sends
// the token on these (they are all plain axios calls made after login), and
// no public page uses them.
const RECOMMENDED_ENFORCE = [
  // Owner profiles, OTP numbers, address requests
  'GET /profiles',
  'GET /otp-numbers',
  'GET /get-address-requests-all',
  // Points users and ledgers (exact paths only; /points-transactions/:phone
  // and /points-refund-requests/:phone are used by the website + app and are
  // NOT gated)
  'GET /points-users',
  'GET /points-transactions',
  'GET /points-paylater',
  'GET /points-refund-requests',
  'GET /points-no-id-summary',
  // Follow-ups
  'GET /followup-list-today-past',
  'GET /followup-list-today-past-buyer',
  'GET /followups',
  'GET /visitor-followup-list',
  'GET /ring-followup-list',
  'GET /notinterested-followup-list',
  'GET /noresponse-followup-list',
  'GET /noresponse-followup-list-today-past',
  // Bills and payments
  'GET /bills/free-with-properties',
  'GET /bills/non-free-with-properties',
  'GET /buyer-bills/free-with-assistance',
  'GET /buyer-bills/non-free-with-assistance',
  'GET /payments/paid',
  'GET /payments/pay-failed',
  'GET /payments/pay-later',
  'GET /payments/pay-now',
  'GET /payments/summary-data',
  'GET /payments-with-plan/paid-buyer',
  'GET /payments-with-plan/pay-failed-buyer',
  'GET /payments-with-plan/pay-later-buyer',
  'GET /payments-with-plan/pay-now-buyer',
  // User / login lists
  'GET /user/login-count',
  'GET /user/login-mode-counts',
  'GET /user/unverified-users',
  'GET /user/force-logout-users',
  'GET /user/revoked-logout-users',
  'GET /all-app-opens',
  'GET /get-all-usernames',
  // Leads, phone assignments, activity
  'GET /get-download-history',
  'GET /get-buyer-phone-assignments',
  'GET /hot-clients',
  'GET /wa-bot/leads',
  'GET /whatsapp-activity',
  'GET /get-all-sendinterest',
  'GET /get-all-favorite-requests',
  'GET /get-all-favorite-removed',
  'GET /get-all-contact-sent-properties',
  'GET /user-get-all-last-views',
  'GET /all-photo-requests',
  'GET /get-all-user-limits',
  'GET /get-all-contact-limits',
  'GET /get-record-views-user',
  'GET /get-buyer-assist-views-all',
  'GET /get-user-today-viewed-details',
  'GET /get-user-viewed-last-10-days-data',
  'GET /user-viewed-list',
  'GET /get-all-views-admin',
  'GET /user-lead-stats',
  'GET /get-users-without-posted-properties-plans',
  // AI assistant admin (the transcript download is a plain link, so it is
  // NOT listed: a link cannot carry the token)
  'GET /assistant/admin/chat-history',
  'GET /assistant/admin/chat-history/:phone/messages',
  'GET /assistant/admin/owner-leads',
  'GET /assistant/admin/ai-handled',
  'GET /assistant/admin/guardrail-events',
];

// Gated, but keep in LOG mode for now (see the reason on each group).
const LOG_FIRST = [
  // Used by the PUBLIC page /process/ppc-staff-report ("anyone with the URL
  // can view it"). Enforcing these breaks that page for anyone who is not
  // logged in to the admin. Enforce only once the owner agrees that page
  // needs a login.
  'GET /admin-all',
  'GET /bills',
  'GET /buyer-bills',
  'GET /followup-list',
  'GET /followup-list-buyer',
  'GET /user/alls',
  'GET /payu/points-payments/all',
  'GET /get-all-contact-requests',
  'GET /get-help-requests',
  'GET /get-reported-properties',
  'GET /get-all-soldout-requests',
  // The admin calls these with fetch(), which only carries the token from
  // the admin build that wraps window.fetch (utils/authToken.js). Enforce
  // after that build is live.
  'GET /get-users-viewall-contact-data-30days',
  'GET /get-users-without-posted-properties-30days',
  'GET /get-user-complete-activity',
  'GET /get-user-no-complete-activity',
  'GET /get-user-activity-counts',
  'GET /get-ppcid-activity-counts',
  'GET /get-user-all-data',
  'GET /fetch-user-all-datas',
  // Called on almost every admin page (menus/buttons depend on it). Watch the
  // log for a while first.
  'GET /get-role-permissions',
  // Lower value (config, counts, property lists that feed sidebar badges).
  'GET /office-all',
  'GET /get-all-notifications',
  'GET /get-dashboard-detail-data',
  'GET /buyer-dashboard-data',
  'GET /get-matched-buyers-properties',
  'GET /fetch-alls-datas-all',
  'GET /fetch-all-free-plans',
  'GET /fetch-all-paid-plans',
  'GET /fetch-all-datas',
  'GET /fetch-address-datas',
];

const GATED = RECOMMENDED_ENFORCE.concat(LOG_FIRST);

// ---------------------------------------------------------------------------
// Route matching
// ---------------------------------------------------------------------------

const normPath = (p) => {
  let s = String(p || '/').toLowerCase();
  while (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  return s || '/';
};

/** 'GET /a/:id/b' -> { key, method, path, test(method, path) } */
function compileSpec(spec) {
  const str = String(spec).trim();
  const m = str.match(/^([A-Za-z]+)\s+(\/.*)$/);
  const method = m ? m[1].toUpperCase() : '*';
  const path = normPath(m ? m[2] : str);
  const segs = path.split('/');
  const hasParam = segs.some((s) => s.startsWith(':'));
  const rx = hasParam
    ? new RegExp(
        '^' +
          segs
            .map((s) => (s.startsWith(':') ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
            .join('/') +
          '$'
      )
    : null;
  const methodOk = (reqMethod) =>
    method === '*' ||
    reqMethod === method ||
    (method === 'GET' && reqMethod === 'HEAD'); // Express runs GET handlers for HEAD
  return {
    key: `${method} ${path}`,
    method,
    path,
    test(reqMethod, reqPath) {
      if (!methodOk(reqMethod)) return false;
      return rx ? rx.test(reqPath) : reqPath === path;
    },
  };
}

const COMPILED = GATED.map(compileSpec);
const EXACT = new Map(); // fast path for specs without :params
const PARAM = [];
for (const c of COMPILED) {
  if (c.path.includes('/:')) PARAM.push(c);
  else {
    if (!EXACT.has(c.path)) EXACT.set(c.path, []);
    EXACT.get(c.path).push(c);
  }
}

function findGated(method, rawPath) {
  const p = normPath(rawPath);
  const list = EXACT.get(p);
  if (list) {
    for (const c of list) if (c.test(method, p)) return c;
  }
  for (const c of PARAM) if (c.test(method, p)) return c;
  return null;
}

/** Does an env list entry (e.g. "GET /x" or "/x") cover this gated route? */
function listCovers(entries, gatedSpec) {
  for (const e of entries) {
    if (e.method === '*' ? e.path === gatedSpec.path : e.key === gatedSpec.key) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Config (read lazily so dotenv has loaded; reload() is for tests)
// ---------------------------------------------------------------------------

let cfg = null;

function parseList(raw) {
  const out = { all: false, recommended: false, entries: [] };
  String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((item) => {
      const low = item.toLowerCase();
      if (low === 'all') out.all = true;
      else if (low === 'recommended') out.recommended = true;
      else out.entries.push(compileSpec(item));
    });
  return out;
}

function loadConfig() {
  const rawMode = String(process.env.ADMIN_GATE || 'log').trim().toLowerCase();
  const mode = ['off', 'log', 'enforce'].includes(rawMode) ? rawMode : 'log';
  const enforce = parseList(process.env.ADMIN_GATE_ENFORCE);
  const logOnly = parseList(process.env.ADMIN_GATE_LOG_ONLY);
  const recommendedKeys = new Set(RECOMMENDED_ENFORCE.map((s) => compileSpec(s).key));

  // Pre-compute the decision for every gated route.
  const enforced = new Set();
  for (const c of COMPILED) {
    let on =
      mode === 'enforce' ||
      enforce.all ||
      (enforce.recommended && recommendedKeys.has(c.key)) ||
      listCovers(enforce.entries, c);
    if (logOnly.all || listCovers(logOnly.entries, c)) on = false;
    if (on) enforced.add(c.key);
  }
  cfg = { mode, enforced };
  console.log(
    `[adminGate] mode=${mode}; ${COMPILED.length} admin routes gated, ` +
      `${mode === 'off' ? 0 : enforced.size} enforced, ` +
      `${mode === 'off' ? 0 : COMPILED.length - enforced.size} log-only`
  );
  return cfg;
}

const getConfig = () => cfg || loadConfig();
function reload() {
  cfg = null;
  return getConfig();
}

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** A call from this server itself (not through nginx). */
function isInternal(req) {
  const ra = (req.socket && req.socket.remoteAddress) || '';
  return (
    LOOPBACK.has(ra) &&
    !req.headers['x-real-ip'] &&
    !req.headers['x-forwarded-for']
  );
}

function clientIp(req) {
  return (
    req.headers['x-real-ip'] ||
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    (req.socket && req.socket.remoteAddress) ||
    '?'
  );
}

function tokenPayload(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  return { hasToken: !!token, payload: token ? verifyAdminTokenString(token) : null };
}

// De-duplicate log lines: one per method+path+ip+verdict per 10 minutes.
const LOG_WINDOW_MS = 10 * 60 * 1000;
const lastLogged = new Map();
function logOnce(verdict, req, gatedSpec, reason) {
  const ip = clientIp(req);
  const key = `${verdict}|${gatedSpec.key}|${ip}`;
  const now = Date.now();
  const prev = lastLogged.get(key);
  if (prev && now - prev < LOG_WINDOW_MS) return;
  lastLogged.set(key, now);
  if (lastLogged.size > 5000) {
    for (const [k, t] of lastLogged) if (now - t >= LOG_WINDOW_MS) lastLogged.delete(k);
    if (lastLogged.size > 5000) lastLogged.clear();
  }
  const ua = String(req.headers['user-agent'] || '').slice(0, 80);
  const ref = String(req.headers.referer || req.headers.origin || '').slice(0, 80);
  console.warn(
    `[adminGate] ${verdict} ${req.method} ${req.originalUrl.split('?')[0]} ` +
      `ip=${ip} reason=${reason} ref=${ref || '-'} ua=${ua || '-'}`
  );
}

// ---------------------------------------------------------------------------
// The middleware
// ---------------------------------------------------------------------------

function adminGate(req, res, next) {
  let gatedSpec;
  let enforce;
  try {
    const { mode, enforced } = getConfig();
    if (mode === 'off') return next();
    gatedSpec = findGated(req.method, req.path);
    if (!gatedSpec) return next(); // not an admin-only route: untouched
    if (isInternal(req)) return next();

    const { hasToken, payload } = tokenPayload(req);
    if (payload) {
      req.admin = req.admin || payload;
      return next();
    }

    enforce = enforced.has(gatedSpec.key);
    logOnce(enforce ? 'BLOCKED' : 'WOULD-BLOCK', req, gatedSpec, hasToken ? 'bad-token' : 'no-token');
  } catch (err) {
    // A bug in the gate must never take the API down.
    console.error('[adminGate] error, letting the request through:', err && err.message);
    return next();
  }

  if (!enforce) return next();
  return res.status(401).json({
    code: 'TOKEN_INVALID',
    message: 'Session expired. Please log in again.',
  });
}

module.exports = adminGate;
module.exports.adminGate = adminGate;
module.exports.GATED = GATED;
module.exports.RECOMMENDED_ENFORCE = RECOMMENDED_ENFORCE;
module.exports.LOG_FIRST = LOG_FIRST;
module.exports.findGated = findGated;
module.exports.isInternal = isInternal;
module.exports.reload = reload;
