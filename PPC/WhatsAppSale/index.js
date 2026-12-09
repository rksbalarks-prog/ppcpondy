// WhatsApp Sale (Pondy Property) — Seller / Buyer on the SHARED WhatsApp number.
//
// One SmartGrowth WhatsApp number serves Rent Pondy, Pondy Property and Pondy
// Job (owner, 1 Dec 2026). ONE bot reads that inbox — it lives in the Rent Pondy
// backend (SmartGrowth/engine/registerBot.js) and is the only thing that sends
// WhatsApp. For a Pondy Property customer it calls THIS module (server to server,
// x-wa-key = WA_SALE_KEY) to do the Pondy Property work against PP's own data:
//
//   POST /wa-sale/seller        Seller form -> property in PreApproved (status 'complete')
//   POST /wa-sale/buyer         Buyer form  -> buyer assistance request (ba_id)
//   POST /wa-sale/fix           "missing details" form -> updates only the filled fields
//   POST /wa-sale/missing       what the person's latest record still lacks
//   POST /wa-sale/plans         PP plans + one /wa-pay link per plan
//   POST /wa-sale/photo-link    the /wa-photos link for their latest property
//   POST /wa-sale/matched       live properties that fit their buyer request
//   POST /wa-sale/events        things to tell people (payment result, photos
//   POST /wa-sale/events/ack      finished, app Seller/Buyer choice)
//
// Public pages (served at https://pondyproperty.com/PPC/PPC/...):
//   GET  /wa-pay/<ref>          PP PayU checkout, PP's own merchant + success URLs
//   GET  /wa-photos/<ref>       photo upload page; POST one photo; POST .../done
//   GET  /user/role, POST /user/select-role   the app's "Seller or Buyer?" choice
//
// Same behaviour as the Rent Pondy module (SmartGrowth/routes/waPay.js,
// waPhotos.js, userRole.js) adapted to PP's fields: ppcId, price, salesType,
// pinCode (Number) on AddModel; ba_id, baName, pincode (String) on BuyerAssistance.

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const F = require('./fields');
const { WaSaleRegister, WaSalePay, WaSaleEvent } = require('./models');

const router = express.Router();

const SITE = 'https://pondyproperty.com';
const PUBLIC = SITE + '/PPC/PPC';
const MAX_PHOTOS = 15;
const PAY_LINK_DAYS = 3;
const PHOTO_LINK_DAYS = 30;
const UPLOAD_DIR = path.resolve(__dirname, '../uploads');

const AddModel = () => require('../AddModel');
const BuyerAssistance = () => require('../BuyerAssistance/BuyerAssistanceModel');
const PricingPlans = () => require('../plans/PricingPlanModel');
const BuyerPlan = () => require('../BuyerPlan/BuyerModel');
const PaymentPayU = () => require('../PayU/PayUModel');
const PaymentPayUBuyer = () => require('../PayuBuyer/PayuBuyerModel');
const UserLogin = () => require('../user/UserModel');

const p10 = (v) => String(v === undefined || v === null ? '' : v).replace(/\D+/g, '').slice(-10);
const rnd = () => crypto.randomBytes(16).toString('hex');
const esc = (v) => String(v === undefined || v === null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** ₹ in the way a sale price is said: 45 Lakh, 1.2 Cr. */
function money(n) {
  n = Number(n) || 0;
  if (n >= 1e7) return '₹' + (n / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr';
  if (n >= 1e5) return '₹' + (n / 1e5).toFixed(2).replace(/\.?0+$/, '') + ' Lakh';
  return '₹' + n.toLocaleString('en-IN');
}

/** Server-to-server guard: only the WhatsApp bot (shared secret) may call /wa-sale/*. */
function guard(req, res, next) {
  const k = String(process.env.WA_SALE_KEY || '').trim();
  if (!k || req.get('x-wa-key') !== k) return res.status(403).json({ message: 'forbidden' });
  next();
}

async function addEvent(type, phone, key, data) {
  try { await WaSaleEvent.create({ type, phone: p10(phone), key, data }); }
  catch (e) { if (e.code !== 11000) throw e; }   // already queued
}

// The person's latest REAL property. PP's app creates an empty 'incomplete'
// placeholder when "Add property" is started (73 of them live, 2 Dec 2026), so
// those are skipped unless they are all the person has.
async function latestListing(phone) {
  const base = { phoneNumber: p10(phone), isDeleted: { $ne: true }, status: { $ne: 'delete' } };
  const real = await AddModel().findOne({ ...base,
    $or: [{ status: { $ne: 'incomplete' } }, { propertyType: { $nin: [null, '', '-'] } }] }).sort({ createdAt: -1 }).lean();
  return real || AddModel().findOne(base).sort({ createdAt: -1 }).lean();
}
const latestRequest = (phone) => BuyerAssistance().findOne({ phoneNumber: p10(phone), isDeleted: { $ne: true } })
  .sort({ createdAt: -1 }).lean();

// ══════════════════════════════ bot API ══════════════════════════════════

router.post('/wa-sale/seller', guard, async (req, res) => {
  try {
    const phone = p10(req.body.phone);
    const wamid = String(req.body.wamid || '');
    if (phone.length !== 10) return res.status(400).json({ message: 'phone required' });
    if (wamid) {   // the same submission twice -> the same listing
      const seen = await WaSaleRegister.findOne({ wamid, kind: 'seller', ppcId: { $ne: null } }).lean();
      if (seen) return res.json({ ok: true, ppcId: seen.ppcId, photoUrl: PUBLIC + '/wa-photos/' + seen.photoRef, again: true });
    }
    const AM = AddModel();
    const latest = await AM.findOne().sort({ ppcId: -1 }).select('ppcId').lean();
    const ppcId = (latest && Number(latest.ppcId)) ? Number(latest.ppcId) + 1 : 1001;
    // Every field Add Property marks mandatory. Blank -> a sensible default where
    // one exists, else '-' / 0 so the property still reaches PreApproved (status
    // 'complete' + the 7 required fields present) and staff complete it there.
    const doc = {
      propertyMode: '-', propertyType: '-', price: 0, salesType: 'Normal', totalArea: 0, areaUnit: 'Sq.ft',
      postedBy: 'Owner', state: 'Puducherry', district: 'Puducherry', city: 'Pondicherry', area: '-', ownerName: '',
      ...F.sellerProvided(req.body.form),
      ppcId,
      phoneNumber: phone,
      countryCode: '+91',
      status: 'complete',          // -> PreApproved
      createdBy: 'WhatsApp Reg',   // admin lists show this as CreatedBy
      base: 'PY',
    };
    await AM.create(doc);
    const photoRef = rnd();
    await WaSaleRegister.create({ phone, kind: 'seller', wamid, form: req.body.form, status: 'listed', ppcId, photoRef });
    res.json({ ok: true, ppcId, photoUrl: PUBLIC + '/wa-photos/' + photoRef });
  } catch (e) {
    console.error('[wa-sale] seller', e.message);
    res.status(500).json({ message: e.message });
  }
});

router.post('/wa-sale/buyer', guard, async (req, res) => {
  try {
    const phone = p10(req.body.phone);
    const wamid = String(req.body.wamid || '');
    if (phone.length !== 10) return res.status(400).json({ message: 'phone required' });
    if (wamid) {
      const seen = await WaSaleRegister.findOne({ wamid, kind: 'buyer', baId: { $ne: null } }).lean();
      if (seen) return res.json({ ok: true, baId: seen.baId, again: true });
    }
    const BA = BuyerAssistance();
    const last = await BA.findOne({}, { ba_id: 1 }).sort({ ba_id: -1 }).lean();
    const baId = (last && Number(last.ba_id)) ? Number(last.ba_id) + 1 : 100;
    await BA.create({
      city: 'Pondicherry', state: 'Puducherry',
      ...F.buyerProvided(req.body.form),
      ba_id: baId,
      baName: F.str((req.body.form || {}).buyer_name) || 'Buyer',
      phoneNumber: phone,
      ba_postBy: 'User',
      addedBy: 'WhatsApp Reg',
      base: 'PY',
    });
    await WaSaleRegister.create({ phone, kind: 'buyer', wamid, form: req.body.form, status: 'lead', baId });
    res.json({ ok: true, baId });
  } catch (e) {
    console.error('[wa-sale] buyer', e.message);
    res.status(500).json({ message: e.message });
  }
});

router.post('/wa-sale/fix', guard, async (req, res) => {
  try {
    const phone = p10(req.body.phone);
    const seller = req.body.kind === 'seller';
    const id = Number(req.body.id) || 0;
    const Model = seller ? AddModel() : BuyerAssistance();
    const key = seller ? { ppcId: id } : { ba_id: id };
    const rec = await Model.findOne(key).lean();
    if (!rec || p10(rec.phoneNumber) !== phone) return res.json({ ok: true, found: false });
    const set = seller ? F.sellerProvided(req.body.form) : F.buyerProvided(req.body.form);
    if (!seller && F.str((req.body.form || {}).buyer_name)) set.baName = F.str(req.body.form.buyer_name);
    delete set.phoneNumber;
    if (Object.keys(set).length) await Model.updateOne(key, { $set: set });
    const after = await Model.findOne(key).lean();
    await WaSaleRegister.create({ phone, kind: seller ? 'seller' : 'buyer', wamid: String(req.body.wamid || ''), form: req.body.form,
      status: 'updated', ppcId: seller ? id : null, baId: seller ? null : id, note: 'filled: ' + Object.keys(set).join(', ') });
    res.json({ ok: true, found: true, updated: Object.keys(set).length,
      missing: F.missingOf(after, seller ? F.SELLER_REQUIRED : F.BUYER_REQUIRED),
      live: seller && after && after.status === 'active' });
  } catch (e) {
    console.error('[wa-sale] fix', e.message);
    res.status(500).json({ message: e.message });
  }
});

router.post('/wa-sale/missing', guard, async (req, res) => {
  try {
    const seller = req.body.kind === 'seller';
    const rec = seller ? await latestListing(req.body.phone) : await latestRequest(req.body.phone);
    if (!rec) return res.json({ found: false });
    res.json({ found: true, id: seller ? rec.ppcId : rec.ba_id,
      missing: F.missingOf(rec, seller ? F.SELLER_REQUIRED : F.BUYER_REQUIRED),
      live: seller && rec.status === 'active' });
  } catch (e) {
    console.error('[wa-sale] missing', e.message);
    res.status(500).json({ message: e.message });
  }
});

router.post('/wa-sale/plans', guard, async (req, res) => {
  try {
    const phone = p10(req.body.phone);
    // Their latest WhatsApp registration decides seller vs buyer; someone who
    // registered in the app (no WhatsApp form) is matched on their PP records.
    const reg = await WaSaleRegister.findOne({ phone, $or: [{ ppcId: { $ne: null } }, { baId: { $ne: null } }] }).sort({ createdAt: -1 }).lean();
    let kind = reg ? reg.kind : '';
    let ppcId = reg ? reg.ppcId : null;
    let baId = reg ? reg.baId : null;
    if (!reg) {
      const l = await latestListing(phone);
      if (l) { kind = 'seller'; ppcId = l.ppcId; }
      else { const r = await latestRequest(phone); if (r) { kind = 'buyer'; baId = r.ba_id; } }
    }
    if (!kind) return res.json({ found: false });
    if (kind === 'seller') {
      const l = await AddModel().findOne({ ppcId }).select('status').lean();
      if (l && l.status === 'active') return res.json({ found: true, kind, id: ppcId, live: true, plans: [] });
    }
    let plans;
    if (kind === 'seller') {
      plans = (await PricingPlans().find({ status: 'active' }).lean()).map((p) => ({
        id: String(p._id), name: String(p.name || 'Plan'), amount: Number(p.price) || 0,
        line: '🗓 ' + (p.durationDays || 0) + ' days  ·  🏡 ' + (p.numOfCars || 1) + ' propert' + ((p.numOfCars || 1) > 1 ? 'ies' : 'y'),
      }));
    } else {
      plans = (await BuyerPlan().find({ status: 'active' }).lean()).map((p) => ({
        id: String(p._id), name: String(p.planName || 'Plan'), amount: F.num(p.planAmount),
        line: '🗓 ' + (p.planValidity || 0) + ' days  ·  👥 ' + (p.numberOfAssistants || 1) + ' assistance',
      }));
    }
    plans = plans.filter((p) => p.amount > 0).sort((a, b) => a.amount - b.amount);
    const name = F.str(reg && reg.form && (reg.form.owner_name || reg.form.buyer_name));
    const out = [];
    for (const p of plans) {
      const ref = rnd();
      await WaSalePay.create({ ref, phone, kind, planId: p.id, planName: p.name, amount: String(p.amount), ppcId, baId, name });
      out.push({ name: p.name, amount: p.amount, money: money(p.amount), line: p.line, url: PUBLIC + '/wa-pay/' + ref });
    }
    res.json({ found: true, kind, id: kind === 'seller' ? ppcId : baId, live: false, plans: out });
  } catch (e) {
    console.error('[wa-sale] plans', e.message);
    res.status(500).json({ message: e.message });
  }
});

router.post('/wa-sale/photo-link', guard, async (req, res) => {
  try {
    const phone = p10(req.body.phone);
    let reg = await WaSaleRegister.findOne({ phone, kind: 'seller', ppcId: { $ne: null } }).sort({ createdAt: -1 }).lean();
    if (!reg) {
      const l = await latestListing(phone);
      if (!l) return res.json({ found: false });
      reg = await WaSaleRegister.create({ phone, kind: 'seller', status: 'photos', ppcId: l.ppcId, photoRef: rnd() });
      reg = reg.toObject();
    }
    let ref = reg.photoRef;
    if (!ref) { ref = rnd(); await WaSaleRegister.updateOne({ _id: reg._id }, { $set: { photoRef: ref } }); }
    res.json({ found: true, ppcId: reg.ppcId, url: PUBLIC + '/wa-photos/' + ref });
  } catch (e) {
    console.error('[wa-sale] photo-link', e.message);
    res.status(500).json({ message: e.message });
  }
});

router.post('/wa-sale/matched', guard, async (req, res) => {
  try {
    const r = await latestRequest(req.body.phone);
    if (!r) return res.json({ found: false });
    const q = { status: 'active', isDeleted: { $ne: true } };
    if (r.propertyMode) q.propertyMode = r.propertyMode;
    if (r.propertyType) q.propertyType = r.propertyType;
    const min = Number(r.minPrice) || 0;
    const max = Number(r.maxPrice) || 0;   // "15 cr+" -> 0 -> no upper limit
    if (min || max) { q.price = {}; if (min) q.price.$gte = min; if (max) q.price.$lte = max; }
    const pick = (extra) => AddModel().find({ ...q, ...extra }).sort({ createdAt: -1 }).limit(5)
      .select('ppcId propertyType bedrooms price area city').lean();
    let rows = r.area ? await pick({ area: r.area }) : [];
    let near = false;
    if (!rows.length) { rows = await pick({}); near = !!r.area; }
    res.json({ found: true, baId: r.ba_id, area: r.area || '', near, rows: rows.map((p) => ({
      ppcId: p.ppcId,
      title: (/^\d+$/.test(String(p.bedrooms || '')) ? p.bedrooms + ' BHK ' : '') + (p.propertyType || 'Property'),
      price: Number(p.price) > 0 ? money(p.price) : 'Price on call',
      where: [p.area, p.city].filter((x) => x && x !== '-').join(', '),
      url: SITE + '/details/' + p.ppcId,
    })) });
  } catch (e) {
    console.error('[wa-sale] matched', e.message);
    res.status(500).json({ message: e.message });
  }
});

/** Pending things to tell people. Payment results are found here: a pay link
 *  whose PayU row became paid / pay failed gets ONE 'pay' event. */
router.post('/wa-sale/events', guard, async (req, res) => {
  try {
    const since = new Date(Date.now() - PAY_LINK_DAYS * 86400000);
    const links = await WaSalePay.find({ txnid: { $ne: '' }, notified: { $ne: true }, openedAt: { $gte: since } }).lean();
    for (const p of links) {
      const seller = p.kind === 'seller';
      const Model = seller ? PaymentPayU() : PaymentPayUBuyer();
      const pay = await Model.findOne({ txnid: p.txnid }).lean();
      if (!pay) continue;
      // The buyer success / failure handler may blank ba_id / planName (they are
      // not PayU fields) — put them back for WhatsApp payments.
      if (!seller && (pay.ba_id === null || pay.ba_id === undefined || !pay.planName)) {
        await Model.updateOne({ txnid: p.txnid }, { $set: { ba_id: p.baId, planName: p.planName } });
      }
      const st = String(pay.payustatususer || '');
      if (st !== 'paid' && st !== 'pay failed') continue;
      await WaSalePay.updateOne({ _id: p._id }, { $set: { result: st, notified: true } });
      await addEvent('pay', p.phone, 'pay:' + p.txnid, {
        kind: p.kind, status: st, planName: p.planName, amount: p.amount, money: money(p.amount),
        ppcId: p.ppcId, baId: p.baId,
      });
    }
    const events = await WaSaleEvent.find({ acked: false }).sort({ createdAt: 1 }).limit(50).lean();
    res.json({ events: events.map((e) => ({ id: String(e._id), type: e.type, phone: e.phone, data: e.data || {} })) });
  } catch (e) {
    console.error('[wa-sale] events', e.message);
    res.status(500).json({ message: e.message });
  }
});

router.post('/wa-sale/events/ack', guard, async (req, res) => {
  try {
    const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).filter((x) => /^[a-f0-9]{24}$/.test(String(x)));
    if (ids.length) await WaSaleEvent.updateMany({ _id: { $in: ids } }, { $set: { acked: true } });
    res.json({ ok: true, acked: ids.length });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ═════════════════════════════ public pages ═════════════════════════════

function shell(title, inner) {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(title) + ' — Pondy Property</title>' +
    '<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f6f8;color:#1d2733;padding:20px}' +
    '.c{background:#fff;border-radius:16px;box-shadow:0 6px 24px rgba(0,0,0,.08);padding:22px 18px;max-width:440px;margin:0 auto;text-align:center}' +
    'h1{font-size:20px;margin:0 0 6px}p{margin:6px 0;color:#4a5866;line-height:1.45}.s{font-size:12px;color:#8593a0}.n{font-weight:600;color:#1d2733}' +
    '.amt{font-size:28px;font-weight:700;margin:12px 0}' +
    '.btns{display:flex;gap:10px;margin:16px 0 6px}.b{flex:1;border:0;border-radius:12px;padding:15px 10px;font-size:16px;font-weight:600;cursor:pointer;font-family:inherit}' +
    '.b.add{background:#2F747F;color:#fff}.b.fin{background:#fff;color:#2F747F;border:2px solid #2F747F}.b:disabled{opacity:.45;cursor:default}' +
    'button.pay{margin-top:16px;background:#2F747F;color:#fff;border:0;border-radius:10px;padding:13px 22px;font-size:16px;font-weight:600;width:100%;cursor:pointer}' +
    'input[type=file]{display:none}.st{min-height:22px;font-size:14px;font-weight:600;color:#2F747F;margin:8px 0 2px}.st.bad{color:#c62828}' +
    '.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}' +
    '.t{position:relative;aspect-ratio:1;border-radius:10px;overflow:hidden;background:#e8ecef}.t img{width:100%;height:100%;object-fit:cover;display:block}' +
    '.t span{position:absolute;left:0;right:0;bottom:0;font-size:11px;padding:3px;text-align:center;color:#fff;background:rgba(0,0,0,.55)}' +
    '.t.ok span{background:rgba(47,116,127,.9)}.t.bad span{background:rgba(198,40,40,.9)}.hide{display:none}.big{font-size:44px}' +
    '</style></head><body><div class="c">' + inner + '</div></body></html>';
}
const msgPage = (res, code, title, text) => res.status(code).type('html')
  .send(shell(title, '<h1>' + esc(title) + '</h1><p>' + esc(text) + '</p><p class="s">Pondy Property</p>'));

// ── PayU checkout for one plan ────────────────────────────────────────────
router.get('/wa-pay/:ref', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const ref = String(req.params.ref || '').toLowerCase().replace(/[^a-f0-9]/g, '');
    const p = ref.length === 32 ? await WaSalePay.findOne({ ref }) : null;
    if (!p) return msgPage(res, 404, 'Link not found', 'Please tap “Pay now” again in WhatsApp to get a fresh link.');
    if (Date.now() - new Date(p.createdAt).getTime() > PAY_LINK_DAYS * 86400000)
      return msgPage(res, 410, 'Link expired', 'This payment link has expired. Please tap “Pay now” again in WhatsApp.');
    const key = String(process.env.PAYU_KEY || '').trim();
    const salt = String(process.env.PAYU_SALT || '').trim();
    if (!key || !salt) return msgPage(res, 503, 'Payment unavailable', 'Online payment is not available right now. Our team will contact you.');
    const seller = p.kind === 'seller';
    if (seller ? !p.ppcId : !p.baId) return msgPage(res, 400, 'Cannot start payment', 'This link is missing its registration. Please contact Pondy Property.');

    const txnid = ('WA' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex')).toUpperCase().slice(0, 25);
    const amount = String(p.amount);
    const productinfo = String(p.planName || 'Pondy Property Plan').replace(/[|]/g, ' ');
    const firstname = (String(p.name || '').replace(/[^A-Za-z ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)) || 'Customer';
    const email = String(process.env.WA_PAY_EMAIL || 'noreply@pondyproperty.com').trim();
    const phone = String(p.phone || '').slice(-10);
    const hash = crypto.createHash('sha512')
      .update(`${key}|${txnid}|${amount}|${productinfo}|${firstname}|${email}|||||||||||${salt}`).digest('hex');
    // The same payment row the app writes, so PP's own success handler activates
    // the property (seller, by ppcId) / records the plan (buyer, by ba_id).
    if (seller) {
      await PaymentPayU().create({ txnid, status: 'process', amount, productinfo, firstname, email, phone,
        payustatususer: 'pay now', planName: p.planName, payUdate: new Date().toISOString(), ppcId: p.ppcId });
    } else {
      await PaymentPayUBuyer().create({ txnid, status: 'process', amount, productinfo, firstname, email, phone,
        payustatususer: 'pay now', planName: p.planName, payUdate: new Date().toISOString(), ba_id: p.baId });
    }
    await WaSalePay.updateOne({ _id: p._id }, { $set: { status: 'opened', txnid, openedAt: new Date() } });

    const surl = PUBLIC + (seller ? '/payu/success' : '/payu/success-buyer');
    const furl = PUBLIC + (seller ? '/payu/failure' : '/payu/failure-buyer');
    const fields = { key, txnid, amount, productinfo, firstname, email, phone, surl, furl, service_provider: 'payu_paisa', hash };
    const inputs = Object.entries(fields).map(([k, v]) => '<input type="hidden" name="' + esc(k) + '" value="' + esc(v) + '">').join('');
    res.type('html').send(shell('Pay ' + p.planName,
      '<h1>' + esc(p.planName) + '</h1><p>' + esc(seller ? 'Property ID ' + p.ppcId : 'Request ID ' + p.baId) + '</p>' +
      '<div class="amt">' + esc(money(p.amount)) + '</div><p>Taking you to the secure PayU payment page…</p>' +
      '<form id="f" method="post" action="https://secure.payu.in/_payment">' + inputs +
      '<button class="pay" type="submit">Continue to pay</button></form><p class="s">Secure payment by PayU · Pondy Property</p>' +
      '<script>setTimeout(function(){document.getElementById("f").submit();},600);</script>'));
  } catch (e) {
    console.error('[wa-pay]', e.message);
    msgPage(res, 500, 'Something went wrong', 'Please tap “Pay now” again in WhatsApp, or contact Pondy Property.');
  }
});

// ── Photos for a WhatsApp listing ─────────────────────────────────────────
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
function imageExt(buf) {
  if (!buf || buf.length < 12) return '';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  return '';
}
async function openPhotoRef(raw) {
  const ref = String(raw || '').toLowerCase().replace(/[^a-f0-9]/g, '');
  if (ref.length !== 32) return { error: 'Link not found' };
  const reg = await WaSaleRegister.findOne({ photoRef: ref, kind: 'seller' }).lean();
  if (!reg || !reg.ppcId) return { error: 'Link not found' };
  if (Date.now() - new Date(reg.updatedAt || reg.createdAt).getTime() > PHOTO_LINK_DAYS * 86400000) return { error: 'Link expired' };
  const listing = await AddModel().findOne({ ppcId: reg.ppcId }).select('ppcId photos propertyType area').lean();
  if (!listing) return { error: 'Property not found' };
  return { ref, reg, listing };
}

router.get('/wa-photos/:ref', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const o = await openPhotoRef(req.params.ref);
    if (o.error) return res.status(404).type('html').send(shell(o.error, '<h1>' + esc(o.error) + '</h1><p>Type <b>photos</b> in the WhatsApp chat to get a fresh link.</p>'));
    const photos = Array.isArray(o.listing.photos) ? o.listing.photos : [];
    const what = [o.listing.propertyType, o.listing.area].filter((x) => x && x !== '-').join(' · ');
    const thumbs = photos.map((p) => '<div class="t ok"><img loading="lazy" src="' + esc(PUBLIC + '/' + String(p).replace(/^\/+/, '')) + '" alt=""><span>Added</span></div>').join('');
    res.type('html').send(shell('Add photos',
      '<div id="up"><h1>📷 Add photos</h1>' +
      '<p>Property ID <span class="n">' + esc(o.listing.ppcId) + '</span>' + (what ? ' — ' + esc(what) : '') + '</p>' +
      '<p class="s"><span id="cnt">' + photos.length + '</span> of ' + MAX_PHOTOS + ' photos added</p>' +
      '<div class="btns"><button class="b add" id="add" type="button">📷 Add photos</button><button class="b fin" id="fin" type="button">✅ Finished</button></div>' +
      '<input id="f" type="file" accept="image/*" multiple><div class="st" id="st"></div>' +
      '<p class="s">Clear, bright photos get more buyer calls. Add up to ' + MAX_PHOTOS + ', then tap <b>Finished</b>.</p>' +
      '<div class="g" id="g">' + thumbs + '</div></div>' +
      '<div id="dn" class="hide"><div class="big">✅</div><h1 id="dt"></h1><p>We have sent you a message on WhatsApp. You can close this page now.</p>' +
      '<p class="s"><a href="" id="more">Add more photos</a></p></div>' +
      '<script>' +
      'var have=' + photos.length + ',MAX=' + MAX_PHOTOS + ',URL_=location.pathname,busy=false;' +
      'var $=function(i){return document.getElementById(i);};var f=$("f"),g=$("g"),cnt=$("cnt"),st=$("st"),add=$("add"),fin=$("fin");' +
      'function say(t,bad){st.textContent=t;st.className="st"+(bad?" bad":"");}' +
      'function lock(on){busy=on;add.disabled=on||have>=MAX;fin.disabled=on;}lock(false);if(have>=MAX)say("Photo limit reached ("+MAX+")");' +
      'add.onclick=function(){if(!busy&&have<MAX)f.click();};' +
      'function shrink(file){return new Promise(function(ok){if(!window.createImageBitmap||!document.createElement("canvas").toBlob){ok(file);return;}' +
      ' createImageBitmap(file).then(function(b){var s=Math.min(1,1600/Math.max(b.width,b.height));var c=document.createElement("canvas");c.width=Math.round(b.width*s);c.height=Math.round(b.height*s);' +
      ' c.getContext("2d").drawImage(b,0,0,c.width,c.height);c.toBlob(function(x){ok(x||file);},"image/jpeg",0.85);}).catch(function(){ok(file);});});}' +
      'function tile(src){var d=document.createElement("div");d.className="t";d.innerHTML="<img alt=\\"\\"><span>Waiting…</span>";d.firstChild.src=src;g.insertBefore(d,g.firstChild);return d;}' +
      'function one(file,d){d.lastChild.textContent="Uploading…";return shrink(file).then(function(b){var fd=new FormData();fd.append("photo",b,"photo.jpg");' +
      ' return fetch(URL_,{method:"POST",body:fd}).then(function(r){return r.json();});}).then(function(j){if(j&&j.ok){d.className="t ok";d.lastChild.textContent="Added";have=j.count;cnt.textContent=have;return true;}' +
      ' d.className="t bad";d.lastChild.textContent=(j&&j.message)||"Failed";return false;}).catch(function(){d.className="t bad";d.lastChild.textContent="Failed";return false;});}' +
      'f.onchange=function(){var fs=Array.prototype.slice.call(f.files||[]);f.value="";fs=fs.slice(0,Math.max(0,MAX-have));if(!fs.length)return;lock(true);' +
      ' var tiles=fs.map(function(x){return tile(window.URL.createObjectURL(x));}),okN=0;' +
      ' fs.reduce(function(p,x,k){return p.then(function(){say("Uploading "+(k+1)+" of "+fs.length+"…");return one(x,tiles[k]).then(function(o){if(o)okN++;});});},Promise.resolve())' +
      ' .then(function(){lock(false);var bad=fs.length-okN;say(okN+" photo"+(okN==1?"":"s")+" added ✓"+(bad?" — "+bad+" failed, try again":"")+(have>=MAX?" (limit reached)":""),bad>0&&okN==0);});};' +
      'fin.onclick=function(){if(busy)return;lock(true);say("Saving…");fetch(URL_+"/done",{method:"POST"}).then(function(r){return r.json();}).catch(function(){return {ok:false};}).then(function(j){' +
      ' var n=(j&&typeof j.count=="number")?j.count:have;$("dt").textContent=n>0?(n+" photo"+(n==1?"":"s")+" added to your property"):"No photos added";$("up").className="hide";$("dn").className="";$("more").href=URL_;});};' +
      '</script>'));
  } catch (e) {
    console.error('[wa-photos] page', e.message);
    res.status(500).type('html').send(shell('Something went wrong', '<h1>Something went wrong</h1><p>Please try the link again.</p>'));
  }
});

router.post('/wa-photos/:ref', (req, res) => {
  upload.single('photo')(req, res, async (err) => {
    try {
      if (err) return res.status(400).json({ ok: false, message: err.code === 'LIMIT_FILE_SIZE' ? 'Too large (max 10 MB)' : 'Upload failed' });
      const o = await openPhotoRef(req.params.ref);
      if (o.error) return res.status(404).json({ ok: false, message: o.error });
      const buf = req.file && req.file.buffer;
      const ext = imageExt(buf);
      if (!ext) return res.status(400).json({ ok: false, message: 'Not a photo' });
      const name = Date.now() + '-' + crypto.randomInt(1e9) + ext;
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
      const r = await AddModel().updateOne({ ppcId: o.listing.ppcId, ['photos.' + (MAX_PHOTOS - 1)]: { $exists: false } },
        { $push: { photos: 'uploads/' + name } });
      if (!r.modifiedCount) { fs.unlink(path.join(UPLOAD_DIR, name), () => {}); return res.status(409).json({ ok: false, message: 'Limit reached' }); }
      await WaSaleRegister.updateOne({ _id: o.reg._id }, { $set: { updatedAt: new Date() } });
      const after = await AddModel().findOne({ ppcId: o.listing.ppcId }).select('photos').lean();
      res.json({ ok: true, count: (after && after.photos ? after.photos.length : 0) });
    } catch (e) {
      console.error('[wa-photos] upload', e.message);
      res.status(500).json({ ok: false, message: 'Upload failed' });
    }
  });
});

router.post('/wa-photos/:ref/done', async (req, res) => {
  try {
    const o = await openPhotoRef(req.params.ref);
    if (o.error) return res.status(404).json({ ok: false, message: o.error });
    const count = Array.isArray(o.listing.photos) ? o.listing.photos.length : 0;
    const live = (await AddModel().findOne({ ppcId: o.listing.ppcId }).select('status').lean() || {}).status === 'active';
    await addEvent('photos_done', o.reg.phone, 'photos:' + o.ref + ':' + count, { ppcId: o.listing.ppcId, count, live });
    res.json({ ok: true, count });
  } catch (e) {
    console.error('[wa-photos] done', e.message);
    res.status(500).json({ ok: false, message: 'Could not finish' });
  }
});

// ── The app's "Seller or Buyer?" after login ──────────────────────────────
router.get('/user/role', async (req, res) => {
  try {
    const phone = p10(req.query.phone || req.query.phoneNumber);
    if (phone.length !== 10) return res.status(400).json({ message: 'phone is required' });
    const u = await UserLogin().findOne({ phone, userRole: { $in: ['seller', 'buyer'] } }).sort({ userRoleAt: -1 }).select('userRole').lean();
    res.json({ role: u ? u.userRole : '' });
  } catch (e) {
    res.status(500).json({ message: 'Error reading role' });
  }
});

router.post('/user/select-role', async (req, res) => {
  try {
    const phone = p10((req.body && (req.body.phoneNumber || req.body.phone)) || '');
    const role = String((req.body && req.body.role) || '').trim().toLowerCase();
    if (phone.length !== 10) return res.status(400).json({ message: 'phoneNumber is required' });
    if (!['seller', 'buyer'].includes(role)) return res.status(400).json({ message: 'role must be seller or buyer' });
    const Login = UserLogin();
    const known = await Login.exists({ phone, $or: [{ otpStatus: 'verified' }, { directVerified: true }] });
    if (!known) return res.status(403).json({ message: 'Please log in first' });
    const now = new Date();
    await Login.updateMany({ phone }, { $set: {
      userRole: role, userRoleAt: now, remarks: role,   // PP remarks are literally seller / buyer
      updatedBy: 'App (user chose ' + (role === 'seller' ? 'Seller' : 'Buyer') + ')', updateDate: now,
    } });
    // The WhatsApp bot sends the matching template (once a day per number + role).
    const day = new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
    await addEvent('role', phone, 'role:' + phone + ':' + role + ':' + day, { role });
    res.json({ ok: true, role, remark: role });
  } catch (e) {
    console.error('[user-role] select', e.message);
    res.status(500).json({ message: 'Error saving role' });
  }
});

// The pop-up was CLOSED without choosing (owner, 9 Dec 2026): the bot sends one
// WhatsApp message with BOTH Seller and Buyer buttons (template pp_hi_ta_1).
// Only for a really logged-in number that has not chosen yet; once a day.
router.post('/user/role-skip', async (req, res) => {
  try {
    const phone = p10((req.body && (req.body.phoneNumber || req.body.phone)) || '');
    if (phone.length !== 10) return res.status(400).json({ message: 'phoneNumber is required' });
    const Login = UserLogin();
    const known = await Login.exists({ phone, $or: [{ otpStatus: 'verified' }, { directVerified: true }] });
    if (!known) return res.status(403).json({ message: 'Please log in first' });
    const chose = await Login.exists({ phone, userRole: { $in: ['seller', 'buyer'] } });
    if (chose) return res.json({ ok: true, queued: false, note: 'role already chosen' });
    const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    await addEvent('role', phone, 'role:' + phone + ':both:' + day, { role: 'both' });
    res.json({ ok: true, queued: true });
  } catch (e) {
    console.error('[user-role] skip', e.message);
    res.status(500).json({ message: 'Error' });
  }
});

module.exports = router;
