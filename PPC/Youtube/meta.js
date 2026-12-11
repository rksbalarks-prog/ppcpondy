// Facebook Page + Instagram connection. Never posts by itself — see social.js.
// Secrets travel in the request body or header, not in the URL, so they do not
// end up in logs.

const axios = require('axios');
const { YtMeta } = require('./socialModels');

const V = 'v21.0';
const GRAPH = 'https://graph.facebook.com/' + V + '/';
const GRAPH_VIDEO = 'https://graph-video.facebook.com/' + V + '/';
const RUPLOAD = 'https://rupload.facebook.com/video-upload/' + V + '/';
const SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'pages_manage_metadata',
  'instagram_basic', 'instagram_content_publish', 'business_management', 'publish_video'];
const WARN_DAYS = 7;

async function doc() {
  let d = await YtMeta.findOne({ key: 'main' });
  if (!d) { try { d = await YtMeta.create({ key: 'main' }); } catch (_) { d = await YtMeta.findOne({ key: 'main' }); } }
  return d;
}

const connected = (d) => !!(d.pageId && d.pageToken);
const can = (d, perm) => d.granted.includes(perm);
const canFb = (d) => connected(d) && can(d, 'pages_manage_posts');
const canIg = (d) => !!(d.igId && d.igToken) && can(d, 'instagram_content_publish');

// Meta's own words only. Never the axios error, which carries the request.
function why(e) {
  const g = e.response && e.response.data && e.response.data.error;
  if (g && g.message) return String(g.message).slice(0, 250) + (g.error_subcode ? ' [' + g.error_subcode + ']' : '');
  if (e.response) return 'Meta answered HTTP ' + e.response.status;
  return 'Could not reach Meta (' + (e.code || 'network error') + ')';
}

async function call(method, path, { params, data, token, headers, base = GRAPH, timeout = 40000 } = {}) {
  try {
    const r = await axios({
      method, url: base + path, params, timeout,
      data: data ? new URLSearchParams(data).toString() : undefined,
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(data ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...headers,
      },
    });
    return r.data;
  } catch (e) { throw new Error(why(e)); }
}

async function saveSettings(b) {
  const d = await doc();
  for (const k of ['appId', 'wantPageId', 'wantIgId']) {
    if (typeof b[k] !== 'string') continue;
    const v = b[k].trim();
    if (v && !/^\d{5,25}$/.test(v)) throw new Error('The App, Page and Instagram ids are numbers only.');
    if (k !== 'appId' && v !== d[k]) { clearChoice(d); } // a new choice needs a new connect
    d[k] = v;
  }
  if (typeof b.appSecret === 'string' && b.appSecret.trim()) d.appSecret = b.appSecret.trim();
  await d.save();
  return d;
}

function clearChoice(d) {
  d.pageId = ''; d.pageName = ''; d.pageToken = ''; d.igId = ''; d.igName = ''; d.igToken = '';
}

function authUrl(d, redirectUri, state) {
  return 'https://www.facebook.com/' + V + '/dialog/oauth?' + new URLSearchParams({
    client_id: d.appId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES.join(','), state,
  });
}

async function finishSignIn(code, redirectUri) {
  const d = await doc();
  const keys = { client_id: d.appId, client_secret: d.appSecret };
  const short = await call('POST', 'oauth/access_token', { data: { ...keys, redirect_uri: redirectUri, code } });
  const long = await call('POST', 'oauth/access_token', { data: { ...keys, grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token } });
  return useToken(long.access_token, long.expires_in);
}

async function useToken(userToken, expiresIn) {
  const d = await doc();
  if (!d.wantPageId) throw new Error('Type the Facebook Page id first.');
  const pages = [];
  let after;
  for (let i = 0; i < 10; i++) {
    const r = await call('GET', 'me/accounts', { token: userToken, params: { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: 100, after } });
    pages.push(...(r.data || []));
    after = r.paging && r.paging.next && r.paging.cursors && r.paging.cursors.after;
    if (!after) break;
  }
  const page = pages.find((p) => p.id === d.wantPageId);
  if (!page) throw new Error('This Facebook login does not manage the Page with id ' + d.wantPageId + '.');
  let igPage = null;
  if (d.wantIgId) {
    igPage = pages.find((p) => p.instagram_business_account && p.instagram_business_account.id === d.wantIgId);
    if (!igPage) throw new Error('This Facebook login cannot reach the Instagram account with id ' + d.wantIgId + '.');
  }
  const perm = await call('GET', 'me/permissions', { token: userToken });
  d.userToken = userToken;
  d.userExpires = new Date(Date.now() + (Number(expiresIn) || 60 * 86400) * 1000);
  d.pageId = page.id; d.pageName = page.name; d.pageToken = page.access_token;
  d.igId = igPage ? igPage.instagram_business_account.id : '';
  d.igName = igPage ? igPage.instagram_business_account.username || '' : '';
  d.igToken = igPage ? igPage.access_token : '';
  d.granted = (perm.data || []).filter((p) => p.status === 'granted').map((p) => p.permission);
  d.connectedAt = new Date(); d.lastError = '';
  await d.save();
  return d;
}

async function disconnect() {
  const d = await doc();
  clearChoice(d);
  d.userToken = ''; d.userExpires = null; d.granted = []; d.connectedAt = null; d.lastError = '';
  await d.save();
  return d;
}

// For the admin page: no token and no secret.
async function status() {
  const d = await doc();
  const daysLeft = d.userExpires ? Math.floor((d.userExpires.getTime() - Date.now()) / 86400000) : null;
  return {
    appId: d.appId, hasSecret: !!d.appSecret, wantPageId: d.wantPageId, wantIgId: d.wantIgId,
    connected: connected(d), pageId: d.pageId, pageName: d.pageName, igId: d.igId, igName: d.igName,
    canFb: canFb(d), canIg: canIg(d), missing: d.connectedAt ? SCOPES.filter((s) => !can(d, s)) : [],
    expires: d.userExpires, daysLeft, warn: daysLeft != null && daysLeft <= WARN_DAYS,
    connectedAt: d.connectedAt, lastError: d.lastError,
  };
}

// ───────────────────────────── Facebook Live ─────────────────────────────────
// Opens a live video on the Page and returns the RTMP url to push to (ffmpeg,
// see live.js). liveEnd stops it. Needs publish_video, which is in SCOPES.
async function liveCreate(title, description) {
  const d = await doc();
  if (!canFb(d)) throw new Error('Facebook is not connected with posting permission.');
  const r = await call('POST', d.pageId + '/live_videos', {
    token: d.pageToken, data: { status: 'LIVE_NOW', title: String(title || '').slice(0, 250), description: String(description || '') },
  });
  if (!r.stream_url) throw new Error('Facebook gave no stream URL for the live video.');
  return { id: r.id, streamUrl: r.stream_url };
}

async function liveEnd(id) {
  const d = await doc();
  if (!id) return;
  return call('POST', String(id), { token: d.pageToken, data: { end_live_video: 'true' } });
}

module.exports = { doc, call, saveSettings, authUrl, finishSignIn, useToken, disconnect, status, connected, canFb, canIg, liveCreate, liveEnd, GRAPH_VIDEO, RUPLOAD };
