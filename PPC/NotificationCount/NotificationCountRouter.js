// GET /notification-user-count?phoneNumber=  (added 15 Dec 2026)
//
// Callers read data.count:
//   website BuyerSidebar.jsx:231, MoreSidebar.jsx:226, OwnerSidebar.jsx:233,
//           TabsPage.jsx:232 (badge = /notifications/count + this)
//   app     account_service.dart:286 (asCount -> 'count')
//
// Same rule as the existing /notification-unread-count (Details/DetailRouter.js):
// unread NotificationUser rows whose recipientPhoneNumber is +91XXXXXXXXXX,
// 91XXXXXXXXXX or XXXXXXXXXX, de-duplicated by ppcId + message. The website
// puts "+91…" unencoded in the query (arrives as " 91…"), so only the last
// 10 digits are used. Read only.
const express = require('express');
const NotificationUser = require('../Notification/NotificationDetailModel');

const router = express.Router();

router.get('/notification-user-count', async (req, res) => {
  try {
    const digits = String(req.query.phoneNumber == null ? '' : req.query.phoneNumber).replace(/\D/g, '');
    const d10 = digits.slice(-10);
    if (d10.length !== 10) {
      return res.status(400).json({ message: 'Phone number is required', count: 0 });
    }

    const unread = await NotificationUser.find(
      { recipientPhoneNumber: { $in: ['+91' + d10, '91' + d10, d10] }, isRead: false },
      'ppcId message'
    ).lean();

    const unique = new Set(unread.map((n) => `${n.ppcId}_${n.message}`));
    return res.status(200).json({ message: 'Unread notification count fetched successfully', count: unique.size });
  } catch (err) {
    return res.status(500).json({ message: 'Internal Server Error', error: err.message });
  }
});

module.exports = router;
