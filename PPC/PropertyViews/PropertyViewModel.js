// Property view log (added 15 Dec 2026), written by POST /save-property-view.
// The older SalePropertyView collection is only read (admin list merges it).
const mongoose = require('mongoose');

const PropertyViewSchema = new mongoose.Schema(
  {
    ppcId: { type: String, required: true, index: true }, // string: the admin filter calls .toLowerCase()
    userPhoneNumber: { type: String, default: '' }, // as sent by the caller
    phone10: { type: String, default: '', index: true },
    source: { type: String, default: '' }, // 'web' (rentId/userPhoneNumber body) or 'app' (ppcId/phoneNumber body)
    viewedAt: { type: Date, default: Date.now, index: true },
  },
  { collection: 'ppc_property_views' }
);

module.exports =
  mongoose.models.PpcPropertyView || mongoose.model('PpcPropertyView', PropertyViewSchema);
