// Reposts a finished YouTube video to Facebook and Instagram.
//   short   -> Facebook Reel + Instagram Reel
//   evening -> Facebook video only (16:9 looks poor in Instagram's tall feed)
//
// Meta fetches the file from a public link, so it sits in its own folder under a
// random name and is deleted when every target is finished, or after 24 hours.
// Each target has its own status: a failed Instagram never re-posts Facebook.
// A target is marked "working" BEFORE Meta is asked to publish, so a crash in
// the middle can leave a post unfinished but can never post it twice.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const meta = require('./meta');
const { YtSocial } = require('./socialModels');

const DIR = process.env.YT_SOCIAL_DIR || path.resolve(__dirname, '..', 'uploads', 'social');
const PUBLIC = process.env.YT_PUBLIC_SOCIAL || 'https://pondyproperty.com/PPC/uploads/social';
const KEEP_MS = 24 * 3600 * 1000;
const IG_WAIT_MS = 40 * 60 * 1000;
const STUCK_MS = 15 * 60 * 1000;
const OPEN = ['queued', 'working'];

// Takes over `file` (moves it). false = not taken; the caller still owns it.
async function enqueue({ kind, file, title, caption, youtubeId }, sw) {
  const m = await meta.doc();
  const fb = !!sw.fbOn && meta.canFb(m);
  const ig = !!sw.igOn && kind === 'short' && meta.canIg(m);
  if ((!fb && !ig) || !fs.existsSync(file)) return false;
  if (youtubeId && await YtSocial.exists({ youtubeId })) return false;
  fs.mkdirSync(DIR, { recursive: true });
  const name = crypto.randomBytes(16).toString('hex') + '.mp4';
  const to = path.join(DIR, name);
  try { fs.renameSync(file, to); }
  catch (e) { if (e.code !== 'EXDEV') return false; fs.copyFileSync(file, to); fs.unlinkSync(file); }
  try {
    await YtSocial.create({
      kind, fileName: name, title: String(title || '').slice(0, 250), caption: caption || '', youtubeId: youtubeId || '',
      fbStatus: fb ? 'queued' : 'skip', igStatus: ig ? 'queued' : 'skip',
    });
  } catch (e) { try { fs.unlinkSync(to); } catch (_) {} throw e; }
  return true;
}

async function postFacebook(row, url, m) {
  if (row.kind !== 'short') {
    const r = await meta.call('POST', m.pageId + '/videos', { base: meta.GRAPH_VIDEO, token: m.pageToken, timeout: 180000, data: { file_url: url, title: row.title, description: row.caption } });
    return r.id;
  }
  const s = await meta.call('POST', m.pageId + '/video_reels', { token: m.pageToken, data: { upload_phase: 'start' } });
  if (!s.video_id) throw new Error('Facebook gave no video id.');
  await meta.call('POST', s.video_id, { base: meta.RUPLOAD, timeout: 120000, headers: { Authorization: 'OAuth ' + m.pageToken, file_url: url } });
  await meta.call('POST', m.pageId + '/video_reels', { token: m.pageToken, data: { upload_phase: 'finish', video_id: s.video_id, video_state: 'PUBLISHED', description: row.caption } });
  return s.video_id;
}

async function stepFacebook(row, url, m) {
  if (row.fbStatus === 'working') {
    if (Date.now() - row.updatedAt.getTime() > STUCK_MS) { row.fbStatus = 'failed'; row.fbError = 'Stopped in the middle. Check the Page before posting it again by hand.'; await row.save(); }
    return;
  }
  if (row.fbStatus !== 'queued') return;
  row.fbStatus = 'working'; await row.save();
  try { row.fbId = String(await postFacebook(row, url, m) || ''); row.fbStatus = 'done'; row.fbError = ''; }
  catch (e) { row.fbStatus = 'failed'; row.fbError = e.message; }
  await row.save();
}

async function stepInstagram(row, url, m) {
  const fail = async (msg) => { row.igStatus = 'failed'; row.igError = msg; await row.save(); };
  if (row.igStatus === 'queued') {
    row.igStatus = 'working'; row.igStarted = new Date(); await row.save();
    try {
      const c = await meta.call('POST', m.igId + '/media', { token: m.igToken, data: { media_type: 'REELS', video_url: url, caption: row.caption.slice(0, 2200), share_to_feed: 'true' } });
      if (!c.id) throw new Error('Instagram gave no upload id.');
      row.igContainer = c.id; await row.save();
    } catch (e) { await fail(e.message); }
    return;
  }
  if (row.igStatus !== 'working') return;
  const late = Date.now() - row.igStarted.getTime() > IG_WAIT_MS;
  if (row.igContainer === 'publishing') return fail('Stopped while publishing. Check Instagram before posting it again by hand.');
  if (!row.igContainer) { if (late) await fail('Instagram upload never started.'); return; }
  let st;
  try { st = await meta.call('GET', row.igContainer, { token: m.igToken, params: { fields: 'status_code,status' } }); }
  catch (e) { if (late) await fail(e.message); return; } // try again next tick
  if (st.status_code === 'FINISHED') {
    const id = row.igContainer;
    row.igContainer = 'publishing'; await row.save();
    try {
      const p = await meta.call('POST', m.igId + '/media_publish', { token: m.igToken, data: { creation_id: id } });
      row.igId = p.id || ''; row.igStatus = 'done'; row.igError = ''; row.igContainer = id; await row.save();
    } catch (e) { row.igContainer = id; await fail(e.message); }
  } else if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED' || late) {
    await fail('Instagram: ' + (late ? 'took too long' : String(st.status || st.status_code)).slice(0, 200));
  }
}

let busy = false;
async function tick(sw) {
  if (busy) return; // a slow upload must not overlap the next 5-minute tick
  busy = true;
  try {
    const m = await meta.doc();
    for (const row of await YtSocial.find({ doneAt: null }).sort({ createdAt: 1 }).limit(4)) {
      const file = path.join(DIR, path.basename(row.fileName));
      const old = Date.now() - row.createdAt.getTime() > KEEP_MS;
      const url = PUBLIC + '/' + row.fileName;
      if (!fs.existsSync(file) || old) {
        const msg = old ? 'Not posted within 24 hours.' : 'The video file is gone.';
        if (OPEN.includes(row.fbStatus)) { row.fbStatus = 'failed'; row.fbError = msg; }
        if (OPEN.includes(row.igStatus)) { row.igStatus = 'failed'; row.igError = msg; }
        await row.save();
      } else {
        // Turning a switch off stops what has not started; it waits, then expires.
        if (sw.fbOn && meta.canFb(m)) await stepFacebook(row, url, m);
        if (sw.igOn && meta.canIg(m)) await stepInstagram(row, url, m);
      }
      if (!OPEN.includes(row.fbStatus) && !OPEN.includes(row.igStatus)) {
        try { fs.unlinkSync(file); } catch (_) {}
        row.doneAt = new Date(); await row.save();
      }
    }
    sweep();
  } finally { busy = false; }
}

// Files left by a crash between the move and the row.
function sweep() {
  let names = [];
  try { names = fs.readdirSync(DIR); } catch (_) { return; }
  for (const n of names) {
    if (!/^[0-9a-f]{32}\.mp4$/.test(n)) continue;
    const f = path.join(DIR, n);
    try { if (Date.now() - fs.statSync(f).mtimeMs > KEEP_MS + 3600000) fs.unlinkSync(f); } catch (_) {}
  }
}

const recent = (n) => YtSocial.find({}).sort({ createdAt: -1 }).limit(n || 50).lean();

module.exports = { enqueue, tick, recent, DIR };
