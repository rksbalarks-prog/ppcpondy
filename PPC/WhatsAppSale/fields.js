// WhatsApp Sale (Pondy Property) — form answers -> Pondy Property records.
//
// The Seller / Buyer WhatsApp forms (Meta Flows on the shared Rent Pondy /
// Pondy Property number) offer the app's OWN dropdown values (GET /PPC/fetch),
// so an answer is stored exactly as the admin forms would store it. Mandatory
// fields follow the admin: Add Property (propertyMode, propertyType, price,
// totalArea, areaUnit, salesType, postedBy, phoneNumber, area, pinCode) and
// Add Buyer Assistance (state, propertyType, propertyMode, minPrice, maxPrice,
// phoneNumber). Note the spelling: AddModel.pinCode (Number), but
// BuyerAssistance.pincode (String).

const AREA_PIN = require('./areas.json');   // the admin's PUDUCHERRY_AREAS (48 areas)

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());
const num = (v) => Number(str(v).replace(/[^\d.]/g, '')) || 0;
const anyOr = (v) => (/^any/i.test(str(v)) ? '' : str(v));

function pinFor(area, typed) {
  const a = str(area);
  if (AREA_PIN[a]) return AREA_PIN[a];
  const d = str(typed).replace(/\D+/g, '');
  return /^\d{6}$/.test(d) ? d : '';
}

// The buyer form's budget dropdown id -> [minPrice, maxPrice], values the app's
// own Min/Max Price dropdowns hold.
const BUDGET = {
  below_10l: ['0', '1000000'],
  '10l_20l': ['1000001', '2000000'],
  '20l_30l': ['2000001', '3000000'],
  '30l_50l': ['3000001', '5000000'],
  '50l_1cr': ['5000001', '10000000'],
  '1cr_2cr': ['10000001', '20000000'],
  '2cr_5cr': ['20000001', '50000000'],
  above_5cr: ['50000001', '15 cr+'],
};

/** Seller form -> AddModel fields, ONLY those actually filled in. */
function sellerProvided(form) {
  const f = form || {};
  const out = {};
  const put = (k, v) => { if (v !== '' && v !== undefined && v !== null) out[k] = v; };
  put('propertyMode', str(f.property_mode));
  put('propertyType', str(f.property_type));
  if (num(f.price) > 0) out.price = num(f.price);
  put('salesType', str(f.sales_type));
  if (num(f.total_area) > 0) out.totalArea = num(f.total_area);
  put('areaUnit', str(f.area_unit));
  put('bedrooms', str(f.bedrooms));
  put('floorNo', str(f.floor_no));
  put('facing', str(f.facing));
  put('propertyAge', str(f.property_age));
  put('postedBy', str(f.posted_by));
  put('state', str(f.state));
  put('district', str(f.district));
  if (str(f.city) && str(f.city) !== 'Other') out.city = str(f.city);
  const area = str(f.area) === 'Other' ? '' : str(f.area);
  put('area', area);
  const pin = pinFor(area, f.pin_code);
  if (pin) out.pinCode = Number(pin);
  put('ownerName', str(f.owner_name));
  return out;
}

/** Buyer form -> BuyerAssistance fields, only those filled in ("Any" left out). */
function buyerProvided(form) {
  const f = form || {};
  const out = {};
  const put = (k, v) => { if (v !== '' && v !== undefined && v !== null) out[k] = v; };
  put('baName', str(f.buyer_name));
  put('propertyMode', str(f.property_mode));
  put('propertyType', anyOr(f.property_type));
  put('bedrooms', anyOr(f.bedrooms));
  put('state', str(f.state));
  const area = anyOr(f.area);
  put('area', area);
  put('pincode', pinFor(area, f.pin_code));
  const range = BUDGET[str(f.budget)];
  if (range) { out.minPrice = range[0]; out.maxPrice = range[1]; }
  return out;
}

// What the admin requires, with labels — what "missing details" checks.
const SELLER_REQUIRED = [
  ['propertyMode', 'Property mode'], ['propertyType', 'Property type'], ['price', 'Price'],
  ['salesType', 'Sales type'], ['totalArea', 'Total area'], ['areaUnit', 'Area unit'],
  ['postedBy', 'Posted by'], ['area', 'Area'], ['pinCode', 'Pin code'],
];
const BUYER_REQUIRED = [   // exactly the admin Add Buyer Assistance checks (+ phone, always known)
  ['propertyMode', 'Property mode'], ['propertyType', 'Property type'],
  ['minPrice', 'Budget from'], ['maxPrice', 'Budget to'], ['state', 'State'],
];
function missingOf(rec, required) {
  return required.filter(([k]) => {
    const v = rec ? rec[k] : undefined;
    if (v === undefined || v === null) return true;
    if (k === 'price' || k === 'totalArea' || k === 'pinCode') return !(Number(v) > 0);
    const s = String(v).trim();
    return s === '' || s === '-';
  }).map(([, label]) => label);
}

module.exports = { AREA_PIN, BUDGET, pinFor, sellerProvided, buyerProvided, SELLER_REQUIRED, BUYER_REQUIRED, missingOf, str, num };
