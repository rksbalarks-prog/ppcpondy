// Pondy Pass (shared login across Rent Pondy / Pondy Property / Pondy Job) —
// Pondy Property wiring. See ./router.js for the routes and ./ticket.js for the
// ticket format (shared byte-for-byte with Rent Pondy and Pondy Job).
//
// Wiring, in server.js:
//     const pondyHub = require('./PondyHub');
//     app.use('/PPC', pondyHub.router);
// The old /verify-otp must NOT give a hubTicket: that OTP can be read by others
// (see ./otp.js).
//
// Admin routes (/hub/admin/*) use the same guard as the other admin-only
// endpoints here: requireAdmin (Bearer admin token from utils/adminAuth).

const createHubRouter = require('./router');
const ticket = require('./ticket');
const UserLogin = require('../user/UserModel');
const { requireAdmin } = require('../utils/adminAuth');
const { sendUserOtpSms } = require('../utils/smsSender');

const OWN = 'pp';

const router = createHubRouter({
  own: OWN,
  UserLogin,
  adminGuard: [requireAdmin],
  adminName: (req) => (req.admin && req.admin.name) || '',
  // Carry the phone's admin remark / conversion status onto the new login
  // record, exactly like /send-otp does.
  classify: (phone) => UserLogin.getClassification(phone),
  sendSms: async (phone, otp) => !!(await sendUserOtpSms(phone, otp)).success,
  // The code goes by SMS only (the OneMSG WhatsApp copy was removed on 18 Dec 2026).
});

module.exports = {
  router,
  ticketFor: (phone) => ticket.ticketFor(phone, OWN),
};
