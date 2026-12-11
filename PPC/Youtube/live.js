// YouTube Live (+ optional Facebook Live mirror).
//
// The owner clicks "Go live" — we build one montage clip of the day's listings,
// open a YouTube broadcast (and a Facebook live video if asked), then ffmpeg
// loops the clip to the RTMP ingest(s). "Stop" ends everything. A safety timer
// also stops it after the set number of minutes so a forgotten stream can never
// run forever.
//
// Only ONE broadcast at a time (a single ffmpeg on the box). Everything ships
// OFF: nothing streams until the owner turns Live on and presses Go live.

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const yt = require('./client');
const meta = require('./meta');
const auto = require('./autoEngine');
const { YtLiveSettings, YtLiveSession } = require('./liveModels');
const { YtLog } = require('./models');

const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const LIVE_DIR = path.resolve(__dirname, '..', 'uploads', 'live');

let current = null; // { session, child, loopFile, broadcastId, fbId, stopping, timer }

async function log(action, detail) { try { await YtLog.create({ action, detail: String(detail || '').slice(0, 500) }); } catch (_) {} }

async function settings() {
  let d = await YtLiveSettings.findOne({ key: 'main' });
  if (!d) { try { d = await YtLiveSettings.create({ key: 'main' }); } catch (_) { d = await YtLiveSettings.findOne({ key: 'main' }); } }
  return d;
}

function isLive() { return !!(current && current.child && current.child.exitCode === null && !current.child.killed); }

// Re-encode a looping clip to FLV. veryfast keeps one 1080p30 stream in budget.
// With more than one target we fan out through the tee muxer; onfail=ignore so a
// failing Facebook ingest can never take YouTube down.
function spawnFfmpeg(loopFile, targets) {
  const out = targets.length > 1
    ? ['-f', 'tee', '-map', '0:v', '-map', '0:a', targets.map((u) => '[f=flv:onfail=ignore]' + u).join('|')]
    : ['-f', 'flv', targets[0]];
  const args = [
    '-hide_banner', '-loglevel', 'warning',
    '-stream_loop', '-1', '-re', '-i', loopFile,
    '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '60', '-r', '30',
    '-b:v', '4500k', '-maxrate', '4500k', '-bufsize', '9000k',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
    ...out,
  ];
  return spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
}

function cleanup(c) {
  try { if (c && c.loopFile) fs.unlinkSync(c.loopFile); } catch (_) {}
}

async function onFfmpegExit(c, code, errbuf) {
  if (c.stopping) return; // expected: stopLive handles the rest
  await log('live-ffmpeg-exit', 'code ' + code + ' ' + String(errbuf || '').slice(-300));
  try { if (c.session) { c.session.status = 'error'; c.session.endedAt = new Date(); c.session.error = 'stream stopped (ffmpeg ' + code + ')'; await c.session.save(); } } catch (_) {}
  // YouTube's enableAutoStop ends the broadcast when the stream drops; FB too.
  if (c.fbId) { try { await meta.liveEnd(c.fbId); } catch (_) {} }
  if (c.timer) clearTimeout(c.timer);
  cleanup(c);
  if (current === c) current = null;
}

async function startLive({ source = 'manual', title, description, fbMirror } = {}) {
  if (isLive()) throw new Error('Already live. Stop the current broadcast first.');
  const conn = await yt.settingsDoc();
  if (!yt.isConnected(conn)) throw new Error('Connect your YouTube channel first (Channel & comments tab).');
  const d = await settings();
  if (!d.liveOn) throw new Error('Turn the Live switch on first.');
  const doFb = fbMirror != null ? !!fbMirror : !!d.fbMirror;

  // Build the montage the broadcast will loop.
  const clip = await auto.buildLoopClip(0);
  fs.mkdirSync(LIVE_DIR, { recursive: true });
  const loopFile = path.join(LIVE_DIR, 'loop_' + Date.now() + '.mp4');
  try { fs.renameSync(clip.mp4, loopFile); }
  catch (e) { if (e.code !== 'EXDEV') throw e; fs.copyFileSync(clip.mp4, loopFile); fs.unlinkSync(clip.mp4); }
  try { fs.unlinkSync(clip.thumb); } catch (_) {}

  const vTitle = (title && title.trim()) || clip.title || 'Pondy Property — Live';
  let yl;
  try {
    yl = await yt.liveCreate({ title: vTitle, description: description || '', privacyStatus: d.privacy || 'public' });
  } catch (e) { cleanup({ loopFile }); throw new Error('YouTube: ' + e.message); }
  if (!yl.rtmpUrl || !yl.streamName) { cleanup({ loopFile }); throw new Error('YouTube gave no RTMP ingest address.'); }
  const targets = [yl.rtmpUrl.replace(/\/+$/, '') + '/' + yl.streamName];

  let fbId = '';
  if (doFb) {
    try { const fl = await meta.liveCreate(vTitle, description || ''); fbId = fl.id; targets.push(fl.streamUrl); }
    catch (e) { await log('live-fb-err', e.message); } // YouTube still goes ahead
  }

  const session = await YtLiveSession.create({
    status: 'live', source, broadcastId: yl.broadcastId, watchUrl: yl.watchUrl, fbId, ppcIds: clip.ppcIds,
  });
  const child = spawnFfmpeg(loopFile, targets);
  const c = { session, child, loopFile, broadcastId: yl.broadcastId, fbId, stopping: false, timer: null };
  current = c;
  let errbuf = '';
  if (child.stderr) child.stderr.on('data', (b) => { errbuf = (errbuf + b.toString()).slice(-2000); });
  child.on('error', (e) => { log('live-ffmpeg-spawn-err', e.message); });
  child.on('exit', (code) => { onFfmpegExit(c, code, errbuf); });

  const mins = Math.max(5, Math.min(240, d.durationMin || 60));
  c.timer = setTimeout(() => { stopLive('duration').catch(() => {}); }, mins * 60000);

  await log('live-start', yl.broadcastId + (fbId ? ' +fb' : '') + ' ' + clip.ppcIds.map((x) => '#' + x).join(' '));
  d.lastError = ''; await d.save();
  return { broadcastId: yl.broadcastId, watchUrl: yl.watchUrl, fb: !!fbId, cards: clip.ppcIds.length, stopsInMin: mins };
}

async function stopLive(reason) {
  if (!current) return { stopped: false, note: 'not live' };
  const c = current; c.stopping = true;
  current = null;
  if (c.timer) clearTimeout(c.timer);
  try { c.child.kill('SIGINT'); } catch (_) {}
  setTimeout(() => { try { if (c.child && c.child.exitCode === null) c.child.kill('SIGKILL'); } catch (_) {} }, 8000);
  try { await yt.liveTransition(c.broadcastId, 'complete'); } catch (_) {} // autoStop usually already did
  if (c.fbId) { try { await meta.liveEnd(c.fbId); } catch (_) {} }
  try { if (c.session) { c.session.status = 'ended'; c.session.endedAt = new Date(); await c.session.save(); } } catch (_) {}
  cleanup(c);
  await log('live-stop', (reason || 'manual') + ' ' + (c.broadcastId || ''));
  return { stopped: true };
}

async function status() {
  const d = await settings();
  const recent = await YtLiveSession.find({}).sort({ createdAt: -1 }).limit(10).lean();
  const m = await meta.doc();
  const conn = await yt.settingsDoc();
  return {
    liveOn: d.liveOn, fbMirror: d.fbMirror, durationMin: d.durationMin, privacy: d.privacy,
    connected: yt.isConnected(conn), fbReady: meta.canFb(m),
    isLive: isLive(),
    now: isLive() && current ? { broadcastId: current.broadcastId, watchUrl: current.session && current.session.watchUrl, fb: !!current.fbId, since: current.session && current.session.startedAt } : null,
    lastError: d.lastError, recent,
  };
}

async function saveSettings(b) {
  const d = await settings();
  for (const k of ['liveOn', 'fbMirror']) if (k in b) d[k] = !!b[k];
  if ('durationMin' in b) d.durationMin = Math.max(5, Math.min(240, parseInt(b.durationMin, 10) || 60));
  if ('privacy' in b && ['public', 'unlisted', 'private'].includes(b.privacy)) d.privacy = b.privacy;
  await d.save();
  return d;
}

// On boot, any session left "live" by a previous process is stale (its ffmpeg
// died with the old process); mark it ended so the log is honest.
(async function reconcileOnBoot() {
  try { await YtLiveSession.updateMany({ status: 'live' }, { $set: { status: 'ended', endedAt: new Date(), error: 'server restarted' } }); }
  catch (_) { /* db not ready yet; harmless */ }
})();

module.exports = { startLive, stopLive, status, saveSettings, isLive, settings };
