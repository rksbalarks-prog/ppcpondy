// WhatsApp AI Agent — Pondy Property admin -> the shared agent (owner, 15 Dec 2026).
//
// ONE AI agent answers the shared WhatsApp number for Rent Pondy, Pondy Property
// and Pondy Job; it runs inside the Rent Pondy backend (rentpondy-api
// SmartGrowth/engine/aiAgent.js, API /sg/ai/*). This admin's "WhatsApp AI Agent"
// page talks to it through here:
//
//   PP admin --(PP admin token)--> /PPC/wa-ai/<path> --(x-wa-key = WA_SALE_KEY)--> rentpondy /PPC/sg/ai/<path>
//
// With PP's key the agent forces brand 'pp': this page only ever sees and changes
// Pondy Property's AI chats, lessons and settings (never the shared model / cap).
// .env: WA_SALE_KEY (already set for the bot), optional RP_SG_API
// (default http://127.0.0.1:5005/PPC — same server).

const express = require('express');
const { verifyAdminTokenString } = require('../utils/adminAuth');

const router = express.Router();
const RP = () => String(process.env.RP_SG_API || 'http://127.0.0.1:5005/PPC').replace(/\/+$/, '');

function auth(req, res, next) {
  // First Bearer token only: two interceptors can both set it ("Bearer t, Bearer t").
  const m = String(req.headers.authorization || '').match(/Bearer\s+([^\s,]+)/i);
  const payload = verifyAdminTokenString(m ? m[1] : null);
  if (!payload) return res.status(401).json({ code: 'TOKEN_INVALID', message: 'Session expired. Please log in again.' });
  req.admin = payload;
  next();
}

router.use('/wa-ai', auth, async (req, res) => {
  const key = String(process.env.WA_SALE_KEY || '').trim();
  if (!key) return res.status(503).json({ success: false, message: 'WA_SALE_KEY is not set on the Pondy Property server.' });
  const path = req.url.split('?')[0];
  if (!/^\/[a-z0-9/_-]*$/i.test(path) || path.includes('..')) return res.status(400).json({ success: false, message: 'bad path' });
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  const name = String(req.get('x-admin-name') || (req.admin && req.admin.name) || 'PP admin').slice(0, 60);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 90000);
  try {
    const hasBody = !['GET', 'HEAD', 'DELETE'].includes(req.method);
    const r = await fetch(RP() + '/sg/ai' + path + qs, {
      method: req.method,
      headers: { 'x-wa-key': key, 'x-admin-name': 'PP: ' + name, ...(hasBody ? { 'Content-Type': 'application/json' } : {}) },
      body: hasBody ? JSON.stringify(req.body || {}) : undefined,
      signal: ctl.signal,
    });
    const text = await r.text();
    res.status(r.status).type('application/json').send(text || '{}');
  } catch (e) {
    res.status(502).json({ success: false, message: 'The WhatsApp AI agent server did not answer: ' + String(e.message || e).slice(0, 200) });
  } finally { clearTimeout(timer); }
});

module.exports = router;
