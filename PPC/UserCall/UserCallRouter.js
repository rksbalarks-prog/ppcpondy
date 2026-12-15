// User call log routes (added 15 Dec 2026).
//
// Callers:
//   website  MyCalledList.jsx            GET   /user-call/property-owner/:phone
//            *Menu/*Sidebar/TabsPage.jsx GET   /user-call/property-owner/:phone/count  -> data.count
//            MyCalledList.jsx            PATCH /user-call/soft-delete/:id, /user-call/undo-delete/:id
//   admin    GetUserCalledList.jsx       GET   /get-all-user-call  (plain array)
//                                        PATCH soft-delete / undo-delete, DELETE /user-call/permanent-delete/:id
//   app      account_service.dart        GET   /user-call/property-owner/{p}/count
//            activity_service.dart       GET   /user-call/property-owner/{phone}  (buyer menu "My Called List")
//
// "-owner" routes in this backend answer "which OWNERS' properties did I act
// on" (buyer menu), so /user-call/property-owner/:phone = the properties the
// signed-in user called. A call is recorded by the EXISTING
// POST /contact-send-property (ContactLog: userPhone = the caller,
// postedUserPhone = the owner) on every call tap in the website and the app;
// legacy rows from the old POST /call-user (CallUserList) are shown too.
// Both collections are only READ here; remove/undo state is kept in the new
// ppc_user_call_flags collection (UserCallFlagModel.js).
const express = require('express');
const mongoose = require('mongoose');
const AddModel = require('../AddModel');
const ContactLog = require('../ContactLog');
const CallUserList = require('../CalledUserModel');
const UserCallFlag = require('./UserCallFlagModel');
const { baseFilter } = require('../utils/baseFilter');
const { getScopedBase } = require('../utils/baseScope');
const { verifyAdminTokenString } = require('../utils/adminAuth');

const router = express.Router();

// Property fields the website card (MyCalledList.jsx) and the app row read.
const PROPERTY_FIELDS =
  'ppcId phoneNumber ownerName photos price propertyMode propertyType postedBy ' +
  'nagar area city district state totalArea areaUnit bedrooms facing ownership ' +
  'bestTimeToCall status views';

// ── helpers ────────────────────────────────────────────────────────────────
function last10(phone) {
  return String(phone == null ? '' : phone).replace(/\D/g, '').slice(-10);
}

// Same three stored shapes the notification routes match (+91…, 91…, bare).
function phoneVariants(phone) {
  const d = last10(phone);
  return d.length === 10 ? ['+91' + d, '91' + d, d] : [];
}

// Optional admin token: absent = allowed (central admin auth is added
// elsewhere); present but forged/expired = 401 like requireAdmin.
function optionalAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return next();
  const payload = verifyAdminTokenString(header.slice(7));
  if (!payload) {
    return res.status(401).json({ code: 'TOKEN_INVALID', message: 'Session expired. Please log in again.' });
  }
  req.admin = payload;
  return next();
}

function scopeActive() {
  return Object.keys(baseFilter(getScopedBase())).length > 0;
}

async function loadFlags(ids) {
  if (!ids.length) return new Map();
  const flags = await UserCallFlag.find({ sourceId: { $in: ids } }).lean();
  return new Map(flags.map((f) => [f.sourceId, f]));
}

async function loadProperties(ppcIds) {
  const ids = [...new Set(ppcIds.filter((n) => Number.isFinite(n)))];
  if (!ids.length) return new Map();
  const props = await AddModel.find({ ppcId: { $in: ids } }, PROPERTY_FIELDS).lean();
  return new Map(props.map((p) => [Number(p.ppcId), p]));
}

// Normalised call entries (one per source row) for one caller, or for all.
async function loadCallEntries(variants) {
  const clFilter = variants ? { userPhone: { $in: variants } } : {};
  const cuFilter = variants ? { phoneNumber: { $in: variants } } : {};
  const [logs, legacy] = await Promise.all([
    ContactLog.find(clFilter).lean(),
    CallUserList.find(cuFilter).lean(),
  ]);

  const entries = [];
  logs.forEach((l) => {
    entries.push({
      id: String(l._id),
      source: 'contactLog',
      ppcId: Number(l.ppcId),
      callerPhone: l.userPhone,
      ownerPhone: l.postedUserPhone,
      status: l.status || 'contactSend',
      date: l.contactedAt || l.createdAt,
      createdAt: l.createdAt || l.contactedAt,
      updatedAt: l.updatedAt || l.createdAt || l.contactedAt,
      legacyDeleted: false,
      raw: l,
    });
  });
  legacy.forEach((c) => {
    entries.push({
      id: String(c._id),
      source: 'callUserList',
      ppcId: Number(c.ppcId),
      callerPhone: c.phoneNumber,
      ownerPhone: c.propertyPhoneNumber,
      status: c.status,
      date: c.date || c.createdAt,
      createdAt: c.createdAt || c.date,
      updatedAt: c.updatedAt || c.createdAt || c.date,
      legacyDeleted: !!c.isDeleted,
      raw: c,
    });
  });

  const flags = await loadFlags(entries.map((e) => e.id));
  return entries
    .map((e) => {
      const f = flags.get(e.id);
      return { ...e, purged: !!(f && f.purged), isDeleted: f ? !!f.isDeleted : e.legacyDeleted };
    })
    .filter((e) => !e.purged);
}

const ts = (d) => (d ? new Date(d).getTime() || 0 : 0);

// One row per property (latest call), merged with the property's details.
async function buildUserRows(phone) {
  const variants = phoneVariants(phone);
  const entries = await loadCallEntries(variants);

  const latest = new Map(); // ppcId -> { entry, count }
  entries.forEach((e) => {
    if (!Number.isFinite(e.ppcId)) return;
    const cur = latest.get(e.ppcId);
    if (!cur) latest.set(e.ppcId, { entry: e, count: 1 });
    else {
      cur.count += 1;
      if (ts(e.createdAt) > ts(cur.entry.createdAt)) cur.entry = e;
    }
  });

  const props = await loadProperties([...latest.keys()]);
  const me = last10(phone);
  const rows = [];
  latest.forEach(({ entry, count }, ppcId) => {
    const p = props.get(ppcId);
    if (!p) return; // property gone (or outside the active city base)
    const ownerPhone = p.phoneNumber || entry.ownerPhone || '';
    if (last10(ownerPhone) === me) return; // own listing, not a call to an owner
    rows.push({
      ...p,
      propertyId: p._id,
      _id: entry.id, // the id soft-delete / undo-delete take
      ppcId: p.ppcId,
      phoneNumber: ownerPhone, // card shows/dials the owner's number
      ownerPhoneNumber: ownerPhone,
      interestedUser: ownerPhone, // MyCalledList builds tel: from this
      callerPhoneNumber: entry.callerPhone,
      status: entry.status,
      date: entry.date,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      isDeleted: entry.isDeleted,
      callCount: count,
      source: entry.source,
    });
  });
  rows.sort((a, b) => ts(b.createdAt) - ts(a.createdAt));
  return rows;
}

// ── user routes ────────────────────────────────────────────────────────────
router.get('/user-call/property-owner/:phone/count', async (req, res) => {
  try {
    if (last10(req.params.phone).length !== 10) {
      return res.status(400).json({ message: 'A valid phone number is required', count: 0 });
    }
    const rows = await buildUserRows(req.params.phone);
    const count = rows.filter((r) => !r.isDeleted).length;
    return res.status(200).json({ message: 'Call count fetched', count });
  } catch (err) {
    return res.status(500).json({ message: 'Error fetching call count', error: err.message });
  }
});

router.get('/user-call/property-owner/:phone', async (req, res) => {
  try {
    if (last10(req.params.phone).length !== 10) {
      return res.status(400).json({ message: 'A valid phone number is required' });
    }
    // Plain array: MyCalledList.jsx does response.data.sort(...). Removed rows
    // are included (isDeleted: true) because its "Removed" tab lists them.
    return res.status(200).json(await buildUserRows(req.params.phone));
  } catch (err) {
    return res.status(500).json({ message: 'Error fetching called properties', error: err.message });
  }
});

async function resolveSource(id) {
  if (await ContactLog.exists({ _id: id })) return 'contactLog';
  if (await CallUserList.exists({ _id: id })) return 'callUserList';
  return null;
}

function flagRoute(update, message) {
  return async (req, res) => {
    try {
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ message: 'Invalid call id' });
      }
      const source = await resolveSource(id);
      if (!source) return res.status(404).json({ message: 'Call entry not found' });
      const flag = await UserCallFlag.findOneAndUpdate(
        { sourceId: String(id) },
        { $set: { source, ...update() } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      ).lean();
      return res.status(200).json({
        message,
        data: { _id: String(id), isDeleted: !!flag.isDeleted, purged: !!flag.purged },
      });
    } catch (err) {
      return res.status(500).json({ message: 'Error updating call entry', error: err.message });
    }
  };
}

router.patch(
  '/user-call/soft-delete/:id',
  flagRoute(() => ({ isDeleted: true, deletedAt: new Date() }), 'Call entry removed')
);
router.patch(
  '/user-call/undo-delete/:id',
  flagRoute(() => ({ isDeleted: false, restoredAt: new Date() }), 'Call entry restored')
);
// Admin "Permanent Delete": hides the row everywhere; the source row is kept.
router.delete(
  '/user-call/permanent-delete/:id',
  optionalAdmin,
  flagRoute(() => ({ purged: true, isDeleted: true, purgedAt: new Date() }), 'Call entry deleted')
);

// ── admin list ─────────────────────────────────────────────────────────────
// Plain array (GetUserCalledList.jsx: setCalls(data)), one row per call, with
// the CallUserList column names the table reads.
router.get('/get-all-user-call', optionalAdmin, async (req, res) => {
  try {
    const entries = await loadCallEntries(null);
    const props = await loadProperties(entries.map((e) => e.ppcId));
    const scoped = scopeActive();
    const rows = [];
    entries.forEach((e) => {
      const p = props.get(e.ppcId);
      if (scoped && !p) return; // outside the admin's active city base
      const pr = p || {};
      const r = e.raw;
      const pick = (k) => (r[k] != null && r[k] !== '' ? r[k] : pr[k]);
      rows.push({
        _id: e.id,
        ppcId: Number.isFinite(e.ppcId) ? e.ppcId : r.ppcId,
        phoneNumber: e.callerPhone,
        status: e.status,
        propertyPhoneNumber: pr.phoneNumber || e.ownerPhone || '',
        propertyMode: pick('propertyMode'),
        propertyType: pick('propertyType'),
        postedBy: pick('postedBy'),
        area: pick('area'),
        city: pick('city'),
        district: pick('district'),
        state: pick('state'),
        bestTimeToCall: pick('bestTimeToCall'),
        areaUnit: pick('areaUnit'),
        totalArea: pick('totalArea'),
        bedrooms: pick('bedrooms'),
        facing: pick('facing'),
        ownership: pick('ownership'),
        date: e.date,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
        isDeleted: e.isDeleted,
        source: e.source,
      });
    });
    rows.sort((a, b) => ts(b.createdAt) - ts(a.createdAt));
    return res.status(200).json(rows);
  } catch (err) {
    return res.status(500).json({ message: 'Error fetching call entries', error: err.message });
  }
});

module.exports = router;
