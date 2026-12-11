// YouTube panel — the collections it owns.
//
// Built for Rent Pondy's own channel (its own Google OAuth client, its own
// refresh token). All new collections, prefixed yt_, so nothing here collides
// with any existing code.
//
//   yt_settings   one document: Google OAuth client + tokens + the connected
//                 channel's id / title / live stats
//   yt_logs       audit trail — who connected, replied, hid a comment
//
// Admin-only, read + moderate. No posting/upload engine here (that is the big
// automation project, kept separate).

const mongoose = require('mongoose');

const { Schema } = mongoose;
const model = (name, schema, collection) =>
  mongoose.models[name] || mongoose.model(name, schema, collection);

const SettingsSchema = new Schema({
  key:             { type: String, default: 'main', unique: true },
  // Google OAuth client (pasted once in the admin page)
  clientId:        { type: String, default: '' },
  clientSecret:    { type: String, default: '' },
  // Tokens (set after the owner signs in)
  refreshToken:    { type: String, default: '' },
  accessToken:     { type: String, default: '' },
  accessExpires:   { type: Date,   default: null },
  // The connected channel
  channelId:       { type: String, default: '' },
  channelTitle:    { type: String, default: '' },
  channelThumb:    { type: String, default: '' },
  customUrl:       { type: String, default: '' },
  uploadsPlaylist: { type: String, default: '' },
  subscriberCount: { type: Number, default: 0 },
  videoCount:      { type: Number, default: 0 },
  viewCount:       { type: Number, default: 0 },
  statsAt:         { type: Date,   default: null },
  connectedBy:     { type: String, default: '' },
  connectedAt:     { type: Date,   default: null },
  lastError:       { type: String, default: '' },
  updatedBy:       { type: String, default: '' },
}, { timestamps: true });

const LogSchema = new Schema({
  action: { type: String, default: '' },
  detail: { type: String, default: '' },
  who:    { type: String, default: '' },
  at:     { type: Date,   default: Date.now },
}, { timestamps: true });

module.exports = {
  YtSettings: model('YtSettings', SettingsSchema, 'yt_settings'),
  YtLog:      model('YtLog', LogSchema, 'yt_logs'),
};
