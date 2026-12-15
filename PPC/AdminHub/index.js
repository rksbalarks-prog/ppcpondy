/**
 * AdminHub: ONE LOGIN ACROSS THE FOUR ADMIN PANELS (owner, 15 Dec 2026).
 *
 * The SAME file is in Rent Pondy (PPC/AdminHub) and Pondy Property
 * (PPC/AdminHub); server.js says which panel it is, mounted right after
 * adminGate so its guard runs before every admin router:
 *   RP  import adminHub from './AdminHub/index.js';  app.use('/PPC', adminHub({ app: 'rp' }));
 *   PP  app.use('/PPC', require('./AdminHub')({ app: 'pp' }));
 *
 * The rules live in the Pondicherry Matrimony admin (the broker,
 * protected/components/AdminHub.php): the owner's Admin Access page decides
 * what each role / person becomes in each panel. This side only
 *   POST /admin-hub/go        {to}  signed-in admin taps the switch: we sign
 *                                   "this is account X, role R" (120 s, once)
 *                                   and hand back the broker address
 *   POST /admin-hub/sso       {t}   a grant from the broker: find / make the
 *                                   account and start our normal admin session
 *                                   (the same token the OTP login gives, but
 *                                   good for 1 day, so taking access away
 *                                   bites within a day)
 *   GET  /admin-hub/accounts        the broker reads our roles and accounts
 *                                   for the owner's page, or one account for
 *                                   its live check of a person (signed request)
 * plus a GUARD in front of the admin routers: an account the switch made
 *   - cannot sign in the normal way (password / office OTP / Firebase), and
 *   - unless it was given the top role (superadmin), cannot create or change
 *     admin accounts, roles, offices or OTP numbers, nor read the admin
 *     lists that carry passwords.
 *
 * Tickets: base64url(JSON) "." base64url(HMAC-SHA256(ADMIN_HUB_SECRET,
 * "pah1." + body)), with typ / iss / aud / exp / nonce; every nonce works
 * once. ADMIN_HUB_SECRET is THIS panel's own key with the broker (PPC/.env,
 * never in the repo). Without it (or without a real ADMIN_JWT_SECRET) the
 * three routes answer 503; the guard always works.
 *
 * WHO switches from here: an account the switch opened carries a proof
 * (localStorage adminHubProof, sent as X-Admin-Hub-Proof) that we signed at
 * /admin-hub/sso, tied to the exact admin token issued with it, holding the
 * broker's binding (which only the broker can make). Without a valid proof
 * the session is just its own account - and an account the switch made
 * refuses to switch at all.
 *
 * Accounts the switch makes are named "<name> (PM)" etc. (unique here: our
 * admin tokens carry the NAME), get a random password, no mobile, and carry
 * hubKey / hubMade, written straight into the same insert because the
 * AdminLogin schema does not list them. Real accounts are never stamped.
 *
 * Plain CommonJS, Node built-ins + mongoose (already a dependency).
 */
'use strict';

const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');

const VER = 'pah1.';
const APPS = ['pm', 'rp', 'pp', 'pj'];
const LABEL = { pm: 'PM', rp: 'RP', pp: 'PP', pj: 'PJ' };
const BROKER = process.env.ADMIN_HUB_BROKER || 'https://admin.pondicherrymatrimony.com/index.php?r=adminHub/route&a=';
const KEY_RE = /^(pm|rp|pp|pj):[A-Za-z0-9_-]{1,36}$/;
const SESSION_DAYS = 1;
const INSECURE_JWT = 'ppc-insecure-dev-secret-change-me';
const OPEN_ONLY_BY_SWITCH = 'This account opens only through the Admins switch. Sign in to your own admin and tap the switch there.';

const secret = () => String(process.env.ADMIN_HUB_SECRET || '');
// Our admin tokens must be signed with a real secret too (PP falls back to a
// public string without ADMIN_JWT_SECRET; then anyone could mint "go" calls).
const jwtOk = () => {
  const j = String(process.env.ADMIN_JWT_SECRET || '');
  return j.length >= 32 && j !== INSECURE_JWT;
};
const enabled = () => secret().length >= 32 && jwtOk();
const b64e = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const mac = (body) => b64e(crypto.createHmac('sha256', secret()).update(VER + body).digest());
const nonce = () => crypto.randomBytes(16).toString('hex');
const now = () => Math.floor(Date.now() / 1000);
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tokenHash = (t) => b64e(crypto.createHash('sha256').update(String(t)).digest()).slice(0, 32);
// A name from another panel, fit to show and store: letters (any script),
// digits, space and . , _ ( ) - only.
const cleanName = (s) => String(s || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .,_()-]/gu, '')
  .replace(/\s+/g, ' ').trim().slice(0, 80);
// The admin token the way the panels read it (RP tolerates "Bearer t, Bearer t").
const bearer = (req) => {
  const m = String((req.headers && req.headers.authorization) || '').match(/Bearer\s+([^,\s]+)/i);
  return m ? m[1] : '';
};

function sign(payload) {
  const body = b64e(JSON.stringify(payload));
  return body + '.' + mac(body);
}

function verify(token, typ, aud, iss) {
  if (!enabled() || typeof token !== 'string' || token.length > 4000) return null;
  const dot = token.indexOf('.');
  if (dot < 1) return null;
  const body = token.slice(0, dot);
  const a = Buffer.from(token.slice(dot + 1));
  const b = Buffer.from(mac(body));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let p;
  try { p = JSON.parse(Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); } catch (_) { return null; }
  if (!p || typeof p !== 'object' || p.typ !== typ || p.aud !== aud || p.iss !== iss) return null;
  const t = now();
  if (!(Number(p.exp) >= t)) return null;
  if (p.iat && Number(p.iat) > t + 120) return null;
  if (!/^[a-f0-9]{16,64}$/.test(String(p.nonce || ''))) return null;
  return p;
}

const col = (name) => {
  const c = mongoose.connection;
  if (!c || c.readyState !== 1 || !c.db) throw new Error('database not ready');
  return c.db.collection(name);
};

let nonceTtl = false;
async function useNonce(n, exp) {
  const c = col('admin_hub_nonces');
  if (!nonceTtl) {
    nonceTtl = true;
    c.createIndex({ at: 1 }, { expireAfterSeconds: 3600 }).catch((e) => console.error('[adminHub] nonce index', e && e.message));
  }
  try {
    // _id makes "once" hold even without any index.
    await c.insertOne({ _id: 'n' + String(n), n: String(n), exp: Number(exp), at: new Date() });
    return true;
  } catch (e) {
    if (e && e.code === 11000) return false;
    throw e;
  }
}

const mobile10 = (m) => {
  const d = String(m || '').replace(/[^0-9]/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
};
const oid = (s) => (/^[a-f0-9]{24}$/i.test(String(s)) ? new mongoose.Types.ObjectId(String(s)) : null);

/* ---------- the guard's route lists (paths under the /PPC mount, like adminGate) ---------- */

// Admin accounts, roles, offices, OTP numbers: a switch-made account without
// the top role must not touch them (it could make itself superadmin).
const GUARD_ADMIN = [
  'POST /admin-create', 'POST /admin-creates', 'POST /admin-updates/:id', 'POST /admin-update/:id',
  'PATCH /admin-update/:id', 'DELETE /admin-delete/:id', 'GET /get-all-admins',
  'POST /update-role-permissions', 'POST /bulk-update-role-permissions', 'DELETE /delete-role-permissions/:id',
  'POST /roll-create-rent', 'POST /roll-create', 'PUT /roll-update/:id', 'DELETE /roll-delete/:id',
  'POST /office-create-rent', 'POST /office-create', 'PUT /office-update/:id', 'DELETE /office-delete/:id',
  'GET /otp-numbers', 'POST /otp-number-create', 'PUT /otp-number-update/:id', 'DELETE /otp-number-delete/:id',
  'GET /admin-otp-numbers', 'PUT /admin-otp-numbers', 'PUT /otp-setting',
];
// PP hands every admin's plain password to any token on these two.
const GUARD_ADMIN_PP = ['GET /admin/:id', 'GET /admin-lists'];
// The normal sign-in: never for an account the switch made.
const GUARD_LOGIN = {
  rp: ['POST /adminlogin-rent', 'POST /admin-send-otp-login-rent', 'POST /verify-otp-login-admin-rent', 'POST /admin-firebase-login-rent'],
  pp: ['POST /adminlogin', 'POST /send-otp-login', 'POST /verify-otp-login'],
};

function compile(list) {
  return list.map((s) => {
    const sp = s.indexOf(' ');
    const method = s.slice(0, sp).toUpperCase();
    const re = new RegExp('^' + s.slice(sp + 1).toLowerCase().split('/').map((seg) => (seg.startsWith(':') ? '[^/]+' : escRe(seg))).join('/') + '$');
    return { method, re };
  });
}
function hit(rules, method, path) {
  const m = String(method || '').toUpperCase();
  let p = String(path || '');
  try { p = decodeURIComponent(p); } catch (_) { /* keep it raw */ }
  p = p.toLowerCase().replace(/\/+$/, '') || '/';
  return rules.some((r) => (r.method === m || (r.method === 'GET' && m === 'HEAD')) && r.re.test(p));
}

module.exports = function adminHub({ app }) {
  if (!['rp', 'pp'].includes(app)) throw new Error('adminHub: app must be rp or pp');
  // Required here, not at the top, so the file can be loaded before the models are.
  const AdminLogin = require('../Admin/AdminModel');
  const { signAdminToken, verifyAdminTokenString } = require('../utils/adminAuth');
  const admins = () => AdminLogin.collection;
  const router = express.Router();
  const json = express.json({ limit: '16kb' });
  const off = (res) => res.status(503).json({ success: false, message: 'The shared admin login is not set up on this server.' });
  const ADMIN_RULES = compile(app === 'pp' ? GUARD_ADMIN.concat(GUARD_ADMIN_PP) : GUARD_ADMIN);
  const LOGIN_RULES = compile(GUARD_LOGIN[app]);

  // ── the guard (every /PPC request passes; only the listed ones are looked at) ──
  router.use(async (req, res, next) => {
    const login = hit(LOGIN_RULES, req.method, req.path);
    const admin = !login && hit(ADMIN_RULES, req.method, req.path);
    if (!login && !admin) return next();
    try {
      if (login) {
        // The password sign-in reads "name", the OTP / Firebase ones "adminName":
        // check both, and plain text only (an object there is a query, not a name).
        const b = req.body || {};
        const names = [b.adminName, b.name].filter((v) => v !== undefined && v !== null && v !== '');
        if (names.some((v) => typeof v !== 'string')) {
          return res.status(400).json({ success: false, message: 'Invalid credentials' });
        }
        if (names.length && await admins().findOne({ name: { $in: names }, hubMade: true }, { projection: { _id: 1 } })) {
          return res.status(403).json({ success: false, message: OPEN_ONLY_BY_SWITCH });
        }
        return next();
      }
      const raw = bearer(req);
      const tok = raw ? verifyAdminTokenString(raw) : null;
      if (!tok || !tok.name) return next(); // the route's own check answers
      const doc = await admins().findOne({ name: String(tok.name), hubMade: true }, { projection: { role: 1 } });
      if (doc && !/^super/i.test(String(doc.role || ''))) {
        // 403, not 401: the admin page logs out on 401 TOKEN_INVALID.
        return res.status(403).json({
          success: false,
          message: 'An account made by the Admins switch cannot change admin accounts, roles, offices or OTP numbers here. Ask the owner.',
        });
      }
      return next();
    } catch (e) {
      console.error('[adminHub] guard', e && e.message);
      return res.status(503).json({ success: false, message: 'Please try again in a moment.' });
    }
  });

  // One account per person among the accounts the switch made (two quick taps
  // must not make two); real accounts carry no hubKey at all.
  let madeIndex = false;
  async function ensureMadeIndex() {
    if (madeIndex) return;
    try {
      await admins().createIndex({ hubKey: 1 }, { unique: true, partialFilterExpression: { hubMade: true }, name: 'adminhub_made_key' });
      madeIndex = true;
    } catch (e) {
      console.error('[adminHub] made index NOT created - check for two switch-made accounts with one hubKey:', e && e.message);
    }
  }

  // City scope for an account the switch made: the one the role's own
  // accounts here all share, else ALL.
  async function baseFor(role) {
    const rows = await admins().find({ role, hubMade: { $ne: true } }, { projection: { base: 1 } }).limit(500).toArray();
    const seen = new Set(rows.map((x) => (['ALL', 'PY', 'CH'].includes(x.base) ? x.base : 'ALL')));
    return seen.size === 1 ? [...seen][0] : 'ALL';
  }

  async function makeAccount(key, g, role) {
    const label = LABEL[key.slice(0, 2)] || 'HUB';
    const person = cleanName(g.name) || 'Staff';
    // Our admin tokens carry the NAME, so it has to be unique here.
    const taken = async (n) => !!(await admins().findOne({ name: { $regex: `^${escRe(n)}$`, $options: 'i' } }, { projection: { _id: 1 } }));
    let name = `${person} (${label})`;
    for (let i = 2; i <= 60 && await taken(name); i += 1) name = `${person} (${label} ${i})`;
    if (await taken(name)) name = `${person} (${label} ${key.slice(3, 11)})`;
    const doc = new AdminLogin({ name, password: crypto.randomBytes(18).toString('base64'), role, base: await baseFor(role) });
    doc.set('hubKey', key, { strict: false });
    doc.set('hubMade', true, { strict: false });
    try {
      await doc.save();
    } catch (e) {
      if (e && e.code === 11000) {
        const other = await admins().findOne({ hubKey: key, hubMade: true });
        if (other) return other;
      }
      throw e;
    }
    const saved = await admins().findOne({ _id: doc._id });
    if (!saved || saved.hubKey !== key || saved.hubMade !== true) {
      // The schema dropped the stamp: write it now (the unique index still guards it).
      await admins().updateOne({ _id: doc._id }, { $set: { hubKey: key, hubMade: true } });
      return admins().findOne({ _id: doc._id });
    }
    return saved;
  }

  // ── the switch: who am I, signed for the broker ──
  router.post('/admin-hub/go', json, async (req, res) => {
    if (!enabled()) return off(res);
    // Our own token check (not the panel's requireAdmin): same tokens, any header shape.
    const raw = bearer(req);
    const tok = raw ? verifyAdminTokenString(raw) : null;
    if (!tok || !tok.name) return res.status(401).json({ success: false, code: 'TOKEN_INVALID', message: 'Please log in again.' });
    try {
      const to = String((req.body && req.body.to) || '');
      if (!APPS.includes(to) || to === app) return res.status(400).json({ success: false, message: 'Unknown admin.' });
      const name = String(tok.name);
      const role = String(tok.role || '');
      let me = null;
      let bind = '';
      // A session the switch opened: the person it belongs to (the broker's binding).
      const pf = verify(String(req.headers['x-admin-hub-proof'] || ''), 'hp', app, app);
      if (pf && oid(pf.acct) && KEY_RE.test(String(pf.key || '')) && String(pf.key).slice(0, 2) !== app
          && typeof pf.bind === 'string' && pf.bind && pf.th === tokenHash(raw)) {
        const x = await admins().findOne({ _id: oid(pf.acct) });
        if (x && String(x.name || '') === name) { me = x; bind = pf.bind; }
      }
      if (!me) {
        // Our tokens carry no id: find the account by its exact name (the login's own lookup).
        const found = await admins().find({ name }).limit(10).toArray();
        const pick = found.length === 1 ? found : found.filter((x) => String(x.role || '') === role);
        if (pick.length !== 1) {
          // Not 401: our admin page logs out on 401 TOKEN_INVALID; the token itself is fine.
          return res.status(409).json({
            success: false,
            message: found.length > 1 ? 'Two admins here share your name. Ask the owner to rename one, then try again.'
              : 'Your admin account was not found here. Log out and log in again.',
          });
        }
        me = pick[0];
        if (me.hubMade === true) return res.status(409).json({ success: false, message: OPEN_ONLY_BY_SWITCH });
      }
      if (String(me.role || '') !== role) {
        return res.status(409).json({
          success: false,
          message: me.hubMade === true ? 'Your access here changed. Go back to your own admin and tap the switch again.'
            : 'Your role here has changed. Log out and log in again, then tap the switch.',
        });
      }
      const a = {
        typ: 'as', iss: app, aud: 'pm', iat: now(), exp: now() + 120, nonce: nonce(), to,
        acct: { id: String(me._id), name: cleanName(me.name) || 'Staff', role: String(me.role || '') },
        bind,
      };
      res.set('Cache-Control', 'no-store');
      return res.json({ success: true, url: BROKER + encodeURIComponent(sign(a)) });
    } catch (e) {
      console.error('[adminHub] go', e && e.message);
      return res.status(500).json({ success: false, message: 'Could not start the switch. Try again.' });
    }
  });

  // ── arriving from another admin ──
  router.post('/admin-hub/sso', json, async (req, res) => {
    if (!enabled()) return off(res);
    const fail = (msg, code = 403) => res.status(code).json({ success: false, message: msg });
    try {
      const g = verify(String((req.body && req.body.t) || ''), 'gr', app, 'pm');
      if (!g) return fail('This sign-in link is not valid or has expired (1 minute). Tap the switch again.');
      if (!(await useNonce(g.nonce, g.exp))) return fail('This sign-in link was already used. Tap the switch again.');
      const key = String(g.key || '');
      if (!KEY_RE.test(key)) return fail('Bad sign-in link.');
      const role = String(g.role || '').trim();

      let acc = null;
      let made = false;
      if (g.acct) {
        // Home or an owner link: that very account, its own role. Never stamped.
        if (!oid(g.acct)) return fail('That account is missing.');
        acc = await admins().findOne({ _id: oid(g.acct) });
        if (!acc) return fail('That account is no longer in this admin. Ask the owner to check Admin Access.');
        if (acc.hubMade === true) return fail('That account belongs to the Admins switch. Ask the owner to check Admin Access.');
      } else {
        if (!g.create || !role) return fail('No access.');
        await ensureMadeIndex();
        acc = await admins().findOne({ hubKey: key, hubMade: true });
        if (!acc) acc = await makeAccount(key, g, role);
        made = true;
      }

      const set = { lastLogin: new Date() };
      if (made) {
        // Accounts the switch made follow the owner's role map on every switch.
        if (String(acc.role || '') !== role) set.role = role;
        const b = await baseFor(role);
        if (acc.base !== b) set.base = b;
      }
      await admins().updateOne({ _id: acc._id }, { $set: set });
      Object.assign(acc, set);

      const base = ['ALL', 'PY', 'CH'].includes(acc.base) ? acc.base : 'ALL';
      const token = signAdminToken({ name: acc.name, role: acc.role, base }, SESSION_DAYS);
      // Whose session this is, for the next switch from here - tied to this token.
      const home = key === `${app}:${String(acc._id)}`;
      const proof = (!home && typeof g.bind === 'string' && g.bind) ? sign({
        typ: 'hp', iss: app, aud: app, iat: now(), exp: now() + SESSION_DAYS * 86400 + 300, nonce: nonce(),
        acct: String(acc._id), key, th: tokenHash(token), bind: g.bind,
      }) : '';
      console.log(`[adminHub] sso ${app} <- ${g.from} key=${key} as "${acc.name}" role=${acc.role}${made ? ' (made)' : ''}`);
      res.set('Cache-Control', 'no-store');
      return res.json({ success: true, token, name: acc.name, role: acc.role, base, proof });
    } catch (e) {
      console.error('[adminHub] sso', e && e.message);
      return fail('Could not sign you in. Try again.', 500);
    }
  });

  // ── the broker reads us: the owner's Admin Access page, or one person's live check ──
  router.get('/admin-hub/accounts', async (req, res) => {
    if (!enabled()) return off(res);
    try {
      const s = verify(String(req.headers['x-admin-hub'] || ''), 'sv', app, 'pm');
      if (!s || !(await useNonce(s.nonce, s.exp))) return res.status(403).json({ success: false });
      const shape = (x) => ({
        id: String(x._id), name: String(x.name || ''), role: String(x.role || ''), mobile: mobile10(x.mobile),
        active: true,
        hubKey: x.hubMade === true && KEY_RE.test(String(x.hubKey || '')) ? x.hubKey : '',
        hubMade: x.hubMade === true,
      });
      res.set('Cache-Control', 'no-store');
      if (s.one) {
        const id = oid(s.one);
        const x = id ? await admins().findOne({ _id: id }, { projection: { name: 1, role: 1, hubKey: 1, hubMade: 1 } }) : null;
        return res.json({ accounts: x ? [shape(x)] : [] });
      }
      const rows = await admins().find({}, { projection: { name: 1, role: 1, mobile: 1, hubKey: 1, hubMade: 1 } }).toArray();
      let roles = [];
      try { roles = (await col('rolepermissions').distinct('role')).filter(Boolean).map(String); } catch (_) { /* none */ }
      return res.json({ roles, accounts: rows.map(shape) });
    } catch (e) {
      console.error('[adminHub] accounts', e && e.message);
      return res.status(500).json({ success: false });
    }
  });

  return router;
};

module.exports.sign = sign;
module.exports.verify = verify;
module.exports.tokenHash = tokenHash;
