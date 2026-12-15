// YouTube panel — one axios instance for every /yt/* call.
//
// Its own instance (like SmartGrowth's sgApi): the global interceptor in
// utils/adminBase.js adds ?base=PY/CH to every request, and the channel is not
// "in" a city. Every call says who is signed in so yt_logs can name them.

import axios from 'axios';
import { getAdminToken } from '../utils/authToken';

// Same admin session token the global axios interceptor sends (utils/authToken.js).
function tokenHeader(cfg) {
  const t = getAdminToken();
  if (t && !cfg.headers.Authorization) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
}

const API_ROOT = process.env.REACT_APP_SG_API_URL || process.env.REACT_APP_API_URL || '';
export const YT_BASE = `${API_ROOT.replace(/\/+$/, '')}/yt`;

const http = axios.create({ baseURL: YT_BASE, timeout: 120000 });
http.interceptors.request.use(tokenHeader);

http.interceptors.request.use((cfg) => {
  try {
    const n = localStorage.getItem('adminName') || '';
    if (n) cfg.headers['x-admin-name'] = n;
  } catch (_) { /* storage blocked — the log just says nobody */ }
  return cfg;
});

/** The backend answers { status: 'success' | 'error', message, ... }. An error becomes a throw. */
function unwrap(res) {
  const d = res.data;
  if (d && d.status === 'error') {
    const e = new Error(d.message || 'Something went wrong.');
    e.data = d;
    throw e;
  }
  return d;
}

function rethrow(err) {
  if (err.data) throw err;
  const d = err.response && err.response.data;
  const e = new Error((d && (d.message || d.error)) || err.message || 'Request failed.');
  e.data = d;
  throw e;
}

export const ytGet = (path, params) => http.get(path, { params }).then(unwrap, rethrow);
export const ytPost = (path, body) => http.post(path, body).then(unwrap, rethrow);

// ── Auto Shorts engine (/auto/*). Longer timeout: a preview build runs ffmpeg. ──
export const AUTO_BASE = `${API_ROOT.replace(/\/+$/, '')}/auto`;
const autoHttp = axios.create({ baseURL: AUTO_BASE, timeout: 300000 });
autoHttp.interceptors.request.use(tokenHeader);
autoHttp.interceptors.request.use((cfg) => {
  try {
    const n = localStorage.getItem('adminName') || '';
    if (n) cfg.headers['x-admin-name'] = n;
  } catch (_) { /* storage blocked */ }
  return cfg;
});
export const autoGet = (path, params) => autoHttp.get(path, { params }).then(unwrap, rethrow);
export const autoPost = (path, body) => autoHttp.post(path, body).then(unwrap, rethrow);

// Upload my own video (multipart). Long timeout: a big file over a slow line.
export const autoUpload = (form, onProgress) =>
  autoHttp.post('/upload', form, {
    timeout: 30 * 60 * 1000,
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress,
  }).then(unwrap, rethrow);

// Every panel instance names the signed-in admin so yt_logs can attribute it.
function nameHeader(cfg) {
  tokenHeader(cfg);
  try {
    const n = localStorage.getItem('adminName') || '';
    if (n) cfg.headers['x-admin-name'] = n;
  } catch (_) { /* storage blocked */ }
  return cfg;
}

// ── Facebook & Instagram (/meta/*) ──
export const META_BASE = `${API_ROOT.replace(/\/+$/, '')}/meta`;
const metaHttp = axios.create({ baseURL: META_BASE, timeout: 120000 });
metaHttp.interceptors.request.use(nameHeader);
export const metaGet = (path, params) => metaHttp.get(path, { params }).then(unwrap, rethrow);
export const metaPost = (path, body) => metaHttp.post(path, body).then(unwrap, rethrow);

// ── Repost to Facebook & Instagram (/social/*) ──
export const SOCIAL_BASE = `${API_ROOT.replace(/\/+$/, '')}/social`;
const socialHttp = axios.create({ baseURL: SOCIAL_BASE, timeout: 120000 });
socialHttp.interceptors.request.use(nameHeader);
export const socialGet = (path, params) => socialHttp.get(path, { params }).then(unwrap, rethrow);
export const socialPost = (path, body) => socialHttp.post(path, body).then(unwrap, rethrow);

// ── Live (/live/*). Longer timeout: start builds a montage clip. ──
export const LIVE_BASE = `${API_ROOT.replace(/\/+$/, '')}/live`;
const liveHttp = axios.create({ baseURL: LIVE_BASE, timeout: 180000 });
liveHttp.interceptors.request.use(nameHeader);
export const liveGet = (path, params) => liveHttp.get(path, { params }).then(unwrap, rethrow);
export const livePost = (path, body) => liveHttp.post(path, body).then(unwrap, rethrow);
