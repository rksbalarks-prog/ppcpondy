// Sends a Pondy Properties template from the shared "Pondy Property" WhatsApp account.
// That account's SmartGrowth token lives in the Rent Pondy backend only; this file calls
// it server to server (RP_SG_API + x-wa-key = WA_SALE_KEY, like WhatsAppAi/index.js):
//   GET  /sg/pp-templates          every pp_* template + status
//   POST /sg/pp-templates/submit   one to Meta
//   POST /sg/pp-templates/send     {name, to, params, campaign}
// NOT the token in WaBotSettings: that one belongs to the Pondicherry Matrimony account,
// and alerts would come from the matrimony number (found 18 Dec 2026).
//
// SmartGrowth is the only way out - OneMSG was removed on 18 Dec 2026.

const axios = require('axios');
const { getSettings } = require('../WhatsAppBot/models');
const WhatsAppLog = require('../WhatsAppActivity/WhatsAppLogModel');
const { BY_KEY } = require('./templates');
const { toTemplate } = require('./mapper');

const RP = () => String(process.env.RP_SG_API || 'http://127.0.0.1:5005/PPC').replace(/\/+$/, '');
const relayKey = () => String(process.env.WA_SALE_KEY || '').trim();
async function relay(method, path, data, timeout = 45000) {
  if (!relayKey()) return { ok: false, data: null, error: 'WA_SALE_KEY is not set' };
  try {
    const r = await axios({ method, url: RP() + '/sg/pp-templates' + path, data, timeout, headers: { 'x-wa-key': relayKey() }, validateStatus: () => true });
    const ok = r.status >= 200 && r.status < 300 && !!(r.data && r.data.success);
    return { ok, data: r.data, error: ok ? '' : String((r.data && r.data.message) || `HTTP ${r.status}`) };
  } catch (e) { return { ok: false, data: null, error: `SmartGrowth link: ${e.message}` }; }
}
const submitTemplate = (t, components) => relay('POST', '/submit', { name: t.name, language: t.language, components }, 95000);

const LIST_TTL_MS = 10 * 60 * 1000;
let cache = { at: 0, byName: {}, error: '' };

/** name -> {id, status, category, language} for every template on the account (cached 10 min). */
async function accountTemplates(s, force = false) {
  if (!force && Date.now() - cache.at < LIST_TTL_MS) return cache;
  const r = await relay('GET', force ? '?refresh=1' : '');
  if (!r.ok) {
    cache = { ...cache, at: Date.now() - LIST_TTL_MS + 60000, error: r.error }; // retry in a minute
    return cache;
  }
  const list = r.data.templates || [];
  const byName = {};
  for (const t of list) {
    if (!t || !t.name) continue;
    byName[t.name] = { id: String(t.id || t._id || ''), status: String(t.status || '').toUpperCase(), category: t.category || '', language: t.language || '' };
  }
  cache = { at: Date.now(), byName, error: '' };
  return cache;
}

const isOn = (s, key) => {
  const t = BY_KEY[key];
  const v = s.templateOn && Object.prototype.hasOwnProperty.call(s.templateOn, key) ? s.templateOn[key] : undefined;
  return v === undefined ? !!(t && t.defaultOn) : !!v;
};

const DAY = 24 * 3600000;
const IST = 5.5 * 3600000;
/** Templates sent since midnight in India (the log row's provider field starts {"via":"template"...). */
async function sentToday() {
  const since = new Date(Math.floor((Date.now() + IST) / DAY) * DAY - IST);
  return WhatsAppLog.countDocuments({ createdAt: { $gte: since }, provider: /"via":"template"/, status: 'sent' });
}

/**
 * Send one template now. -> { ok, error, data }
 * `force` skips the switches (the admin's Test send); the approval check always applies.
 */
/**
 * Numbers that log in from outside India (app country picker, 11 Dec 2026)
 * are stored as their last ten digits; this sender puts 91 in front, which
 * would message a stranger in India. Never fatal: on error, not foreign.
 */
async function isForeign(to, p10) {
  try {
    const raw = String(to || '').trim().replace(/[^\d+]/g, '');
    if (raw.startsWith('+') && !raw.startsWith('+91')) return true;
    const mongoose = require('mongoose');
    if (!mongoose.modelNames().includes('UserLogin')) return false;
    const row = await mongoose.model('UserLogin').findOne(
      { phone: p10, countryCode: { $nin: ['+91', 'IN', '91', '', null] } }, { _id: 1 }).lean();
    return !!row;
  } catch (e) {
    return false;
  }
}

async function sendTemplate(key, to, params, { force = false, campaign = '' } = {}) {
  const s = await getSettings();
  const t = BY_KEY[key];
  if (!t) return { ok: false, error: 'unknown template' };
  if (!force && (!s.templatesEnabled || !isOn(s, key))) return { ok: false, error: 'switched off' };
  const p10 = String(to || '').replace(/\D/g, '').slice(-10);
  if (p10.length !== 10) return { ok: false, error: 'bad phone number' };
  if (await isForeign(to, p10)) return { ok: false, error: 'number is registered outside India' };
  if (!Array.isArray(params) || params.length !== t.example.length) return { ok: false, error: `needs ${t.example.length} value(s)` };
  if (!force) {
    const limit = Number(s.templateDailyLimit) || 0;
    if (limit > 0 && (await sentToday()) >= limit) return { ok: false, error: `daily limit of ${limit} templates reached` };
  }
  const acc = await accountTemplates(s);
  const found = acc.byName[t.name];
  if (!found || !found.id) return { ok: false, error: acc.error ? `template list: ${acc.error}` : `${t.name} is not on the SmartGrowth account` };
  if (found.status !== 'APPROVED') return { ok: false, error: `${t.name} is ${found.status || 'not approved'}` };

  const r = await relay('POST', '/send', {
    name: t.name, to: `91${p10}`, campaign: campaign || `Pondy Properties - ${t.label}`,
    params: params.map((v) => String(v).replace(/\s+/g, ' ').trim().slice(0, 200)),
  }, 70000);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, error: '', data: r.data };
}

/**
 * For POST /send-message: send this free-text alert as its template.
 * -> { ok:true, key, data, text } or { ok:false, error }.
 */
async function tryTemplate(to, message) {
  let s;
  try { s = await getSettings(); } catch (e) { return { ok: false, error: e.message }; }
  if (!s.templatesEnabled) return { ok: false, error: 'templates are switched off' };
  // First successful login of this number -> the Welcome template instead.
  let firstLogin = false;
  if (/login successful/i.test(message)) {
    try {
      const p10 = String(to || '').replace(/\D/g, '').slice(-10);
      firstLogin = (await WhatsAppLog.countDocuments({ to: p10, category: 'login' })) === 0;
    } catch (_) { firstLogin = false; }
  }
  const m = toTemplate(message, to, { firstLogin });
  if (!m) return { ok: false, error: 'no template fits this message' };
  if (!isOn(s, m.key)) return { ok: false, error: `${m.key} is switched off` };
  let res;
  try { res = await sendTemplate(m.key, to, m.params); } catch (e) { res = { ok: false, error: e.message }; }
  if (!res.ok) {
    console.log('[WhatsAppTemplates]', m.key, 'not sent -', res.error);
    return { ok: false, error: res.error };
  }
  const t = BY_KEY[m.key];
  const text = t.body.replace(/\{\{(\d+)\}\}/g, (x, n) => m.params[n - 1]);
  return { key: m.key, ok: true, data: { via: 'template', template: t.name, provider: 'smartgrowth', response: res.data }, text };
}

module.exports = { sendTemplate, tryTemplate, accountTemplates, isOn, submitTemplate, relayReady: () => !!relayKey() };
