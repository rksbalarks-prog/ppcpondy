/**
 * Admin login safety (16 Dec 2026, owner: "fix the rp pp holes").
 *
 * What was wrong before:
 *  - the login OTP was one code per OFFICE, never tied to the password step,
 *    with unlimited tries, and the verify step signed a token for any name;
 *  - the OTP Numbers / Roles / Offices / admin-account routes took any token
 *    (or none at all), so anyone could add their own phone as an OTP number,
 *    or make themselves super admin.
 *
 * What this file gives the routers:
 *  - markPassword / passwordPassed: the OTP step only works for a name whose
 *    password was checked in the last 10 minutes;
 *  - sendGate / newOtp / checkOtp: one code PER ADMIN, 5 minutes, 5 tries,
 *    30 s between sends, 6 sends an hour, made with crypto (not Math.random);
 *  - passwordLimit / passwordFailed: 10 wrong passwords per name+IP (50 per
 *    name) in 15 minutes, then 429 for a while;
 *  - requireTop: only a super admin (role starting "super", checked against
 *    the database) may manage admins, roles, offices and OTP numbers.
 *
 * Everything is in memory: a restart just means "send the code again".
 */

const crypto = require('crypto');
const { verifyAdminTokenString } = require('./adminAuth');

let AdminLogin = null;
const model = () => AdminLogin || (AdminLogin = require('../Admin/AdminModel'));

const MIN = 60 * 1000;
const PASS_LIFE = 10 * MIN;
const OTP_LIFE = 5 * MIN;
const OTP_TRIES = 5;
const RESEND_GAP = 30 * 1000;
const SENDS_PER_HOUR = 6;
const FAIL_WINDOW = 15 * MIN;
const FAILS_PER_NAME_IP = 10;
const FAILS_PER_NAME = 50;

const now = () => Date.now();
const isTopRole = (role) => /^super/i.test(String(role || ''));
const cleanName = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : '');

function clientIp(req) {
  const real = String(req.headers['x-real-ip'] || '').trim();
  if (real) return real;
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (fwd) return fwd;
  return (req.socket && req.socket.remoteAddress) || '';
}

function bearer(req) {
  const m = String(req.headers.authorization || '').match(/Bearer\s+([^,\s]+)/i);
  return m ? m[1] : String(req.headers['x-admin-token'] || '');
}

// ---------- password step -> OTP step binding ----------
const passed = new Map(); // name -> expiry
function markPassword(name) { passed.set(name, now() + PASS_LIFE); }
function passwordPassed(name) {
  const t = passed.get(name);
  if (!t) return false;
  if (t < now()) { passed.delete(name); return false; }
  return true;
}
function clearPassword(name) { passed.delete(name); }

// ---------- per-admin OTP ----------
const otps = new Map(); // name -> { code, exp, tries }
const sends = new Map(); // name -> [send times]

/** Can this admin get a new code now? { ok } or { ok:false, status, message }. */
function sendGate(name) {
  const t = now();
  const list = (sends.get(name) || []).filter((x) => x > t - 60 * MIN);
  sends.set(name, list);
  const last = list.length ? list[list.length - 1] : 0;
  if (last && t - last < RESEND_GAP) {
    const wait = Math.ceil((RESEND_GAP - (t - last)) / 1000);
    return { ok: false, status: 429, message: `Please wait ${wait} seconds before asking for a new OTP.` };
  }
  if (list.length >= SENDS_PER_HOUR) {
    return { ok: false, status: 429, message: 'Too many OTP requests. Please try again after some time.' };
  }
  return { ok: true };
}

function newOtp() { return String(crypto.randomInt(100000, 1000000)); }

/** Save a code that was just sent to this admin's numbers. */
function storeOtp(name, code) {
  otps.set(name, { code: String(code), exp: now() + OTP_LIFE, tries: 0 });
  const list = sends.get(name) || [];
  list.push(now());
  sends.set(name, list);
}

function checkOtp(name, entered) {
  const d = otps.get(name);
  if (!d) return { success: false, message: 'No OTP requested' };
  if (now() > d.exp) { otps.delete(name); return { success: false, message: 'OTP expired' }; }
  if (d.tries >= OTP_TRIES) { otps.delete(name); return { success: false, message: 'Too many wrong OTPs. Please ask for a new OTP.' }; }
  const a = Buffer.from(String(entered == null ? '' : entered).trim());
  const b = Buffer.from(d.code);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    d.tries += 1;
    if (d.tries >= OTP_TRIES) otps.delete(name);
    return { success: false, message: 'Invalid OTP' };
  }
  otps.delete(name);
  return { success: true, message: 'OTP verified successfully' };
}

// ---------- wrong-password limiter ----------
const fails = new Map(); // key -> [times]
function recent(key) {
  const t = now();
  const list = (fails.get(key) || []).filter((x) => x > t - FAIL_WINDOW);
  if (list.length) fails.set(key, list); else fails.delete(key);
  return list;
}
/** true when this name (from this IP) has had too many wrong passwords. */
function passwordLimit(req, name) {
  return recent(`n:${name}`).length >= FAILS_PER_NAME || recent(`ni:${name}|${clientIp(req)}`).length >= FAILS_PER_NAME_IP;
}
function passwordFailed(req, name) {
  for (const k of [`n:${name}`, `ni:${name}|${clientIp(req)}`]) { const l = recent(k); l.push(now()); fails.set(k, l); }
}

// Keep the maps small.
setInterval(() => {
  const t = now();
  for (const [k, v] of passed) if (v < t) passed.delete(k);
  for (const [k, v] of otps) if (v.exp < t) otps.delete(k);
  for (const k of Array.from(sends.keys())) { const l = sends.get(k).filter((x) => x > t - 60 * MIN); if (l.length) sends.set(k, l); else sends.delete(k); }
  for (const k of Array.from(fails.keys())) recent(k);
}, 5 * MIN).unref();

// ---------- super-admin-only routes ----------
async function requireTop(req, res, next) {
  const p = verifyAdminTokenString(bearer(req));
  if (!p) return res.status(401).json({ success: false, code: 'TOKEN_INVALID', message: 'Please log in again.' });
  try {
    const name = cleanName(p.name);
    const role = String(p.role || '');
    const ok = name && isTopRole(role) && await model().exists({ name, role });
    if (!ok) return res.status(403).json({ success: false, message: 'Only a super admin can do this.' });
    req.admin = p;
    return next();
  } catch (e) {
    return res.status(500).json({ success: false, message: 'Server error' });
  }
}

module.exports = {
  isTopRole, cleanName, clientIp,
  markPassword, passwordPassed, clearPassword,
  sendGate, newOtp, storeOtp, checkOtp,
  passwordLimit, passwordFailed,
  requireTop,
  OTP_LIFE_SECONDS: OTP_LIFE / 1000,
};
