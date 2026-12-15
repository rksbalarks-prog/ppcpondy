// Called-experience routes (added 15 Dec 2026).
//
//   POST /called-experience  { phoneNumber, ppcId, selectCalledReasons, reasonCalled? }
//     website DetailProperty.jsx:399, Details.jsx:682 read response.data.status:
//       'calledExperienceLogged' | 'alreadyCalled'
//     app property_service.dart:321 (any 2xx = recorded)
//   GET  /get-all-called-experiences  -> { data: [ { _id, ppcId, ownerName,
//       phoneNumber (owner), adminName, calledExprience: [ { phoneNumber,
//       selectCalledReasons, reasonCalled, date } ] } ] }
//     admin GetCalledExpirence.jsx:22, PPCStaffReport.jsx:261
//
// Answers are stored in the new ppc_called_experiences collection; the old
// AddModel.calledExprience entries are merged into the admin list (read only).
const express = require('express');
const AddModel = require('../AddModel');
const PpcCalledExperience = require('./CalledExperienceModel');
const { CALLED_REASONS } = require('./CalledExperienceModel');
const { baseFilter } = require('../utils/baseFilter');
const { getScopedBase } = require('../utils/baseScope');
const { verifyAdminTokenString } = require('../utils/adminAuth');

const router = express.Router();

function last10(phone) {
  return String(phone == null ? '' : phone).replace(/\D/g, '').slice(-10);
}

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

const ts = (d) => (d ? new Date(d).getTime() || 0 : 0);

router.post('/called-experience', async (req, res) => {
  try {
    const body = req.body || {};
    const ppcId = Number(String(body.ppcId == null ? '' : body.ppcId).trim());
    const phone10 = last10(body.phoneNumber);
    const selectCalledReasons = String(body.selectCalledReasons || '').trim();
    const reasonCalled = String(body.reasonCalled || '').trim().slice(0, 1000);

    if (!Number.isFinite(ppcId) || ppcId <= 0) {
      return res.status(400).json({ message: 'A valid ppcId is required' });
    }
    if (phone10.length !== 10) {
      return res.status(400).json({ message: 'A valid phone number is required' });
    }
    if (selectCalledReasons && !CALLED_REASONS.includes(selectCalledReasons)) {
      return res.status(400).json({ message: `selectCalledReasons must be one of: ${CALLED_REASONS.join(', ')}` });
    }
    if (!selectCalledReasons && !reasonCalled) {
      return res.status(400).json({ message: 'Please choose a reason' });
    }

    const property = await AddModel.findOne({ ppcId }, 'ppcId calledExprience.phoneNumber').lean();
    if (!property) return res.status(404).json({ message: 'Property not found' });

    const legacyDup = (property.calledExprience || []).some((c) => last10(c && c.phoneNumber) === phone10);
    const dup = legacyDup || (await PpcCalledExperience.exists({ ppcId, phone10 }));
    if (dup) {
      return res.status(200).json({
        status: 'alreadyCalled',
        message: 'You have already shared your call experience for this property.',
        ppcId,
      });
    }

    let doc;
    try {
      doc = await PpcCalledExperience.create({
        ppcId,
        phoneNumber: String(body.phoneNumber).trim(),
        phone10,
        selectCalledReasons,
        reasonCalled,
      });
    } catch (e) {
      if (e && e.code === 11000) {
        return res.status(200).json({
          status: 'alreadyCalled',
          message: 'You have already shared your call experience for this property.',
          ppcId,
        });
      }
      throw e;
    }

    return res.status(200).json({
      status: 'calledExperienceLogged',
      message: 'Your call experience has been recorded!',
      ppcId,
      data: doc,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Error saving call experience', error: err.message });
  }
});

router.get('/get-all-called-experiences', optionalAdmin, async (req, res) => {
  try {
    const PROPERTY_FIELDS = 'ppcId ownerName phoneNumber propertyMode propertyType addedBy approvedBy';
    const groups = new Map(); // ppcId -> row

    const ensure = (p, ppcId) => {
      let g = groups.get(ppcId);
      if (!g) {
        g = {
          _id: p && p._id ? String(p._id) : `ppc-${ppcId}`,
          ppcId,
          ownerName: (p && p.ownerName) || '',
          phoneNumber: (p && p.phoneNumber) || '',
          adminName: (p && (p.addedBy || p.approvedBy)) || '',
          propertyMode: (p && p.propertyMode) || '',
          propertyType: (p && p.propertyType) || '',
          calledExprience: [],
        };
        groups.set(ppcId, g);
      }
      return g;
    };

    // Old answers stored on the property (read only; city-base scoped by the model plugin).
    const legacy = await AddModel.find(
      { 'calledExprience.0': { $exists: true } },
      PROPERTY_FIELDS + ' calledExprience'
    ).lean();
    legacy.forEach((p) => {
      const g = ensure(p, Number(p.ppcId));
      (p.calledExprience || []).forEach((c) => {
        g.calledExprience.push({
          _id: c._id ? String(c._id) : undefined,
          phoneNumber: c.phoneNumber || '',
          selectCalledReasons: c.selectCalledReasons || '',
          reasonCalled: c.reasonCalled || '',
          date: c.date || null,
        });
      });
    });

    // New answers.
    const fresh = await PpcCalledExperience.find({}).sort({ date: -1 }).lean();
    const missing = [...new Set(fresh.map((f) => f.ppcId))].filter((id) => !groups.has(id));
    const props = missing.length ? await AddModel.find({ ppcId: { $in: missing } }, PROPERTY_FIELDS).lean() : [];
    const propMap = new Map(props.map((p) => [Number(p.ppcId), p]));
    const scoped = Object.keys(baseFilter(getScopedBase())).length > 0;

    fresh.forEach((f) => {
      const p = propMap.get(f.ppcId);
      if (!groups.has(f.ppcId) && scoped && !p) return; // outside the active city base
      const g = ensure(p, f.ppcId);
      g.calledExprience.push({
        _id: String(f._id),
        phoneNumber: f.phoneNumber,
        selectCalledReasons: f.selectCalledReasons || '',
        reasonCalled: f.reasonCalled || '',
        date: f.date || f.createdAt,
      });
    });

    const data = [...groups.values()]
      .map((g) => {
        g.calledExprience.sort((a, b) => ts(b.date) - ts(a.date));
        return g;
      })
      .filter((g) => g.calledExprience.length > 0)
      .sort((a, b) => ts(b.calledExprience[0].date) - ts(a.calledExprience[0].date));

    return res.status(200).json({ message: 'Called experiences fetched', count: data.length, data });
  } catch (err) {
    return res.status(500).json({ message: 'Error fetching called experiences', error: err.message });
  }
});

module.exports = router;
