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

const axios = require('axios');
const createHubRouter = require('./router');
const ticket = require('./ticket');
const UserLogin = require('../user/UserModel');
const { requireAdmin } = require('../utils/adminAuth');
const { sendUserOtpSms } = require('../utils/smsSender');

const OWN = 'pp';

// The same WhatsApp copy the app used to ask for through /send-message, sent
// from here so the code never reaches the phone's network reply or a message log.
async function sendWhatsApp(phone, otp) {
  if (!process.env.ONEMSG_APPKEY || !process.env.ONEMSG_AUTHKEY) return false;
  try {
    await axios.post('https://app.onemsg.io/api/create-message', new URLSearchParams({
      appkey: process.env.ONEMSG_APPKEY,
      authkey: process.env.ONEMSG_AUTHKEY,
      to: `91${phone}`,
      message: `Hi there, \u{1F44B}\n\nYour OTP for Pondy property login is: ${otp}\n\nThis OTP expires in 5 minutes.\nNever share this OTP with anyone.\n\nIf you didn't request this OTP, please ignore this message.`,
    }), { timeout: 15000, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    return true;
  } catch (_) {
    return false;
  }
}

const router = createHubRouter({
  own: OWN,
  UserLogin,
  adminGuard: [requireAdmin],
  adminName: (req) => (req.admin && req.admin.name) || '',
  // Carry the phone's admin remark / conversion status onto the new login
  // record, exactly like /send-otp does.
  classify: (phone) => UserLogin.getClassification(phone),
  sendSms: async (phone, otp) => !!(await sendUserOtpSms(phone, otp)).success,
  sendExtra: sendWhatsApp,
});

module.exports = {
  router,
  ticketFor: (phone) => ticket.ticketFor(phone, OWN),
};
