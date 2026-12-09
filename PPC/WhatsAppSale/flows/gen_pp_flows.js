// Builds the Pondy Property Seller (2 screens) and Buyer WhatsApp Flow JSON from
// PP's own dropdown lists (https://pondyproperty.com/PPC/PPC/fetch) and the admin's
// Puducherry area->pincode list, so every answer is a value PP's admin accepts.
// Field names must match PPC/WhatsAppSale/fields.js (sellerProvided / buyerProvided).
const fs = require('fs');
const path = require('path');
const DIR = __dirname;
const OUT = process.argv[2] || DIR;

const fetched = JSON.parse(fs.readFileSync(path.join(DIR, 'pp_fetch.json'), 'utf8'));
const L = (fetched.data || fetched).reduce((a, x) => { (a[x.field] = a[x.field] || []).push(x.value); return a; }, {});
const AREAS = Object.keys(JSON.parse(fs.readFileSync(process.argv[3], 'utf8')));

const uniq = (arr) => [...new Set(arr)];
const puduFirst = (arr) => ['Puducherry', ...arr.filter((s) => s !== 'Puducherry')];
const opt = (v) => ({ id: v, title: v.length > 30 ? v.slice(0, 29) + '…' : v });
const dd = (name, label, values) => ({ type: 'Dropdown', name, label, required: false, 'data-source': uniq(values).map(opt) });
const txt = (name, label, inputType, helper) => {
  const o = { type: 'TextInput', name, label, 'input-type': inputType, required: false };
  if (helper) o['helper-text'] = helper;
  return o;
};
const CITIES = ['Pondicherry', 'Villianur', 'Ariyankuppam', 'Bahour', 'Karaikal', 'Mahe', 'Yanam', 'Cuddalore', 'Villupuram', 'Chennai', 'Other'];
const BUDGET = [   // ids = WhatsAppSale/fields.js BUDGET keys
  ['below_10l', 'Below ₹10 Lakh'], ['10l_20l', '₹10 - 20 Lakh'], ['20l_30l', '₹20 - 30 Lakh'],
  ['30l_50l', '₹30 - 50 Lakh'], ['50l_1cr', '₹50 Lakh - 1 Cr'], ['1cr_2cr', '₹1 - 2 Cr'],
  ['2cr_5cr', '₹2 - 5 Cr'], ['above_5cr', 'Above ₹5 Cr'],
];

// ── SELLER: two screens ────────────────────────────────────────────────────
const s1 = [
  dd('property_mode', 'Property mode', L.propertyMode),
  dd('property_type', 'Property type', L.propertyType),
  txt('price', 'Expected price (₹)', 'number'),
  dd('sales_type', 'Sale type', L.salesType),
  txt('total_area', 'Total area', 'number'),
  dd('area_unit', 'Area unit', L.areaUnit),
  dd('bedrooms', 'Bedrooms', L.bedrooms),
  dd('floor_no', 'Floor', L.floorNo),
  dd('facing', 'Facing', L.facing),
  dd('property_age', 'Property age', L.propertyAge),
];
const s2 = [
  dd('state', 'State', puduFirst(L.state)),
  dd('district', 'District', L.district),
  dd('city', 'City', CITIES),
  dd('area', 'Area / Locality', [...AREAS, 'Other']),
  txt('pin_code', 'Pin code', 'number', 'Only if your area is not in the list'),
  dd('posted_by', 'Posted by', L.postedBy),
  txt('owner_name', 'Your name', 'text'),
];
const seller = {
  version: '7.3',
  screens: [
    {
      id: 'SELLER', title: 'Sell your property', data: {},
      layout: { type: 'SingleColumnLayout', children: [
        { type: 'TextHeading', text: 'Property details' },
        { type: 'TextBody', text: 'Fill what you can — nothing is compulsory. Step 1 of 2.' },
        { type: 'Form', name: 'seller_details', children: [
          ...s1,
          { type: 'Footer', label: 'Next', 'on-click-action': {
            name: 'navigate', next: { type: 'screen', name: 'SELLER_LOCATION' },
            payload: Object.fromEntries(s1.map((c) => [c.name, '${form.' + c.name + '}'])) } },
        ] },
      ] },
    },
    {
      id: 'SELLER_LOCATION', title: 'Location', terminal: true, success: true,
      // a number TextInput passes a number -> declared as one (Meta refuses to publish otherwise)
      data: Object.fromEntries(s1.map((c) => [c.name, c['input-type'] === 'number'
        ? { type: 'number', __example__: 0 } : { type: 'string', __example__: '' }])),
      layout: { type: 'SingleColumnLayout', children: [
        { type: 'TextHeading', text: 'Location & contact' },
        { type: 'TextBody', text: 'Step 2 of 2. The pin code fills itself from the area. After you submit, we will send you a link to add photos.' },
        { type: 'Form', name: 'seller_location', children: [
          ...s2,
          { type: 'Footer', label: 'Submit', 'on-click-action': { name: 'complete', payload: Object.assign(
            Object.fromEntries(s1.map((c) => [c.name, '${data.' + c.name + '}'])),
            Object.fromEntries(s2.map((c) => [c.name, '${form.' + c.name + '}']))) } },
        ] },
      ] },
    },
  ],
};

// ── BUYER: one screen ──────────────────────────────────────────────────────
const t = [
  { type: 'Dropdown', name: 'budget', label: 'Budget', required: false, 'data-source': BUDGET.map(([id, title]) => ({ id, title })) },
  txt('buyer_name', 'Your name', 'text'),
  dd('property_mode', 'Property mode', L.propertyMode),
  dd('property_type', 'Property type', [...L.propertyType, 'Any']),
  dd('bedrooms', 'Bedrooms', [...L.bedrooms, 'Any']),
  dd('state', 'State', puduFirst(L.state)),
  dd('area', 'Preferred area', [...AREAS, 'Any']),
  txt('pin_code', 'Pin code', 'number', 'Only if your area is not in the list'),
];
const buyer = {
  version: '7.3',
  screens: [{
    id: 'BUYER', title: 'Buy a property', terminal: true, success: true, data: {},
    layout: { type: 'SingleColumnLayout', children: [
      { type: 'TextHeading', text: 'Find a property to buy' },
      { type: 'TextBody', text: 'Fill what you can — nothing is compulsory. We will call you with matching properties.' },
      { type: 'Form', name: 'buyer', children: [
        ...t,
        { type: 'Footer', label: 'Submit', 'on-click-action': { name: 'complete',
          payload: Object.fromEntries(t.map((c) => [c.name, '${form.' + c.name + '}'])) } },
      ] },
    ] },
  }],
};

fs.writeFileSync(path.join(OUT, 'pp_seller_register.json'), JSON.stringify(seller, null, 1));
fs.writeFileSync(path.join(OUT, 'pp_buyer_register.json'), JSON.stringify(buyer, null, 1));
console.log('seller: screen1', s1.length, 'fields, screen2', s2.length, '| buyer:', t.length, 'fields');
let maxItems = 0, maxTitle = 0;
JSON.stringify([seller, buyer], (k, v) => { if (k === 'data-source') { maxItems = Math.max(maxItems, v.length); v.forEach((o) => { maxTitle = Math.max(maxTitle, o.title.length); }); } return v; });
console.log('biggest dropdown:', maxItems, 'items | longest title:', maxTitle, 'chars');
