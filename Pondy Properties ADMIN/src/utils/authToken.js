/**
 * Admin auth token handling for the admin app.
 *
 * The backend issues a signed token at login (POST /verify-otp-login). We:
 *   1. store it in localStorage,
 *   2. attach it as `Authorization: Bearer <token>` on every backend call,
 *   3. clear it + bounce to the login page when the backend reports the token
 *      is invalid/expired (401 with { code: 'TOKEN_INVALID' }).
 *
 * This is what makes the admin session real: without a valid token the
 * dashboard routes (guarded in App.js) are not reachable, and the protected
 * admin-account endpoints reject the request server-side.
 */

import axios from 'axios';

const TOKEN_KEY = 'adminToken';
// BrowserRouter basename is '/process', so the login page lives here.
const LOGIN_PATH = '/process/admin';

export const setAdminToken = (t) => {
  try {
    localStorage.setItem(TOKEN_KEY, t);
  } catch (_) {
    /* ignore storage errors */
  }
};

export const getAdminToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch (_) {
    return null;
  }
};

export const clearAdminToken = () => {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch (_) {
    /* ignore storage errors */
  }
};

/** Decode the token payload. No signature check — that is the server's job. */
const decodePayload = (token) => {
  try {
    const body = token.split('.')[0];
    const json = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json);
  } catch (_) {
    return null;
  }
};

/** True if a token exists and has not expired (client-side check for UX). */
export const isAdminAuthed = () => {
  const token = getAdminToken();
  if (!token) return false;
  const payload = decodePayload(token);
  if (!payload) return false;
  // No `exp` → never expires (valid until manual logout). Otherwise check it.
  if (typeof payload.exp === 'number') return Date.now() < payload.exp;
  return true;
};

/** Clear the persisted identity and send the user back to the login page. */
const forceLogout = () => {
  clearAdminToken();
  try {
    localStorage.removeItem('adminName');
    localStorage.removeItem('adminRole');
    localStorage.removeItem('rolePermissions');
  } catch (_) {
    /* ignore */
  }
  // Interceptors run outside the Router, so we use window.location. Guard
  // against redirect loops when we are already on the login page.
  if (!window.location.pathname.endsWith('/admin')) {
    window.location.assign(LOGIN_PATH);
  }
};

let registered = false;

/**
 * Register the request + response interceptors. Idempotent. Call once at app
 * startup (index.js), alongside registerAdminBaseInterceptor.
 */
export const registerAdminAuthInterceptors = () => {
  if (registered) return;
  registered = true;

  const API = process.env.REACT_APP_API_URL || '';

  // Attach the bearer token to every call to our own backend.
  axios.interceptors.request.use((config) => {
    try {
      const url = config.url || '';
      const token = getAdminToken();
      if (token && (!API || url.startsWith(API))) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (_) {
      /* never let the interceptor break a request */
    }
    return config;
  });

  // If the backend says the token is invalid/expired, log out cleanly. We only
  // react to our distinctive code so other 401s (e.g. wrong OTP at login) do
  // NOT trigger a logout/redirect.
  axios.interceptors.response.use(
    (res) => res,
    (error) => {
      const status = error?.response?.status;
      const code = error?.response?.data?.code;
      if (status === 401 && code === 'TOKEN_INVALID') {
        forceLogout();
      }
      return Promise.reject(error);
    }
  );

  wrapFetchOnce(API);
};

/**
 * Some admin pages call the backend with window.fetch instead of axios, so the
 * axios interceptor above never sees them. Wrap fetch once so those calls carry
 * the same token:
 *   - only for URLs that start with REACT_APP_API_URL (our backend),
 *   - only when the caller did not set its own Authorization header,
 *   - never for /rcm/* (the PPC call-management pages use their own staff token),
 *   - headers only: body, method and Content-Type are left alone, so FormData
 *     uploads keep their browser-generated multipart boundary.
 * A 401 { code: 'TOKEN_INVALID' } on a call we added the token to logs out the
 * same way the axios handler does. The response itself is passed back to the
 * caller unchanged, so each page still shows its own error.
 */
let fetchWrapped = false;
const wrapFetchOnce = (apiRaw) => {
  if (fetchWrapped || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const API = String(apiRaw || '').trim().replace(/\/+$/, '');
  if (!API) return; // without a known backend URL we cannot tell our calls apart
  fetchWrapped = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = function adminFetch(input, init) {
    let attached = false;
    try {
      const token = getAdminToken();
      const url =
        typeof input === 'string'
          ? input
          : input && typeof input.url === 'string'
            ? input.url
            : String(input || '');
      const rest = url.startsWith(API) ? url.slice(API.length) : null;
      const isOurs = rest !== null && (rest === '' || /^[/?#]/.test(rest));
      const isRcm = isOurs && /^\/rcm(?:[/?#]|$)/i.test(rest);
      if (token && isOurs && !isRcm) {
        const isRequest = typeof Request !== 'undefined' && input instanceof Request;
        const source = (init && init.headers) || (isRequest ? input.headers : undefined);
        const headers = new Headers(source || {});
        if (!headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${token}`);
          init = { ...(init || {}), headers };
          attached = true;
        }
      }
    } catch (_) {
      /* never let the wrapper break a request */
    }

    const result = originalFetch(input, init);
    if (!attached) return result;
    return result.then((res) => {
      try {
        if (res && res.status === 401) {
          res
            .clone()
            .json()
            .then((data) => {
              if (data && data.code === 'TOKEN_INVALID') forceLogout();
            })
            .catch(() => {});
        }
      } catch (_) {
        /* ignore */
      }
      return res;
    });
  };
};
