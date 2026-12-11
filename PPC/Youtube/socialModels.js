// Facebook + Instagram repost — its own collections. Everything starts empty/OFF.
//   yt_meta_settings  one document: the Meta app, the token, the chosen Page + IG
//   yt_social_posts   one row per finished video, with a status PER target

const mongoose = require('mongoose');
const { Schema } = mongoose;
const model = (name, schema, collection) =>
  mongoose.models[name] || mongoose.model(name, schema, collection);

const MetaSchema = new Schema({
  key:         { type: String, default: 'main', unique: true },
  appId:       { type: String, default: '' },
  appSecret:   { type: String, default: '' },
  // Typed in by the owner. The account manages many Pages, so a Page is only
  // ever used when its id matches exactly — never "the first one".
  wantPageId:  { type: String, default: '' },
  wantIgId:    { type: String, default: '' },
  userToken:   { type: String, default: '' },
  userExpires: { type: Date,   default: null },
  pageId:      { type: String, default: '' },
  pageName:    { type: String, default: '' },
  pageToken:   { type: String, default: '' },
  igId:        { type: String, default: '' },
  igName:      { type: String, default: '' },
  igToken:     { type: String, default: '' }, // token of the Page that Instagram hangs off
  granted:     { type: [String], default: [] },
  connectedAt: { type: Date,   default: null },
  lastError:   { type: String, default: '' },
}, { timestamps: true });

// queued -> working -> done | failed | skip
const SocialSchema = new Schema({
  kind:        { type: String, default: 'short' }, // short | evening
  youtubeId:   { type: String, default: '', index: true },
  fileName:    { type: String, default: '' },      // in the public folder
  title:       { type: String, default: '' },
  caption:     { type: String, default: '' },
  fbStatus:    { type: String, default: 'queued' },
  fbId:        { type: String, default: '' },
  fbError:     { type: String, default: '' },
  igStatus:    { type: String, default: 'queued' },
  igContainer: { type: String, default: '' },
  igStarted:   { type: Date,   default: null },
  igId:        { type: String, default: '' },
  igError:     { type: String, default: '' },
  doneAt:      { type: Date,   default: null, index: true },
}, { timestamps: true });

module.exports = {
  YtMeta:   model('YtMeta', MetaSchema, 'yt_meta_settings'),
  YtSocial: model('YtSocial', SocialSchema, 'yt_social_posts'),
};
