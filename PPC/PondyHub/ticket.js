// Pondy Pass ticket — one login across Rent Pondy (rp), Pondy Property (pp)
// and Pondy Job (pj).
//
// The SAME file lives in both Node backends (rp + pp); Pondy Job has a PHP
// copy. The format MUST stay byte-identical across all three:
//
//   payloadJson = {"v":3,"p":"<10 digits>","iss":"rp"|"pp"|"pj","iat":<unix s>,"exp":<unix s>}
//   part1       = base64url(payloadJson)                       (no padding)
//   sig         = base64url(HMAC_SHA256(key=secret, msg=part1)) (raw 32 bytes, no padding)
//   ticket      = part1 + "." + sig
//
// exp = iat + 180 days. The secret is process.env.PONDY_HUB_SECRET (same value
// in all three backends). It is never logged. With no secret, mint() returns
// null and verify() returns null — callers must treat that as "hub off",
// never crash.
//
// v3 (3 Dec 2026): only given after a private 6-digit OTP with limited tries and
// sends (./otp.js, and the same in Pondy Job) or Firebase. Older passes are refused.

const crypto = require('crypto');

const ISSUERS = ['rp', 'pp', 'pj'];
const TTL_SECONDS = 180 * 24 * 60 * 60;

const b64url = (buf) =>
  Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const b64urlDecode = (s) =>
  Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

const hubSecret = () => process.env.PONDY_HUB_SECRET || '';

/** Last 10 digits of a phone, or '' if it has fewer than 10 digits. */
const phone10 = (v) => {
  const d = String(v == null ? '' : v).replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
};

const sign = (part1, secret) =>
  b64url(crypto.createHmac('sha256', secret).update(part1).digest());

/**
 * Mint a ticket for `phone` issued by `iss` ('rp' | 'pp' | 'pj').
 * opts: { secret, iat, exp } — only for tests / vectors; normal callers pass none.
 * Returns the ticket string, or null (no secret, bad phone, bad issuer).
 */
function mint(phone, iss, opts = {}) {
  const secret = opts.secret !== undefined ? opts.secret : hubSecret();
  if (!secret) return null;
  const p = phone10(phone);
  if (!p || !ISSUERS.includes(iss)) return null;
  const iat = Number.isInteger(opts.iat) ? opts.iat : Math.floor(Date.now() / 1000);
  const exp = Number.isInteger(opts.exp) ? opts.exp : iat + TTL_SECONDS;
  // Key order matters (v, p, iss, iat, exp) — the PHP side encodes the same order.
  const payloadJson = JSON.stringify({ v: 3, p, iss, iat, exp });
  const part1 = b64url(payloadJson);
  return `${part1}.${sign(part1, secret)}`;
}

/**
 * Verify a ticket. Returns { v, p, iss, iat, exp } or null when missing,
 * malformed, tampered with, from an unknown issuer, or expired.
 * opts: { secret, now } — only for tests.
 */
function verify(ticket, opts = {}) {
  const secret = opts.secret !== undefined ? opts.secret : hubSecret();
  if (!secret || typeof ticket !== 'string') return null;
  const parts = ticket.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [part1, sig] = parts;

  const expected = Buffer.from(sign(part1, secret));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;

  let payload;
  try {
    payload = JSON.parse(b64urlDecode(part1).toString('utf8'));
  } catch (_) {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;
  if (payload.v !== 3) return null;
  if (typeof payload.p !== 'string' || !/^\d{10}$/.test(payload.p)) return null;
  if (!ISSUERS.includes(payload.iss)) return null;
  const now = Number.isInteger(opts.now) ? opts.now : Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || !(payload.exp > now)) return null;
  return payload;
}

/** For login responses: a fresh ticket or undefined (so JSON simply omits it). Never throws. */
function ticketFor(phone, iss) {
  try {
    return mint(phone, iss) || undefined;
  } catch (_) {
    return undefined;
  }
}

module.exports = { mint, verify, ticketFor, phone10, hubSecret, ISSUERS, TTL_SECONDS };
