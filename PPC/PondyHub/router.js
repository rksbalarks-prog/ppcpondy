// Pondy Pass — shared login between Rent Pondy (rp), Pondy Property (pp) and
// Pondy Job (pj). The same file lives in the rp and pp backends; ./index.js
// wires it to this backend (own app code, UserLogin model, admin guard).
//
// Mounted under /PPC:
//   GET  /hub/config            public: { sharedLogin, showOtherApps }
//   POST /hub/sso               { ticket, loginMode } -> log in here with a ticket from any Pondy app
//   POST /hub/otp/send, /hub/otp/verify   the app's own login OTP (see ./otp.js)
//   GET  /hub/admin/settings    admin: the two switches + who changed them last
//   PUT  /hub/admin/settings    admin: { sharedLogin?, showOtherApps? }
//   GET  /hub/admin/stats       admin: ?days=30 -> logins / new users that came from other apps
//
// Never logs the secret or a ticket.

const express = require('express');
const { verify, ticketFor, phone10, hubSecret } = require('./ticket');
const { HubSettings, HubSsoLog } = require('./models');
const addOtpRoutes = require('./otp');

const APPS = ['rp', 'pp', 'pj'];
const CACHE_MS = 10 * 1000;

const toBool = (v) => {
  if (v === true || v === false) return v;
  if (v === 'true' || v === 1 || v === '1') return true;
  if (v === 'false' || v === 0 || v === '0') return false;
  return undefined;
};

/**
 * opts:
 *   own         'rp' | 'pp'  — the app this backend is (issuer of fresh tickets)
 *   UserLogin   the backend's UserLogin mongoose model
 *   adminGuard  array of express middleware protecting /hub/admin/*
 *   adminName   (req) => name of the admin making the change
 *   classify    optional async (phone) => extra fields to copy onto a new login record
 *   sendSms     async (phone10, otp) => true/false   sends the app's login OTP
 *   sendExtra   optional second way to send it, e.g. WhatsApp
 */
function createHubRouter({ own, UserLogin, adminGuard = [], adminName = () => '', classify = null, sendSms = null, sendExtra = null }) {
  const router = express.Router();

  let cache = null;
  let cacheAt = 0;

  async function readSettings(fresh = false) {
    if (!fresh && cache && Date.now() - cacheAt < CACHE_MS) return cache;
    const doc = await HubSettings.findOne({ key: 'main' }).lean();
    const s = {
      sharedLogin: doc && typeof doc.sharedLogin === 'boolean' ? doc.sharedLogin : true,
      showOtherApps: doc && typeof doc.showOtherApps === 'boolean' ? doc.showOtherApps : true,
      updatedAt: (doc && doc.updatedAt) || null,
      updatedBy: (doc && doc.updatedBy) || '',
    };
    cache = s;
    cacheAt = Date.now();
    return s;
  }

  // ---------------------------------------------------------------- public

  router.get('/hub/config', async (req, res) => {
    try {
      const s = await readSettings();
      res.json({ sharedLogin: s.sharedLogin, showOtherApps: s.showOtherApps });
    } catch (e) {
      // No settings readable: fall back to the defaults (both ON).
      res.json({ sharedLogin: true, showOtherApps: true });
    }
  });

  router.post('/hub/sso', async (req, res) => {
    try {
      if (!hubSecret()) return res.status(503).json({ error: 'hub not configured' });

      const s = await readSettings();
      if (!s.sharedLogin) return res.status(403).json({ error: 'shared login is off', code: 'off' });

      const body = req.body || {};
      const t = verify(body.ticket);
      if (!t) return res.status(401).json({ error: 'invalid ticket' });
      const phone = t.p;

      // Same banned / deleted guard as this app's OTP login.
      const blocked = await UserLogin.findOne({
        phone,
        status: { $in: ['banned', 'deleted'] },
      }).sort({ loginDate: -1 });
      if (blocked) {
        if (blocked.status === 'banned') {
          return res.status(403).json({
            error: 'Account banned',
            bannedDate: blocked.bannedDate,
            bannedReason: blocked.bannedReason,
            staffName: blocked.staffName,
          });
        }
        if (blocked.status === 'deleted') {
          return res.status(403).json({
            error: 'Account deleted',
            deletedDate: blocked.deletedDate,
          });
        }
      }

      // findOne-based (not city-scoped): any earlier record for this phone here.
      const newUser = !(await UserLogin.exists({ phone }));

      let extra = {};
      if (classify) {
        try { extra = (await classify(phone)) || {}; } catch (_) { extra = {}; }
      }

      // Record it like a verified OTP login. loginMode stays 'app' / 'web'
      // (the UserLogin enum); the source app is kept in hub_sso_logs.
      const userLogin = await UserLogin.create({
        ...extra,
        phone,
        loginDate: new Date(),
        otpStatus: 'verified',
        countryCode: '+91',
        loginMode: body.loginMode === 'web' ? 'web' : 'app',
        version: body.version ? String(body.version).slice(0, 40) : null,
        status: 'active',
      });

      try {
        await HubSsoLog.create({ phone, from: t.iss, newUser, at: new Date() });
      } catch (e) {
        console.error('[PondyHub] log write failed:', e.message);
      }

      res.status(200).json({
        ok: true,
        phone,
        hubTicket: ticketFor(phone, own),
        newUser,
        // Same shape as the OTP verify response, so the app can reuse its code.
        user: {
          phone: userLogin.phone,
          countryCode: userLogin.countryCode,
          status: userLogin.status,
          loginDate: userLogin.loginDate,
          loginMode: userLogin.loginMode,
          version: userLogin.version,
          otpStatus: userLogin.otpStatus,
        },
      });
    } catch (e) {
      console.error('[PondyHub] sso failed:', e.message);
      res.status(500).json({ error: 'shared login failed' });
    }
  });

  if (sendSms) addOtpRoutes(router, { own, UserLogin, sendSms, sendExtra, classify });

  // ---------------------------------------------------------------- admin

  router.get('/hub/admin/settings', ...adminGuard, async (req, res) => {
    try {
      res.json(await readSettings(true));
    } catch (e) {
      res.status(500).json({ error: 'could not read settings', message: e.message });
    }
  });

  router.put('/hub/admin/settings', ...adminGuard, async (req, res) => {
    try {
      const body = req.body || {};
      const $set = {};
      const sl = toBool(body.sharedLogin);
      const so = toBool(body.showOtherApps);
      if (sl !== undefined) $set.sharedLogin = sl;
      if (so !== undefined) $set.showOtherApps = so;
      if (!Object.keys($set).length) {
        return res.status(400).json({ error: 'send sharedLogin and/or showOtherApps (true/false)' });
      }
      $set.updatedAt = new Date();
      $set.updatedBy = String(adminName(req) || '').slice(0, 80);

      await HubSettings.findOneAndUpdate({ key: 'main' }, { $set }, { upsert: true, new: true, setDefaultsOnInsert: true });
      cache = null;
      res.json(await readSettings(true));
    } catch (e) {
      res.status(500).json({ error: 'could not save settings', message: e.message });
    }
  });

  router.get('/hub/admin/stats', ...adminGuard, async (req, res) => {
    try {
      let days = parseInt(req.query.days, 10);
      if (!Number.isFinite(days) || days < 1) days = 30;
      if (days > 365) days = 365;
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const rows = await HubSsoLog.aggregate([
        { $match: { at: { $gte: since } } },
        {
          $group: {
            _id: '$from',
            logins: { $sum: 1 },
            newUsers: { $sum: { $cond: ['$newUser', 1, 0] } },
          },
        },
      ]);

      const byApp = {};
      APPS.forEach((a) => { byApp[a] = { logins: 0, newUsers: 0 }; });
      const totals = { logins: 0, newUsers: 0 };
      rows.forEach((r) => {
        if (!byApp[r._id]) return;
        byApp[r._id] = { logins: r.logins, newUsers: r.newUsers };
        totals.logins += r.logins;
        totals.newUsers += r.newUsers;
      });

      const recentRows = await HubSsoLog.find({}).sort({ at: -1 }).limit(50).lean();
      const recent = recentRows.map((r) => ({ phone: r.phone, from: r.from, newUser: !!r.newUser, at: r.at }));

      res.json({ days, totals, byApp, recent });
    } catch (e) {
      res.status(500).json({ error: 'could not read stats', message: e.message });
    }
  });

  return router;
}

module.exports = createHubRouter;
