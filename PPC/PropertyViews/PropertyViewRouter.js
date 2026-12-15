// Property view routes (added 15 Dec 2026).
//
//   POST /save-property-view
//     website SaleProperty.jsx:139  body { rentId: <ppcId>, userPhoneNumber }
//     app property_service.dart:148 body { phoneNumber, ppcId }
//     Both shapes are accepted. Callers ignore the reply.
//   GET  /get-all-property-views -> { data: [ { _id, ppcId (string), userPhoneNumber, viewedAt } ] }
//     admin SalePropertyViewsUser.jsx:23 (route /sale-property); the page calls
//     view.ppcId.toLowerCase(), so ppcId is always sent as a string.
//
// New rows go to ppc_property_views; the older SalePropertyView collection is
// merged into the admin list read-only.
const express = require('express');
const AddModel = require('../AddModel');
const SalePropertyView = require('../SalePropertyViewsModel');
const PpcPropertyView = require('./PropertyViewModel');
const { baseFilter } = require('../utils/baseFilter');
const { getScopedBase } = require('../utils/baseScope');
const { verifyAdminTokenString } = require('../utils/adminAuth');

const router = express.Router();

// The app logs a view from the feed tap AND from the detail screen; ignore a
// repeat of the same property by the same phone within this window.
const REPEAT_WINDOW_MS = 2 * 60 * 1000;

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

router.post('/save-property-view', async (req, res) => {
  try {
    const body = req.body || {};
    const rawId = body.ppcId != null && body.ppcId !== '' ? body.ppcId : body.rentId;
    const ppcId = String(rawId == null ? '' : rawId).trim();
    const rawPhone = body.userPhoneNumber != null && body.userPhoneNumber !== '' ? body.userPhoneNumber : body.phoneNumber;
    const userPhoneNumber = String(rawPhone == null ? '' : rawPhone).trim().slice(0, 20);
    const phone10 = last10(userPhoneNumber);

    if (!/^\d{1,12}$/.test(ppcId)) {
      return res.status(400).json({ message: 'A valid ppcId is required' });
    }
    if (userPhoneNumber && phone10.length !== 10) {
      return res.status(400).json({ message: 'Invalid phone number' });
    }

    if (phone10) {
      const recent = await PpcPropertyView.findOne({
        ppcId,
        phone10,
        viewedAt: { $gte: new Date(Date.now() - REPEAT_WINDOW_MS) },
      }).lean();
      if (recent) {
        return res.status(200).json({ message: 'Property view already recorded', duplicate: true, data: recent });
      }
    }

    const doc = await PpcPropertyView.create({
      ppcId,
      userPhoneNumber,
      phone10,
      source: body.rentId != null && body.ppcId == null ? 'web' : 'app',
    });
    return res.status(200).json({ message: 'Property view saved', data: doc });
  } catch (err) {
    return res.status(500).json({ message: 'Error saving property view', error: err.message });
  }
});

router.get('/get-all-property-views', optionalAdmin, async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 0, 0), 100000);
    const qOld = SalePropertyView.find({}, 'ppcId userPhoneNumber viewedAt').sort({ viewedAt: -1 }).lean();
    const qNew = PpcPropertyView.find({}, 'ppcId userPhoneNumber viewedAt').sort({ viewedAt: -1 }).lean();
    if (limit) {
      qOld.limit(limit);
      qNew.limit(limit);
    }
    const [oldViews, newViews] = await Promise.all([qOld, qNew]);

    let data = newViews
      .concat(oldViews)
      .map((v) => ({
        _id: String(v._id),
        ppcId: v.ppcId == null ? '' : String(v.ppcId),
        userPhoneNumber: v.userPhoneNumber || '',
        viewedAt: v.viewedAt || null,
      }));

    // Admin limited to one city base: keep views of properties in that base.
    if (Object.keys(baseFilter(getScopedBase())).length > 0) {
      const ids = [...new Set(data.map((v) => Number(v.ppcId)).filter(Number.isFinite))];
      const props = ids.length ? await AddModel.find({ ppcId: { $in: ids } }, 'ppcId').lean() : [];
      const allowed = new Set(props.map((p) => String(p.ppcId)));
      data = data.filter((v) => allowed.has(v.ppcId));
    }

    data.sort((a, b) => (new Date(b.viewedAt).getTime() || 0) - (new Date(a.viewedAt).getTime() || 0));
    if (limit) data = data.slice(0, limit);

    return res.status(200).json({ message: 'Property views fetched', count: data.length, data });
  } catch (err) {
    return res.status(500).json({ message: 'Error fetching property views', error: err.message });
  }
});

module.exports = router;
