/**
 * Platform settings the admin can switch (10 Dec 2026, same as Rent Pondy).
 *
 *   chennaiEnabled  — the Pondicherry / Chennai city split. OFF = the app and
 *                     website hide the Chennai choice and every list shows all
 *                     records as one city (utils/baseFilter.js).
 *
 * Routes (mounted under /PPC):
 *   GET /platform-config                 public: { chennaiEnabled, bases }
 *   GET /platform-config/admin           admin token
 *   PUT /platform-config/admin           admin token: { chennaiEnabled }
 * ('/platform-config/admin', not '/admin/platform-config': GET /admin/:id in
 *  Admin/AdminRouter.js is mounted earlier and would swallow it.)
 */
const express = require('express');
const mongoose = require('mongoose');
const { requireAdmin } = require('../utils/adminAuth');
const { setChennaiEnabled } = require('../utils/cityConfig');

const platformSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    chennaiEnabled: { type: Boolean, default: true },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true }
);

const PlatformSetting =
  mongoose.models.PlatformSetting || mongoose.model('PlatformSetting', platformSettingSchema);

const KEY = 'main';

async function getSettings() {
  let doc = await PlatformSetting.findOne({ key: KEY }).lean();
  if (!doc) {
    doc = (await PlatformSetting.findOneAndUpdate(
      { key: KEY },
      { $setOnInsert: { key: KEY } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )).toObject();
  }
  return doc;
}

async function refresh() {
  try {
    const s = await getSettings();
    setChennaiEnabled(s.chennaiEnabled !== false);
  } catch (e) {
    // DB not ready yet: keep the last known value
  }
}

// Read once the DB is connected, then every minute.
if (mongoose.connection.readyState === 1) refresh();
else mongoose.connection.once('open', refresh);
setInterval(refresh, 60 * 1000).unref();

const publicView = (s) => ({
  chennaiEnabled: s.chennaiEnabled !== false,
  bases: s.chennaiEnabled !== false ? ['PY', 'CH'] : ['PY'],
});

const router = express.Router();

router.get('/platform-config', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(publicView(await getSettings()));
  } catch (e) {
    res.status(500).json({ message: 'Could not read the settings.' });
  }
});

router.get('/platform-config/admin', requireAdmin, async (req, res) => {
  try {
    res.json(await getSettings());
  } catch (e) {
    res.status(500).json({ message: 'Could not read the settings.' });
  }
});

router.put('/platform-config/admin', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const set = {
      updatedBy: String((req.admin && (req.admin.name || req.admin.userName)) || req.headers['x-admin-name'] || '').slice(0, 80),
    };
    if (typeof body.chennaiEnabled === 'boolean') set.chennaiEnabled = body.chennaiEnabled;
    const doc = await PlatformSetting.findOneAndUpdate(
      { key: KEY },
      { $set: set, $setOnInsert: { key: KEY } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    setChennaiEnabled(doc.chennaiEnabled !== false);
    res.json(doc);
  } catch (e) {
    res.status(500).json({ message: 'Could not save the settings.' });
  }
});

module.exports = { router, getSettings, PlatformSetting };
