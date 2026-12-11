// Pondy Pass - the app's own private OTP (3 Dec 2026).
//
// A pass opens the person's account in ALL three Pondy apps, so it may only be
// given after an OTP nobody else can read. The older OTP routes of this backend
// send the code back in their reply and keep it readable in UserLogin, so they
// do not give passes. This one:
//   - never sends the code back and never stores it (only an HMAC of it),
//   - never writes it to UserLogin, a log or a message log,
//   - 5 tries per code, 6 codes per hour and number, 5 minutes to use it.
//
// Mounted by ./router.js under /PPC:
//   POST /hub/otp/send    { phoneNumber, loginMode, version, countryCode }
//   POST /hub/otp/verify  { phoneNumber, otp } -> { hubTicket, user }

const crypto = require('crypto');
const { ticketFor, phone10, hubSecret } = require('./ticket');
const { HubOtp } = require('./models');

const TTL_MS = 5 * 60 * 1000;
const COOLDOWN_MS = 25 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_TRIES = 5;
const MAX_SENDS_PER_HOUR = 6;

const hashOf = (phone, salt, otp) =>
  crypto.createHmac('sha256', hubSecret()).update(`hub-otp|${phone}|${salt}|${otp}`).digest('hex');

const sameHash = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * opts:
 *   own         'rp' | 'pp'
 *   UserLogin   the backend's UserLogin model
 *   sendSms     async (phone10, otp) => true | false
 *   sendExtra   optional async (phone10, otp) => true | false (a second, unlogged channel)
 *   classify    optional async (phone) => extra fields for the login record
 */
function addOtpRoutes(router, { own, UserLogin, sendSms, sendExtra = null, classify = null }) {
  // Same banned / deleted answer as this app's other logins. null = may log in.
  async function blocked(phone) {
    const u = await UserLogin.findOne({ phone, status: { $in: ['banned', 'deleted'] } }).sort({ loginDate: -1 });
    if (!u) return null;
    if (u.status === 'banned') {
      return { error: 'Account banned', bannedDate: u.bannedDate, bannedReason: u.bannedReason, staffName: u.staffName };
    }
    return { error: 'Account deleted', deletedDate: u.deletedDate };
  }

  router.post('/hub/otp/send', async (req, res) => {
    try {
      if (!hubSecret()) return res.status(503).json({ error: 'hub not configured' });
      const body = req.body || {};
      const digits = String(body.phoneNumber || '').replace(/\D/g, '');
      const ok = digits.length === 10 || (digits.length === 12 && digits.startsWith('91'));
      if (!ok) return res.status(400).json({ error: 'Invalid Indian phone number format' });
      const phone = phone10(digits);

      const no = await blocked(phone);
      if (no) return res.status(403).json(no);

      const now = Date.now();
      const otp = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(8).toString('hex');

      // Take a turn in one step (no two requests can slip through together).
      await HubOtp.updateOne({ phone }, { $setOnInsert: { phone } }, { upsert: true }).catch((e) => {
        if (e.code !== 11000) throw e; // made by another request just now
      });
      await HubOtp.updateOne(
        { phone, windowStart: { $lt: new Date(now - HOUR_MS) } },
        { $set: { windowStart: new Date(now), sends: 0 } }
      );
      const row = await HubOtp.findOneAndUpdate(
        { phone, sends: { $lt: MAX_SENDS_PER_HOUR }, sentAt: { $lt: new Date(now - COOLDOWN_MS) } },
        {
          $set: { hash: hashOf(phone, salt, otp), salt, tries: 0, sentAt: new Date(now), expiresAt: new Date(now + TTL_MS), loginId: null },
          $inc: { sends: 1 },
        },
        { new: true }
      );
      if (!row) return res.status(429).json({ error: 'Too many OTP requests. Please wait a little and try again.' });

      const sent = await Promise.all([
        Promise.resolve(sendSms(phone, otp)).catch(() => false),
        sendExtra ? Promise.resolve(sendExtra(phone, otp)).catch(() => false) : false,
      ]);
      if (!sent.some(Boolean)) {
        await HubOtp.updateOne({ phone, salt }, { $set: { hash: '' } });
        return res.status(500).json({ error: 'Failed to send OTP' });
      }

      // The admin login report still sees the attempt - without the code.
      try {
        const extra = classify ? await classify(phone).catch(() => ({})) : {};
        const rec = await UserLogin.create({
          ...(extra || {}),
          phone,
          loginDate: new Date(),
          otpStatus: 'pending',
          countryCode: '+91',
          loginMode: body.loginMode === 'web' ? 'web' : 'app',
          version: body.version ? String(body.version).slice(0, 40) : null,
          status: 'active',
        });
        await HubOtp.updateOne({ phone, salt }, { $set: { loginId: rec._id } });
      } catch (e) {
        console.error('[PondyHub] otp login record failed:', e.message);
      }

      res.json({ message: 'OTP sent successfully', sms: !!sent[0], whatsapp: !!sent[1] });
    } catch (e) {
      console.error('[PondyHub] otp send failed:', e.message);
      res.status(500).json({ error: 'Failed to send OTP' });
    }
  });

  router.post('/hub/otp/verify', async (req, res) => {
    try {
      if (!hubSecret()) return res.status(503).json({ error: 'hub not configured' });
      const body = req.body || {};
      const phone = phone10(body.phoneNumber);
      const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
      if (!phone || !/^\d{6}$/.test(otp)) return res.status(400).json({ error: 'Phone number and OTP are required' });

      // Count the try BEFORE looking at the code.
      const row = await HubOtp.findOneAndUpdate(
        { phone, hash: { $ne: '' }, expiresAt: { $gt: new Date() }, tries: { $lt: MAX_TRIES } },
        { $inc: { tries: 1 } },
        { new: true }
      );
      if (!row) return res.status(401).json({ error: 'OTP expired. Please request a new OTP.' });
      if (!sameHash(row.hash, hashOf(phone, row.salt, otp))) return res.status(401).json({ error: 'Invalid OTP' });

      const no = await blocked(phone);
      if (no) return res.status(403).json(no);

      // One use only.
      const used = await HubOtp.findOneAndUpdate({ phone, hash: row.hash }, { $set: { hash: '' } });
      if (!used) return res.status(401).json({ error: 'OTP expired. Please request a new OTP.' });

      let rec = row.loginId
        ? await UserLogin.findByIdAndUpdate(row.loginId, { $set: { otpStatus: 'verified', loginDate: new Date() } }, { new: true })
        : null;
      if (!rec) {
        rec = await UserLogin.create({
          phone, loginDate: new Date(), otpStatus: 'verified', countryCode: '+91', loginMode: 'app', status: 'active',
        });
      }

      res.json({
        message: 'OTP verified successfully',
        hubTicket: ticketFor(phone, own),
        user: {
          phone: rec.phone,
          countryCode: rec.countryCode,
          status: rec.status,
          loginDate: rec.loginDate,
          loginMode: rec.loginMode,
          version: rec.version,
          otpStatus: rec.otpStatus,
        },
      });
    } catch (e) {
      console.error('[PondyHub] otp verify failed:', e.message);
      res.status(500).json({ error: 'Error verifying OTP' });
    }
  });
}

module.exports = addOtpRoutes;
