// YouTube AUTO engine — its own collections (all yt_auto_*, nothing shared).
// Everything ships OFF: an empty settings doc has auto on = false.
//
//   yt_auto_settings  one document: every on/off switch + brand bits
//   yt_auto_shown     one row per listing shown in a video (30-day no-repeat)
//   yt_video_queue    one row per built video: what it is, status, youtube id

const mongoose = require('mongoose');
const { Schema } = mongoose;
const model = (name, schema, collection) =>
  mongoose.models[name] || mongoose.model(name, schema, collection);

const AutoSettingsSchema = new Schema({
  key: { type: String, default: 'main', unique: true },

  // ── master + Shorts ──
  autoOn:        { type: Boolean, default: false }, // master switch for auto-upload
  shortsOn:      { type: Boolean, default: false },
  shortsPerDay:  { type: Number,  default: 1 },     // 1..4
  cardsPerShort: { type: Number,  default: 6 },     // 3..9 listings per Short
  // ── evening round-up (16:9) ──
  eveningOn:     { type: Boolean, default: false },
  // ── optional extras (cost money / need assets) ──
  voiceOn:       { type: Boolean, default: false }, // OpenAI TTS, costs $
  musicOn:       { type: Boolean, default: false },
  // ── repost (phase 2, need Meta) ──
  fbOn:          { type: Boolean, default: false },
  igOn:          { type: Boolean, default: false },

  // ── brand bits shown on the video ──
  officePhone:   { type: String, default: '' },      // set in the panel before going live
  brandColor:    { type: String, default: '0x2F747F' }, // Pondy Property teal
  logoPath:      { type: String, default: '/opt/pondy/ppcpondy-api/brand/pplogo.png' },
  siteText:      { type: String, default: 'pondyproperty.com' },

  // ── runtime bookkeeping ──
  dailyCap:      { type: Number,  default: 1 },      // uploads/day ceiling (safety)
  lastUploadAt:  { type: Date,    default: null },
  eveningDate:   { type: String,  default: '' },     // YYYY-MM-DD the evening video went out
  quotaParkedTill: { type: Date,  default: null },   // set on quotaExceeded
  lastError:     { type: String,  default: '' },
  updatedBy:     { type: String,  default: '' },
}, { timestamps: true });

const ShownSchema = new Schema({
  ppcId:   { type: Number, index: true },
  videoId: { type: String, default: '' },
  shownAt: { type: Date,   default: Date.now, index: true },
}, { timestamps: true });

const QueueSchema = new Schema({
  kind:       { type: String, default: 'short' },      // short | evening
  ppcIds:     { type: [Number], default: [] },
  filePath:   { type: String, default: '' },           // local mp4 (deleted after upload)
  thumbPath:  { type: String, default: '' },
  title:      { type: String, default: '' },
  status:     { type: String, default: 'queued', index: true }, // queued | uploaded | failed | skipped
  youtubeId:  { type: String, default: '' },
  playlistId: { type: String, default: '' },
  dry:        { type: Boolean, default: false },
  error:      { type: String, default: '' },
  attempts:   { type: Number, default: 0 },
  uploadedAt: { type: Date,   default: null },
}, { timestamps: true });

module.exports = {
  YtAutoSettings: model('YtAutoSettings', AutoSettingsSchema, 'yt_auto_settings'),
  YtAutoShown:    model('YtAutoShown', ShownSchema, 'yt_auto_shown'),
  YtVideoQueue:   model('YtVideoQueue', QueueSchema, 'yt_video_queue'),
};
