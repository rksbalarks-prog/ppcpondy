// Video builder for the auto engine — ffmpeg only, no GD. Ported from the
// proven dry-run (previewOne). Builds a vertical Short (1080x1920) or a 16:9
// evening round-up (1920x1080) from active listings, plus a watermarked thumb.
//
// PRIVACY: only ever draws listing type / BHK / rent / area-city and the OFFICE
// number. Never owner name, personal phone, door number, address or coordinates.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const FONT  = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
const FONTB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';

function sh(cmd, args) {
  return new Promise((res, rej) => {
    execFile(cmd, args, { maxBuffer: 1 << 26 }, (e, so, se) =>
      e ? rej(new Error((se || so || e.message).split('\n').slice(-4).join(' '))) : res(so));
  });
}
const ff = (args) => sh('nice', ['-n', '10', 'ffmpeg', '-y', '-threads', '2', ...args]);

const str = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const ok  = (v) => { const s = str(v).toLowerCase(); return s && s !== 'undefined' && s !== 'null'; };
const cut = (s, n) => { s = str(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

function mkWork() { return fs.mkdtempSync(path.join(os.tmpdir(), 'ytauto-')); }

function dt(file, { size, color = 'white', x, y, bold = false, shadow = true }) {
  return `drawtext=fontfile=${bold ? FONTB : FONT}:textfile=${file}:fontsize=${size}:fontcolor=${color}`
    + `:x=${x}:y=${y}` + (shadow ? ':shadowcolor=black@0.65:shadowx=2:shadowy=2' : '');
}
function watermark(site) {
  const w = (x, y) => `drawtext=fontfile=${FONT}:text=${site}:fontsize=30:fontcolor=white@0.42:x=${x}:y=${y}`;
  return [w(40, 140), w(360, 470), w(120, 800)].join(',');
}

// treat placeholder junk ("Not Specified", "0", "NA"…) as empty
const JUNK = new Set(['not specified', 'notspecified', '0', 'na', 'n/a', 'none', 'nil', '-', 'null', 'undefined', 'not mentioned', 'anyone', 'for anyone']);
const good = (v) => ok(v) && !JUNK.has(String(v).trim().toLowerCase());

// Indian price formatting for property (sale) amounts: 5670000 -> "Rs 56.7 L".
function inr(n) {
  n = Number(n) || 0;
  if (n >= 10000000) return 'Rs ' + (n / 10000000).toFixed(2).replace(/\.?0+$/, '') + ' Cr';
  if (n >= 100000)   return 'Rs ' + (n / 100000).toFixed(2).replace(/\.?0+$/, '') + ' L';
  return 'Rs ' + Math.round(n).toLocaleString('en-IN');
}

// privacy-safe display fields for one property listing
function lines(p) {
  const kind = good(p.propertyType) ? p.propertyType : (good(p.propertyMode) ? p.propertyMode : 'Property');
  const bhk = good(p.bedrooms) ? (/^\d+$/.test(String(p.bedrooms).trim()) ? String(p.bedrooms).trim() + ' BHK' : String(p.bedrooms).trim()) : '';
  const title = cut([bhk, kind].filter(Boolean).join(' '), 34) || 'Property';
  const area = Number(p.totalArea) > 0 ? (p.totalArea + ' ' + (good(p.areaUnit) ? p.areaUnit : 'sqft')) : '';
  const amt = Number(p.price) > 0 ? Number(p.price) : (Number(p.minPrice) > 0 ? Number(p.minPrice) : 0);
  return {
    id:    '#' + (p.ppcId != null ? p.ppcId : ''),
    title,
    tag:   'For Sale',
    rent:  amt > 0 ? inr(amt) : 'Call for Price',
    loc:   cut([p.area, p.city, p.district].filter(good).slice(0, 2).join(', '), 34) || 'Puducherry',
    extra: cut([good(p.furnished) ? p.furnished : '', area].filter(Boolean).slice(0, 2).join('  ·  '), 34),
  };
}

// writes each text into its own file so ffmpeg needs no escaping
function tf(work, text) {
  const p = path.join(work, 't' + crypto.randomBytes(4).toString('hex') + '.txt');
  fs.writeFileSync(p, str(text)); return p;
}

// ── one vertical card (1080x1920). T = duration (s); voiceMp3 = optional
// per-card narration (muxed loud; the card holds for T ≈ the voice length) ──
async function cardV(work, photo, p, n, total, out, o, T, voiceMp3) {
  // Clean "property listing card" look: a white card on a blurred backdrop, a
  // brand header band ("PROPERTY FOR RENT"), the photo, labelled Type/Rent/Area
  // rows, and a brand footer with the site + office number.
  const L = lines(p);
  const f = {
    hdr: tf(work, 'PROPERTY FOR SALE'), cnt: tf(work, n + ' / ' + total), id: tf(work, 'ID: ' + (p.ppcId != null ? p.ppcId : '')),
    typeL: tf(work, 'Type'), typeV: tf(work, L.title),
    rentL: tf(work, 'Price'), rentV: tf(work, L.rent),
    areaL: tf(work, 'Area'), areaV: tf(work, L.loc),
    extra: L.extra ? tf(work, L.extra) : null,
    foot: tf(work, o.office ? (o.site + '   |   Call: ' + o.office) : o.site),
  };
  const draws = [
    dt(f.cnt, { size: 34, color: 'white', x: 'w-text_w-70', y: 232, bold: true }),
    dt(f.hdr, { size: 40, color: 'white', x: 190, y: 332, bold: true }),
    dt(f.id, { size: 36, color: '#FFE08A', x: 'w-text_w-80', y: 334, bold: true }),
    dt(f.typeL, { size: 38, color: '#6B7280', x: 128, y: 1152, shadow: false }),
    dt(f.typeV, { size: 48, color: '#111827', x: 300, y: 1144, bold: true, shadow: false }),
    dt(f.rentL, { size: 38, color: '#6B7280', x: 128, y: 1248, shadow: false }),
    dt(f.rentV, { size: 50, color: '#C62828', x: 300, y: 1240, bold: true, shadow: false }),
    dt(f.areaL, { size: 38, color: '#6B7280', x: 128, y: 1344, shadow: false }),
    dt(f.areaV, { size: 44, color: '#111827', x: 300, y: 1340, shadow: false }),
    dt(f.foot, { size: 32, color: 'white', x: '(w-text_w)/2', y: 1596, bold: true }),
  ];
  if (f.extra) draws.push(dt(f.extra, { size: 32, color: '#6B7280', x: 128, y: 1428, shadow: false }));
  const vgraph = [
    '[0:v]split=2[a][b]',
    '[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,gblur=sigma=16,scale=1080:1920,eq=brightness=-0.32:saturation=0.7[bg]',
    `[b]scale=872:596:force_original_aspect_ratio=decrease,${watermark(o.site)},pad=872:596:(872-iw)/2:(596-ih)/2:white[ph]`,
    '[1:v]scale=78:78[lg]',
    `[bg]drawbox=x=64:y=300:w=952:h=1380:color=white@0.97:t=fill,drawbox=x=64:y=300:w=952:h=116:color=${o.color}:t=fill,drawbox=x=64:y=1564:w=952:h=116:color=${o.color}:t=fill,drawbox=x=64:y=300:w=952:h=1380:color=0xD4D4D4:t=4[card]`,
    '[card][ph]overlay=x=104:y=452[v1]',
    '[v1][lg]overlay=x=90:y=319[v2]',
    `[v2]${draws.join(',')},fade=t=in:st=0:d=0.4,fade=t=out:st=${(T - 0.4).toFixed(2)}:d=0.4,format=yuv420p,setsar=1[v]`,
  ];
  const args = ['-loop', '1', '-i', photo, '-i', o.logo];
  let filter; let mapA;
  if (voiceMp3) { args.push('-i', voiceMp3); filter = vgraph.join(';') + ';[2:a]volume=1.7,apad[aud]'; mapA = '[aud]'; }
  else { args.push('-f', 'lavfi', '-t', T.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo'); filter = vgraph.join(';'); mapA = '2:a'; }
  await ff([...args, '-filter_complex', filter, '-map', '[v]', '-map', mapA, '-t', T.toFixed(2), '-r', '25',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '2', out]);
}

// ── vertical closing card ──
async function ctaV(work, out, o, T, voiceMp3) {
  const f = { big: tf(work, o.ctaText || 'Find your next home'), site: tf(work, o.site), office: tf(work, 'Call ' + o.office) };
  const draws = [
    dt(f.big, { size: 60, x: '(w-text_w)/2', y: 760, bold: true }),
    dt(f.site, { size: 52, x: '(w-text_w)/2', y: 860, bold: true }),
    dt(f.office, { size: 44, x: '(w-text_w)/2', y: 950 }),
  ].join(',');
  const vgraph = ['[1:v]scale=320:320[lg]', '[0:v][lg]overlay=x=(W-w)/2:y=380[v1]',
    `[v1]${draws},fade=t=in:st=0:d=0.4,format=yuv420p,setsar=1[v]`];
  const args = ['-f', 'lavfi', '-t', T.toFixed(2), '-i', `color=c=${o.color}:s=1080x1920:r=25`, '-loop', '1', '-i', o.logo];
  let filter; let mapA;
  if (voiceMp3) { args.push('-i', voiceMp3); filter = vgraph.join(';') + ';[2:a]volume=1.7,apad[aud]'; mapA = '[aud]'; }
  else { args.push('-f', 'lavfi', '-t', T.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo'); filter = vgraph.join(';'); mapA = '2:a'; }
  await ff([...args, '-filter_complex', filter, '-map', '[v]', '-map', mapA, '-t', T.toFixed(2), '-r', '25',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '2', out]);
}

async function thumbV(photo, out, o) {
  const graph = `scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(720-iw)/2:(1280-ih)/2:black,${watermark(o.site)}`;
  await ff(['-i', photo, '-frames:v', '1', '-vf', graph, '-q:v', '3', out]);
}

async function concat(clips, out) {
  const list = path.join(path.dirname(out), 'list_' + crypto.randomBytes(3).toString('hex') + '.txt');
  fs.writeFileSync(list, clips.map((c) => "file '" + c + "'").join('\n'));
  await sh('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', out]);
}

async function durationOf(f) {
  const o = await sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]);
  return parseFloat(o) || 0;
}

// Mux a voice-over and/or background music onto a (silent) video. Voice is loud
// and padded to the clip; music is low and fades out near the end (looped to
// cover the whole clip). Video stream is copied (no re-encode).
async function mixAudio(video, { voiceMp3, musicMp3 }, out) {
  if (!voiceMp3 && !musicMp3) return video;
  const D = await durationOf(video);
  const args = ['-i', video];
  const parts = [];
  const labels = [];
  let idx = 1;
  if (voiceMp3) { args.push('-i', voiceMp3); parts.push(`[${idx}:a]volume=1.8,apad[vo]`); labels.push('[vo]'); idx++; }
  if (musicMp3) { args.push('-stream_loop', '-1', '-i', musicMp3); parts.push(`[${idx}:a]volume=0.20,afade=t=out:st=${Math.max(0, D - 2).toFixed(2)}:d=2[mu]`); labels.push('[mu]'); idx++; }
  let filter; let mapA;
  if (labels.length === 2) { filter = parts.join(';') + `;${labels.join('')}amix=inputs=2:duration=longest:normalize=0[a]`; mapA = '[a]'; }
  else { filter = parts.join(';'); mapA = labels[0]; }
  await ff([...args, '-filter_complex', filter, '-map', '0:v', '-map', mapA, '-t', D.toFixed(2), '-c:v', 'copy', '-c:a', 'aac', '-ar', '44100', '-ac', '2', out]);
  return out;
}

// Lay background music UNDER a video that already has its own (voice or silent)
// audio track — music looped, low, fading out near the end.
async function addMusicUnder(video, music, out) {
  const D = await durationOf(video);
  const filter = `[1:a]volume=0.18,afade=t=out:st=${Math.max(0, D - 2).toFixed(2)}:d=2[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]`;
  await ff(['-i', video, '-stream_loop', '-1', '-i', music, '-filter_complex', filter, '-map', '0:v', '-map', '[a]', '-t', D.toFixed(2), '-c:v', 'copy', '-c:a', 'aac', '-ar', '44100', '-ac', '2', out]);
  return out;
}

/**
 * Build a vertical Short. items = [{ p: listingDoc, ph: absolutePhotoPath }].
 * opts: { office, color, logo, site, outDir, voices[], ctaVoice, musicMp3 }.
 * When `voices` (one mp3 per item) is given, each card holds for its line's
 * length and speaks it; music (if any) plays low underneath the whole clip.
 * Returns { mp4, thumb, ppcIds }.
 */
async function buildShort(items, opts = {}) {
  const o = {
    office: opts.office || '+91 81227 14364', color: opts.color || '0x16A34A',
    logo: opts.logo || '/opt/pondy/ppcpondy-api/brand/pplogo.png',
    site: opts.site || 'pondyproperty.com', ctaText: opts.ctaText,
  };
  if (!items || items.length < 2) throw new Error('need at least 2 listings');
  const voices = Array.isArray(opts.voices) ? opts.voices : null;
  const ctaVoice = opts.ctaVoice || null;
  const music = opts.musicMp3 || null;
  const MINT = 3.8, MAXT = 9.0, PAD = 0.9;

  const work = mkWork();
  const clips = [];
  for (let i = 0; i < items.length; i++) {
    const out = path.join(work, 'c' + i + '.mp4');
    const vmp3 = voices ? voices[i] : null;
    let T = 5.0;
    if (vmp3) { const vd = await durationOf(vmp3); T = Math.min(MAXT, Math.max(MINT, vd + PAD)); }
    await cardV(work, items[i].ph, items[i].p, i + 1, items.length, out, o, T, vmp3);
    clips.push(out);
  }
  const cta = path.join(work, 'cta.mp4');
  let Tcta = 4.0;
  if (ctaVoice) { const vd = await durationOf(ctaVoice); Tcta = Math.min(MAXT, Math.max(3.0, vd + PAD)); }
  await ctaV(work, cta, o, Tcta, ctaVoice);
  clips.push(cta);

  const outDir = opts.outDir || work;
  fs.mkdirSync(outDir, { recursive: true });
  const id = crypto.randomBytes(5).toString('hex');
  const base = path.join(outDir, 'short_' + id + (music ? '_nomusic' : '') + '.mp4');
  await concat(clips, base);
  let mp4 = base;
  if (music) {
    mp4 = path.join(outDir, 'short_' + id + '.mp4');
    await addMusicUnder(base, music, mp4);
    try { fs.unlinkSync(base); } catch (_) {}
  }
  const thumb = path.join(outDir, 'short_' + id + '.jpg');
  await thumbV(items[0].ph, thumb, o);
  // clean the intermediate clips — but never the folder that holds the final
  // mp4/thumb (when the caller passed no outDir, they live inside `work`).
  if (path.resolve(outDir) !== path.resolve(work)) { try { fs.rmSync(work, { recursive: true, force: true }); } catch (_) {} }
  return { mp4, thumb, ppcIds: items.map((x) => x.p.ppcId) };
}

// ── 16:9 horizontal card (1920x1080) for the evening round-up: blurred photo
// backdrop, a white card, the photo on the left, labelled Type/Price/Area on the
// right, brand header + footer bands. Same privacy rules as the vertical card. ──
async function cardH(work, photo, p, n, total, out, o, T, voiceMp3) {
  const L = lines(p);
  const f = {
    hdr: tf(work, 'PROPERTY FOR SALE'), cnt: tf(work, n + ' / ' + total),
    typeL: tf(work, 'Type'), typeV: tf(work, L.title),
    rentL: tf(work, 'Price'), rentV: tf(work, L.rent),
    areaL: tf(work, 'Area'), areaV: tf(work, L.loc),
    extra: L.extra ? tf(work, L.extra) : null,
    foot: tf(work, o.site + '   |   Call: ' + o.office),
  };
  const draws = [
    dt(f.hdr, { size: 46, color: 'white', x: 220, y: 156, bold: true }),
    dt(f.cnt, { size: 38, color: 'white', x: 'w-text_w-120', y: 160, bold: true }),
    dt(f.typeL, { size: 40, color: '#6B7280', x: 1030, y: 330, shadow: false }),
    dt(f.typeV, { size: 56, color: '#111827', x: 1200, y: 320, bold: true, shadow: false }),
    dt(f.rentL, { size: 40, color: '#6B7280', x: 1030, y: 462, shadow: false }),
    dt(f.rentV, { size: 60, color: '#C62828', x: 1200, y: 452, bold: true, shadow: false }),
    dt(f.areaL, { size: 40, color: '#6B7280', x: 1030, y: 594, shadow: false }),
    dt(f.areaV, { size: 50, color: '#111827', x: 1200, y: 588, shadow: false }),
    dt(f.foot, { size: 36, color: 'white', x: '(w-text_w)/2', y: 868, bold: true }),
  ];
  if (f.extra) draws.push(dt(f.extra, { size: 36, color: '#6B7280', x: 1030, y: 694, shadow: false }));
  const vgraph = [
    '[0:v]split=2[a][b]',
    '[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,gblur=sigma=20,eq=brightness=-0.34:saturation=0.7[bg]',
    `[b]scale=820:560:force_original_aspect_ratio=decrease,${watermark(o.site)},pad=820:560:(820-iw)/2:(560-ih)/2:white[ph]`,
    '[1:v]scale=84:84[lg]',
    `[bg]drawbox=x=80:y=128:w=1760:h=824:color=white@0.97:t=fill,drawbox=x=80:y=128:w=1760:h=112:color=${o.color}:t=fill,drawbox=x=80:y=840:w=1760:h=112:color=${o.color}:t=fill,drawbox=x=80:y=128:w=1760:h=824:color=0xD4D4D4:t=4[card]`,
    '[card][ph]overlay=x=130:y=282[v1]',
    '[v1][lg]overlay=x=108:y=144[v2]',
    `[v2]${draws.join(',')},fade=t=in:st=0:d=0.4,fade=t=out:st=${(T - 0.4).toFixed(2)}:d=0.4,format=yuv420p,setsar=1[v]`,
  ];
  const args = ['-loop', '1', '-i', photo, '-i', o.logo];
  let filter; let mapA;
  if (voiceMp3) { args.push('-i', voiceMp3); filter = vgraph.join(';') + ';[2:a]volume=1.7,apad[aud]'; mapA = '[aud]'; }
  else { args.push('-f', 'lavfi', '-t', T.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo'); filter = vgraph.join(';'); mapA = '2:a'; }
  await ff([...args, '-filter_complex', filter, '-map', '[v]', '-map', mapA, '-t', T.toFixed(2), '-r', '25',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '2', out]);
}

// ── 16:9 closing card ──
async function ctaH(work, out, o, T, voiceMp3) {
  const f = { big: tf(work, o.ctaText || 'Find your next property'), site: tf(work, o.site), office: tf(work, 'Call ' + o.office) };
  const draws = [
    dt(f.big, { size: 78, x: '(w-text_w)/2', y: 430, bold: true }),
    dt(f.site, { size: 62, x: '(w-text_w)/2', y: 560, bold: true }),
    dt(f.office, { size: 50, x: '(w-text_w)/2', y: 662 }),
  ].join(',');
  const vgraph = ['[1:v]scale=360:360[lg]', '[0:v][lg]overlay=x=(W-w)/2:y=110[v1]',
    `[v1]${draws},fade=t=in:st=0:d=0.4,format=yuv420p,setsar=1[v]`];
  const args = ['-f', 'lavfi', '-t', T.toFixed(2), '-i', `color=c=${o.color}:s=1920x1080:r=25`, '-loop', '1', '-i', o.logo];
  let filter; let mapA;
  if (voiceMp3) { args.push('-i', voiceMp3); filter = vgraph.join(';') + ';[2:a]volume=1.7,apad[aud]'; mapA = '[aud]'; }
  else { args.push('-f', 'lavfi', '-t', T.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo'); filter = vgraph.join(';'); mapA = '2:a'; }
  await ff([...args, '-filter_complex', filter, '-map', '[v]', '-map', mapA, '-t', T.toFixed(2), '-r', '25',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '2', out]);
}

async function thumbH(photo, out, o) {
  const graph = `scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(1280-iw)/2:(720-ih)/2:black,${watermark(o.site)}`;
  await ff(['-i', photo, '-frames:v', '1', '-vf', graph, '-q:v', '3', out]);
}

/**
 * Build a 16:9 evening round-up (1920x1080). Same item/opts shape as buildShort.
 * Returns { mp4, thumb, ppcIds }.
 */
async function buildEvening(items, opts = {}) {
  const o = {
    office: opts.office || '+91 81227 14364', color: opts.color || '0x16A34A',
    logo: opts.logo || '/opt/pondy/ppcpondy-api/brand/pplogo.png',
    site: opts.site || 'pondyproperty.com', ctaText: opts.ctaText,
  };
  if (!items || items.length < 2) throw new Error('need at least 2 listings');
  const voices = Array.isArray(opts.voices) ? opts.voices : null;
  const ctaVoice = opts.ctaVoice || null;
  const music = opts.musicMp3 || null;
  const MINT = 3.5, MAXT = 8.0, PAD = 0.9;

  const work = mkWork();
  const clips = [];
  for (let i = 0; i < items.length; i++) {
    const out = path.join(work, 'e' + i + '.mp4');
    const vmp3 = voices ? voices[i] : null;
    let T = 4.5;
    if (vmp3) { const vd = await durationOf(vmp3); T = Math.min(MAXT, Math.max(MINT, vd + PAD)); }
    await cardH(work, items[i].ph, items[i].p, i + 1, items.length, out, o, T, vmp3);
    clips.push(out);
  }
  const cta = path.join(work, 'ctae.mp4');
  let Tcta = 4.0;
  if (ctaVoice) { const vd = await durationOf(ctaVoice); Tcta = Math.min(MAXT, Math.max(3.0, vd + PAD)); }
  await ctaH(work, cta, o, Tcta, ctaVoice);
  clips.push(cta);

  const outDir = opts.outDir || work;
  fs.mkdirSync(outDir, { recursive: true });
  const id = crypto.randomBytes(5).toString('hex');
  const base = path.join(outDir, 'evening_' + id + (music ? '_nomusic' : '') + '.mp4');
  await concat(clips, base);
  let mp4 = base;
  if (music) {
    mp4 = path.join(outDir, 'evening_' + id + '.mp4');
    await addMusicUnder(base, music, mp4);
    try { fs.unlinkSync(base); } catch (_) {}
  }
  const thumb = path.join(outDir, 'evening_' + id + '.jpg');
  await thumbH(items[0].ph, thumb, o);
  if (path.resolve(outDir) !== path.resolve(work)) { try { fs.rmSync(work, { recursive: true, force: true }); } catch (_) {} }
  return { mp4, thumb, ppcIds: items.map((x) => x.p.ppcId) };
}

module.exports = { buildShort, buildEvening, lines, FONT, FONTB };
