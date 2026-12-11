// Pondy Pass (shared login) — the two collections it owns.
//
//   hub_settings   one document {key:'main'}: sharedLogin, showOtherApps
//                  (both ON when there is no document yet)
//   hub_sso_logs   one row per login that arrived from another Pondy app
//   hub_otps       one row per number: the HMAC of its current app OTP (./otp.js)
//
// Own collections only; nothing here touches the existing user collections.

const mongoose = require('mongoose');

const { Schema } = mongoose;
const model = (name, schema, collection) =>
  mongoose.models[name] || mongoose.model(name, schema, collection);

const HubSettingsSchema = new Schema({
  key: { type: String, default: 'main', unique: true },
  sharedLogin: { type: Boolean, default: true },
  showOtherApps: { type: Boolean, default: true },
  updatedAt: { type: Date, default: null },
  updatedBy: { type: String, default: '' },
});

const HubSsoLogSchema = new Schema({
  phone: { type: String, index: true },
  from: { type: String, enum: ['rp', 'pp', 'pj'] },
  newUser: { type: Boolean, default: false },
  at: { type: Date, default: Date.now, index: true },
});

const HubOtpSchema = new Schema({
  phone: { type: String, unique: true },
  hash: { type: String, default: '' },
  salt: { type: String, default: '' },
  tries: { type: Number, default: 0 },
  sends: { type: Number, default: 0 },
  windowStart: { type: Date, default: () => new Date(0) },
  sentAt: { type: Date, default: () => new Date(0) },
  expiresAt: { type: Date, default: () => new Date(0) },
  loginId: { type: Schema.Types.ObjectId, default: null },
});

const HubSettings = model('HubSettings', HubSettingsSchema, 'hub_settings');
const HubSsoLog = model('HubSsoLog', HubSsoLogSchema, 'hub_sso_logs');
const HubOtp = model('HubOtp', HubOtpSchema, 'hub_otps');

module.exports = { HubSettings, HubSsoLog, HubOtp };
