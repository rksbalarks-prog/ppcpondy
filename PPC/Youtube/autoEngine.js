// YouTube AUTO engine — the brain. Picks active property listings, builds a
// Short with videoBuilder, uploads it to the connected channel, records what
// was shown (30-day no-repeat), respects a daily cap + self-pace, parks on quota.
//
// NOTHING happens unless BOTH switches are on (autoOn && shortsOn) — the cron
// calls run() every 5 min and it returns immediately while off. Preview is a
// dry build (no upload, no "shown" record) the owner can watch on demand.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const yt = require('./client');
const builder = require('./videoBuilder');
const { YtAutoSettings, YtAutoShown, YtVideoQueue } = require('./autoModels');
const { YtLog } = require('./models');
const AddModel = require('../AddModel');
const tts = require('./tts');
const social = require('./social');

const APP = path.resolve(__dirname, '..');            // /opt/pondy/ppcpondy-api (live) or repo PPC/
const UPLOADS = path.join(APP, 'uploads');
const MUSIC_DIR = path.join(APP, 'brand', 'music');
const MUSIC_CREDIT = 'Music: "Carefree" by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0 — http://creativecommons.org/licenses/by/4.0/';
const PUBLIC_UPLOADS = process.env.YT_PUBLIC_UPLOADS || 'https://pondyproperty.com/PPC/uploads';
const REPEAT_DAYS = 30;
const MIN_CARDS = 3;

function log(action, detail, who) { return YtLog.create({ action, detail: String(detail || '').slice(0, 500), who: who || '' }).catch(() => {}); }

async function getSettings() {
  let d = await YtAutoSettings.findOne({ key: 'main' });
  if (!d) { try { d = await YtAutoSettings.create({ key: 'main' }); } catch (_) { d = await YtAutoSettings.findOne({ key: 'main' }); } }
  return d;
}

async function saveSettings(input = {}, who = '') {
  const d = await getSettings();
  const bools = ['autoOn', 'shortsOn', 'eveningOn', 'voiceOn', 'musicOn', 'fbOn', 'igOn'];
  for (const k of bools) if (k in input) d[k] = !!input[k];
  if ('shortsPerDay' in input) d.shortsPerDay = Math.min(4, Math.max(1, parseInt(input.shortsPerDay, 10) || 1));
  if ('cardsPerShort' in input) d.cardsPerShort = Math.min(9, Math.max(3, parseInt(input.cardsPerShort, 10) || 6));
  if ('dailyCap' in input) d.dailyCap = Math.min(10, Math.max(1, parseInt(input.dailyCap, 10) || 1));
  if (typeof input.officePhone === 'string') d.officePhone = input.officePhone.trim();
  if (typeof input.brandColor === 'string' && input.brandColor.trim()) d.brandColor = input.brandColor.trim();
  if (typeof input.logoPath === 'string' && input.logoPath.trim()) d.logoPath = input.logoPath.trim();
  if (typeof input.siteText === 'string' && input.siteText.trim()) d.siteText = input.siteText.trim();
  d.updatedBy = who;
  await d.save();
  await log('auto-settings', JSON.stringify({ autoOn: d.autoOn, shortsOn: d.shortsOn, perDay: d.shortsPerDay }), who);
  return d;
}

function resolvePhoto(s) {
  if (!s || /^https?:/i.test(String(s))) return null;
  const p = String(s).startsWith('/') ? String(s) : path.join(APP, String(s));
  return fs.existsSync(p) ? p : null;
}
const ok = (v) => { const s = String(v == null ? '' : v).trim().toLowerCase(); return s && s !== 'undefined' && s !== 'null'; };
const JUNK = new Set(['not specified', 'notspecified', '0', 'na', 'n/a', 'none', 'nil', '-', 'null', 'undefined', 'not mentioned', 'anyone', 'for anyone']);
const good = (v) => ok(v) && !JUNK.has(String(v).trim().toLowerCase());

// Pick `count` eligible listings: active + photos on disk + a real type + some
// locality, not shown in the last 30 days, never-shown first then newest.
async function pickListings(count) {
  const since = new Date(Date.now() - REPEAT_DAYS * 86400000);
  const recent = await YtAutoShown.distinct('ppcId', { shownAt: { $gte: since } });
  const everShown = await YtAutoShown.distinct('ppcId');
  const recentSet = new Set(recent);
  const everSet = new Set(everShown);

  const cand = await AddModel.find(
    { status: 'active', isDeleted: { $ne: true }, photos: { $exists: true, $not: { $size: 0 } } },
    { ppcId: 1, propertyType: 1, propertyMode: 1, bedrooms: 1, price: 1, minPrice: 1, maxPrice: 1, area: 1, city: 1, district: 1, furnished: 1, totalArea: 1, areaUnit: 1, photos: 1, createdAt: 1 }
  ).sort({ createdAt: -1 }).limit(200).lean();

  const eligible = [];
  for (const p of cand) {
    if (recentSet.has(p.ppcId)) continue;
    // Only COMPLETE listings — a real property type and some location.
    // "Call for Price" is allowed (price may be 0).
    const hasType = good(p.propertyType);
    const hasLoc = good(p.area) || good(p.city);
    if (!hasType || !hasLoc) continue;
    const ph = (p.photos || []).map(resolvePhoto).find(Boolean);
    if (!ph) continue;
    eligible.push({ p, ph, fresh: !everSet.has(p.ppcId) });
  }
  eligible.sort((a, b) => (b.fresh - a.fresh)); // never-shown first, stable (already newest-first)
  return eligible.slice(0, count);
}

function seo(items, o) {
  const areas = [...new Set(items.map((x) => x.p.area || x.p.city).filter(ok))].slice(0, 4);
  const where = areas.length ? areas.join(', ') : 'Puducherry';
  const title = `Property for sale in ${where} | ${o.siteText}`.slice(0, 95);
  const body = items.map((x) => {
    const L = builder.lines(x.p);
    return `• ${L.title} — ${L.rent} — ${L.loc}`;
  }).join('\n');
  const phone = o.officePhone ? `📞 Call / WhatsApp: ${o.officePhone}\n` : '';
  const desc = `Latest properties for sale in Puducherry & around.\n\n${body}\n\n${phone}🌐 ${o.siteText}\n\n#pondyproperty #propertyforsale #puducherry #pondicherry #realestate`;
  const tags = ['pondy property', 'property for sale pondicherry', 'house for sale puducherry', 'real estate', 'puducherry', 'pondicherry', ...areas.map((a) => a.toLowerCase())];
  return { title, description: desc, tags };
}

function opts(d) {
  return { office: d.officePhone, color: d.brandColor, logo: d.logoPath, site: d.siteText };
}

function pickMusic() {
  try { const f = fs.readdirSync(MUSIC_DIR).filter((x) => /\.mp3$/i.test(x)); return f.length ? path.join(MUSIC_DIR, f[Math.floor(Math.random() * f.length)]) : null; }
  catch (_) { return null; }
}

// Tanglish voice-over (Tamil script + English keywords) — matches the WhatsApp
// bot voice. On-screen card text stays English (ffmpeg can't shape Tamil); only
// the spoken narration is Tamil. One crisp line per listing, so the voice
// describes EACH property (not one generic blurb), and each card holds for its line.
const VOICE_INSTRUCTIONS = 'Speak like a warm, friendly real-estate agent from Puducherry happily telling a customer about new properties for sale. Natural, human and lively, with gentle enthusiasm — never robotic or monotone. The text mixes Tamil and English; pronounce the Tamil words naturally and clearly.';
const CTA_LINE = 'மேல விவரங்களுக்கு, screen-ல இருக்கற number-க்கு call அல்லது WhatsApp பண்ணுங்க. pondyproperty.com-ஐ இன்னைக்கே பாருங்க!';

function spokenPrice(p) {
  const a = Number(p.price) > 0 ? Number(p.price) : (Number(p.minPrice) > 0 ? Number(p.minPrice) : 0);
  if (!(a > 0)) return 'விலைக்கு call பண்ணுங்க';
  if (a >= 10000000) return `விலை ${(a / 10000000).toFixed(2).replace(/\.?0+$/, '')} கோடி ரூபாய்`;
  if (a >= 100000)   return `விலை ${(a / 100000).toFixed(2).replace(/\.?0+$/, '')} லட்சம் ரூபாய்`;
  return `விலை ${a.toLocaleString('en-IN')} ரூபாய்`;
}

function lineText(p, isFirst) {
  const bhk = good(p.bedrooms) ? (/^\d+$/.test(String(p.bedrooms).trim()) ? String(p.bedrooms).trim() + ' BHK ' : String(p.bedrooms).trim() + ' ') : '';
  const type = good(p.propertyType) ? p.propertyType : (good(p.propertyMode) ? p.propertyMode : 'property');
  const where = good(p.area) ? p.area : (good(p.city) ? p.city : 'புதுச்சேரி');
  const intro = isFirst ? 'Pondy Property-ல விற்பனைக்கு புதிய சொத்துகள்! ' : '';
  return `${intro}${where}-ல ${bhk}${type}, ${spokenPrice(p)}.`;
}

// Per-card voices + closing voice + music, honouring the switches (preview may
// override). A voice failure falls back to silent cards.
async function audioFor(items, d, over = {}) {
  const wantVoice = over.voice != null ? !!over.voice : !!d.voiceOn;
  const wantMusic = over.music != null ? !!over.music : !!d.musicOn;
  let voices = null, ctaVoice = null, musicMp3 = null, credit = '';
  if (wantVoice) {
    try {
      voices = [];
      for (let i = 0; i < items.length; i++) voices.push(await tts.speak(lineText(items[i].p, i === 0), { instructions: VOICE_INSTRUCTIONS }));
      ctaVoice = await tts.speak(CTA_LINE, { instructions: VOICE_INSTRUCTIONS });
    } catch (e) { await log('voice-fail', e.message); voices = null; ctaVoice = null; }
  }
  if (wantMusic) { musicMp3 = pickMusic(); if (musicMp3) credit = MUSIC_CREDIT; }
  return { voices, ctaVoice, musicMp3, credit };
}

// On-demand DRY build: make one Short, drop it in public uploads, return the URL.
// Does NOT upload and does NOT record "shown" (so it never burns the pool).
async function buildPreview(count, over = {}) {
  const d = await getSettings();
  const n = Math.min(9, Math.max(MIN_CARDS, count || d.cardsPerShort));
  const items = await pickListings(n);
  if (items.length < 2) throw new Error('Not enough fresh listings with photos right now (got ' + items.length + ').');
  const av = await audioFor(items, d, over);
  const { mp4, thumb } = await builder.buildShort(items, { ...opts(d), outDir: UPLOADS, voices: av.voices, ctaVoice: av.ctaVoice, musicMp3: av.musicMp3 });
  const name = path.basename(mp4), tname = path.basename(thumb);
  await log('preview', 'built ' + items.map((x) => '#' + x.p.ppcId).join(' '));
  return {
    cards: items.length,
    videoUrl: PUBLIC_UPLOADS + '/' + name,
    thumbUrl: PUBLIC_UPLOADS + '/' + tname,
    ppcIds: items.map((x) => x.p.ppcId),
  };
}

// ── Evening round-up (16:9) ──
function eveningSeo(items, o) {
  const areas = [...new Set(items.map((x) => x.p.area || x.p.city).filter(ok))].slice(0, 5);
  const where = areas.length ? areas.join(', ') : 'Puducherry';
  const title = `Evening round-up — properties for sale in ${where} | ${o.siteText}`.slice(0, 95);
  const body = items.map((x) => { const L = builder.lines(x.p); return `• ${L.title} — ${L.rent} — ${L.loc}`; }).join('\n');
  const phone = o.officePhone ? `📞 Call / WhatsApp: ${o.officePhone}\n` : '';
  const desc = `Today's properties for sale in Puducherry & around.\n\n${body}\n\n${phone}🌐 ${o.siteText}\n\n#pondyproperty #propertyforsale #puducherry #pondicherry #realestate`;
  const tags = ['pondy property', 'property for sale pondicherry', 'real estate puducherry', 'puducherry', 'pondicherry', ...areas.map((a) => a.toLowerCase())];
  return { title, description: desc, tags };
}

// On-demand DRY build of the 16:9 evening round-up (no upload, no "shown").
async function buildEveningPreview(count, over = {}) {
  const d = await getSettings();
  const n = Math.min(14, Math.max(3, count || (d.cardsPerShort + 4)));
  const items = await pickListings(n);
  if (items.length < 3) throw new Error('Not enough fresh listings with photos right now (got ' + items.length + ').');
  const av = await audioFor(items, d, over);
  const { mp4, thumb } = await builder.buildEvening(items, { ...opts(d), outDir: UPLOADS, voices: av.voices, ctaVoice: av.ctaVoice, musicMp3: av.musicMp3 });
  const name = path.basename(mp4), tname = path.basename(thumb);
  await log('evening-preview', 'built ' + items.map((x) => '#' + x.p.ppcId).join(' '));
  return { cards: items.length, videoUrl: PUBLIC_UPLOADS + '/' + name, thumbUrl: PUBLIC_UPLOADS + '/' + tname, ppcIds: items.map((x) => x.p.ppcId) };
}

function istYmd() {
  const ist = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60000);
  return ist.toISOString().slice(0, 10);
}
function istHourNow() {
  const ist = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60000);
  return ist.getHours();
}

// Once-a-day 16:9 evening round-up, after the evening hour (default 19:00 IST).
async function maybeEvening(dry = false) {
  const d = await getSettings();
  if (!d.autoOn || !d.eveningOn) return { skipped: 'evening off' };
  const conn = await yt.settingsDoc();
  if (!yt.isConnected(conn)) return { skipped: 'not connected' };
  if (d.quotaParkedTill && new Date(d.quotaParkedTill).getTime() > Date.now()) return { skipped: 'quota parked' };
  const today = istYmd();
  if (d.eveningDate === today) return { skipped: 'evening already today' };
  const hour = parseInt(process.env.YT_EVENING_HOUR || '19', 10);
  if (istHourNow() < hour) return { skipped: 'before evening hour (' + hour + ')' };
  const n = Math.min(14, Math.max(4, d.cardsPerShort + 4));
  const items = await pickListings(n);
  if (items.length < 3) { await log('evening-skip', 'only ' + items.length + ' fresh listings'); return { skipped: 'too few listings' }; }
  if (dry) { await log('evening-dry', 'would upload ' + items.map((x) => '#' + x.p.ppcId).join(' ')); return { dry: true, evening: true, ppcIds: items.map((x) => x.p.ppcId) }; }
  const meta = eveningSeo(items, d);
  const av = await audioFor(items, d);
  if (av.credit) meta.description += '\n\n' + av.credit;
  const q = await YtVideoQueue.create({ kind: 'evening', ppcIds: items.map((x) => x.p.ppcId), title: meta.title, status: 'queued' });
  let built;
  try {
    built = await builder.buildEvening(items, { ...opts(d), outDir: UPLOADS, voices: av.voices, ctaVoice: av.ctaVoice, musicMp3: av.musicMp3 });
    q.filePath = built.mp4; q.thumbPath = built.thumb; await q.save();
    const video = await yt.uploadVideo(built.mp4, { ...meta, privacyStatus: 'public' });
    q.youtubeId = video.id; q.status = 'uploaded'; q.uploadedAt = new Date(); await q.save();
    await YtAutoShown.insertMany(items.map((x) => ({ ppcId: x.p.ppcId, videoId: video.id })));
    d.eveningDate = today; d.lastError = ''; await d.save();
    try { await yt.setThumbnail(video.id, built.thumb); } catch (_) {}
    await log('evening-upload', video.id + ' ' + items.map((x) => '#' + x.p.ppcId).join(' '));
    let takenE = false;
    try { takenE = await social.enqueue({ kind: 'evening', file: built.mp4, title: meta.title, caption: meta.description, youtubeId: video.id }, d); }
    catch (e) { await log('social-enqueue-err', e.message); }
    if (!takenE) { try { fs.unlinkSync(built.mp4); } catch (_) {} }
    try { fs.unlinkSync(built.thumb); } catch (_) {}
    return { uploaded: video.id, evening: true, ppcIds: items.map((x) => x.p.ppcId) };
  } catch (e) {
    q.status = 'failed'; q.error = e.message; q.attempts += 1; await q.save();
    if (e.reason === 'quotaExceeded') { const park = new Date(); park.setUTCHours(park.getUTCHours() + 8); d.quotaParkedTill = park; await d.save(); await log('evening-quota', 'parked'); return { skipped: 'quota exceeded' }; }
    d.lastError = e.message; await d.save();
    await log('evening-error', e.message);
    try { if (built && built.mp4) fs.unlinkSync(built.mp4); } catch (_) {}
    return { error: e.message };
  }
}

// Build one montage clip the Live engine loops as the broadcast source.
async function buildLoopClip(count) {
  const d = await getSettings();
  const n = Math.min(14, Math.max(4, count || (d.cardsPerShort + 4)));
  const items = await pickListings(n);
  if (items.length < 3) throw new Error('Not enough fresh listings with photos to go live (got ' + items.length + ').');
  const av = await audioFor(items, d);
  const built = await builder.buildEvening(items, { ...opts(d), outDir: UPLOADS, voices: av.voices, ctaVoice: av.ctaVoice, musicMp3: av.musicMp3 });
  return { mp4: built.mp4, thumb: built.thumb, ppcIds: items.map((x) => x.p.ppcId), title: eveningSeo(items, d).title };
}

// Upload a file the owner picked themselves (kind 'manual'); reposts to FB/IG if
// the switches are on. asReel=true => treat as a vertical Short (IG Reel allowed).
async function uploadManual({ filePath, title, description, privacy, asReel }) {
  const conn = await yt.settingsDoc();
  if (!yt.isConnected(conn)) throw new Error('Connect your YouTube channel first (Channel & comments tab).');
  const d = await getSettings();
  const t = String(title || '').trim() || ('pondyproperty.com — ' + new Date().toLocaleDateString('en-IN'));
  const priv = privacy === 'unlisted' ? 'unlisted' : (privacy === 'private' ? 'private' : 'public');
  const kind = asReel ? 'short' : 'manual';
  const q = await YtVideoQueue.create({ kind: 'manual', ppcIds: [], title: t, status: 'queued', filePath });
  try {
    const video = await yt.uploadVideo(filePath, { title: t, description: String(description || ''), privacyStatus: priv });
    q.youtubeId = video.id; q.status = 'uploaded'; q.uploadedAt = new Date(); await q.save();
    await log('manual-upload', video.id + ' ' + t);
    let taken = false;
    try { taken = await social.enqueue({ kind, file: filePath, title: t, caption: String(description || ''), youtubeId: video.id }, d); }
    catch (e) { await log('social-enqueue-err', e.message); }
    if (!taken) { try { fs.unlinkSync(filePath); } catch (_) {} }
    return { uploaded: video.id, title: t, privacy: priv };
  } catch (e) {
    q.status = 'failed'; q.error = e.message; q.attempts += 1; await q.save();
    if (e.reason === 'quotaExceeded') { const park = new Date(); park.setUTCHours(park.getUTCHours() + 8); d.quotaParkedTill = park; await d.save(); }
    try { fs.unlinkSync(filePath); } catch (_) {}
    throw e;
  }
}

// IST day start, for "uploaded today" counting.
function istDayStart() {
  const ist = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60000);
  ist.setHours(0, 0, 0, 0);
  return new Date(ist.getTime() - (330 + new Date().getTimezoneOffset()) * 60000);
}

async function uploadedToday() {
  return YtVideoQueue.countDocuments({ status: 'uploaded', uploadedAt: { $gte: istDayStart() } });
}

// The 5-minute tick. dry=true logs what it WOULD do without building/uploading.
async function run(dry = false) {
  const d = await getSettings();
  // Evening round-up rides the same 5-min cron (once/day, after the evening hour).
  if (!dry && d.autoOn && d.eveningOn) { try { await maybeEvening(false); } catch (e) { await log('evening-tick-err', e.message); } }
  // Facebook/Instagram repost queue rides the same tick — a safe no-op until Meta
  // is connected and fbOn/igOn are on, and it keeps draining even when Master is off.
  if (!dry) { try { await social.tick(d); } catch (e) { await log('social-tick-err', e.message); } }
  if (!d.autoOn || !d.shortsOn) return { skipped: 'off' };
  const conn = await yt.settingsDoc();
  if (!yt.isConnected(conn)) return { skipped: 'not connected' };
  if (d.quotaParkedTill && new Date(d.quotaParkedTill).getTime() > Date.now()) return { skipped: 'quota parked' };

  const perDay = Math.max(1, d.shortsPerDay);
  const cap = Math.max(perDay, d.dailyCap);
  const done = await uploadedToday();
  if (done >= cap) return { skipped: 'daily cap (' + cap + ') reached' };

  // self-pace: spread perDay uploads across the day
  const gapMin = Math.max(5, Math.floor((24 * 60) / perDay) - 2);
  if (d.lastUploadAt && (Date.now() - new Date(d.lastUploadAt).getTime()) < gapMin * 60000) {
    return { skipped: 'waiting for next slot (' + gapMin + 'm gap)' };
  }

  const items = await pickListings(d.cardsPerShort);
  if (items.length < MIN_CARDS) { await log('auto-skip', 'only ' + items.length + ' fresh listings'); return { skipped: 'too few listings' }; }

  if (dry) { await log('auto-dry', 'would upload ' + items.map((x) => '#' + x.p.ppcId).join(' ')); return { dry: true, ppcIds: items.map((x) => x.p.ppcId) }; }

  const meta = seo(items, d);
  const av = await audioFor(items, d);
  if (av.credit) meta.description += '\n\n' + av.credit;
  const q = await YtVideoQueue.create({ kind: 'short', ppcIds: items.map((x) => x.p.ppcId), title: meta.title, status: 'queued' });
  let built;
  try {
    built = await builder.buildShort(items, { ...opts(d), outDir: UPLOADS, voices: av.voices, ctaVoice: av.ctaVoice, musicMp3: av.musicMp3 });
    q.filePath = built.mp4; q.thumbPath = built.thumb; await q.save();
    const video = await yt.uploadVideo(built.mp4, { ...meta, privacyStatus: 'public' });
    q.youtubeId = video.id; q.status = 'uploaded'; q.uploadedAt = new Date(); await q.save();
    // record shown (30-day no-repeat)
    await YtAutoShown.insertMany(items.map((x) => ({ ppcId: x.p.ppcId, videoId: video.id })));
    d.lastUploadAt = new Date(); d.lastError = ''; await d.save();
    try { await yt.setThumbnail(video.id, built.thumb); } catch (_) {} // best effort
    await log('auto-upload', video.id + ' ' + items.map((x) => '#' + x.p.ppcId).join(' '));
    // Repost to Facebook/Instagram if those switches are on. enqueue TAKES the
    // mp4 (moves it) when it accepts; otherwise we delete it ourselves.
    let taken = false;
    try { taken = await social.enqueue({ kind: 'short', file: built.mp4, title: meta.title, caption: meta.description, youtubeId: video.id }, d); }
    catch (e) { await log('social-enqueue-err', e.message); }
    if (!taken) { try { fs.unlinkSync(built.mp4); } catch (_) {} }
    try { fs.unlinkSync(built.thumb); } catch (_) {}
    return { uploaded: video.id, ppcIds: items.map((x) => x.p.ppcId) };
  } catch (e) {
    q.status = 'failed'; q.error = e.message; q.attempts += 1; await q.save();
    if (e.reason === 'quotaExceeded') {
      const park = new Date(); park.setUTCHours(park.getUTCHours() + 8);
      d.quotaParkedTill = park; await d.save();
      await log('auto-quota', 'quota exceeded — parked till ' + park.toISOString());
      return { skipped: 'quota exceeded' };
    }
    d.lastError = e.message; await d.save();
    await log('auto-error', e.message);
    try { if (built && built.mp4) fs.unlinkSync(built.mp4); } catch (_) {}
    return { error: e.message };
  }
}

async function status() {
  const d = await getSettings();
  const conn = await yt.settingsDoc();
  return {
    autoOn: d.autoOn, shortsOn: d.shortsOn, eveningOn: d.eveningOn, voiceOn: d.voiceOn, musicOn: d.musicOn, fbOn: d.fbOn, igOn: d.igOn,
    shortsPerDay: d.shortsPerDay, cardsPerShort: d.cardsPerShort, dailyCap: d.dailyCap,
    officePhone: d.officePhone, brandColor: d.brandColor, logoPath: d.logoPath, siteText: d.siteText,
    connected: yt.isConnected(conn),
    uploadedToday: await uploadedToday(),
    lastUploadAt: d.lastUploadAt, quotaParkedTill: d.quotaParkedTill, lastError: d.lastError,
    poolFresh: (await pickListings(999)).length,
  };
}

async function recent(n) {
  return YtVideoQueue.find({}).sort({ createdAt: -1 }).limit(n || 30).lean();
}

module.exports = { getSettings, saveSettings, buildPreview, buildEveningPreview, buildLoopClip, maybeEvening, uploadManual, run, status, recent, pickListings };
