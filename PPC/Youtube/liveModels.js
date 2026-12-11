// YouTube Live + Facebook Live — its own collections. Everything starts OFF.
//   yt_live_settings  one document: the switch, the daily window, FB mirror
//   yt_live_sessions  one row per broadcast (for the activity log)

const mongoose = require('mongoose');
const { Schema } = mongoose;
const model = (name, schema, collection) =>
  mongoose.models[name] || mongoose.model(name, schema, collection);

const LiveSettingsSchema = new Schema({
  key:         { type: String, default: 'main', unique: true },
  liveOn:      { type: Boolean, default: false },  // allow the daily scheduled Live
  fbMirror:    { type: Boolean, default: false },  // also stream to Facebook Live
  startHour:   { type: Number, default: 14 },      // IST hour to go live (kept away from PM's 18–22)
  durationMin: { type: Number, default: 60 },      // how long to stay live
  privacy:     { type: String, default: 'public' },
  liveDate:    { type: String, default: '' },       // YYYY-MM-DD of the last scheduled start (once/day)
  lastError:   { type: String, default: '' },
}, { timestamps: true });

// status: live -> ended | error
const LiveSessionSchema = new Schema({
  startedAt:   { type: Date,   default: Date.now },
  endedAt:     { type: Date,   default: null },
  status:      { type: String, default: 'live' },
  source:      { type: String, default: 'manual' }, // manual | scheduled
  broadcastId: { type: String, default: '' },
  watchUrl:    { type: String, default: '' },
  fbId:        { type: String, default: '' },
  ppcIds:     { type: [Number], default: [] },
  error:       { type: String, default: '' },
}, { timestamps: true });

module.exports = {
  YtLiveSettings: model('YtLiveSettings', LiveSettingsSchema, 'yt_live_settings'),
  YtLiveSession:  model('YtLiveSession', LiveSessionSchema, 'yt_live_sessions'),
};
