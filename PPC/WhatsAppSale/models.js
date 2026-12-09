// WhatsApp Sale (Pondy Property) — the module's own collections. All new,
// prefixed wa_sale_, so nothing collides with PP's older WhatsAppBot
// (wa_bot_settings / wa_bot_seen), which runs on a different number.
//
//   wa_sale_register  one row per submitted Seller / Buyer form (ppcId / ba_id,
//                     photoRef for the photo upload link)
//   wa_sale_pay       one row per plan offered on WhatsApp (/wa-pay/<ref>)
//   wa_sale_events    things the WhatsApp bot must tell the person (payment
//                     result, photos finished, app role chosen). The bot — the
//                     ONE sender on the shared number, living in the Rent Pondy
//                     backend — reads them and acks; this backend never sends
//                     WhatsApp itself.

const mongoose = require('mongoose');

const { Schema } = mongoose;
const model = (name, schema, collection) => mongoose.models[name] || mongoose.model(name, schema, collection);

const RegisterSchema = new Schema({
  phone:    { type: String, index: true },   // 10 digits
  kind:     { type: String, index: true },   // seller | buyer
  wamid:    { type: String, index: true },
  form:     Schema.Types.Mixed,
  status:   { type: String, default: 'new' }, // listed | lead | updated | failed
  ppcId:    { type: Number, default: null },
  baId:     { type: Number, default: null },
  photoRef: { type: String, default: '', index: true },
  note:     { type: String, default: '' },
}, { timestamps: true });
RegisterSchema.index({ wamid: 1, kind: 1 });

const PaySchema = new Schema({
  ref:      { type: String, unique: true },   // 32 hex
  phone:    { type: String, index: true },
  kind:     String,                           // seller | buyer
  planId:   String,
  planName: String,
  amount:   String,
  ppcId:    { type: Number, default: null },
  baId:     { type: Number, default: null },
  name:     { type: String, default: '' },
  status:   { type: String, default: 'open' }, // open | opened
  txnid:    { type: String, default: '' },
  openedAt: Date,
  result:   { type: String, default: '' },     // paid | pay failed
  notified: { type: Boolean, default: false },
}, { timestamps: true });

const EventSchema = new Schema({
  type:  { type: String, index: true },        // pay | photos_done | role
  phone: { type: String, index: true },        // 10 digits
  key:   { type: String, unique: true },       // dedupe
  data:  Schema.Types.Mixed,
  acked: { type: Boolean, default: false, index: true },
}, { timestamps: true });

module.exports = {
  WaSaleRegister: model('WaSaleRegister', RegisterSchema, 'wa_sale_register'),
  WaSalePay:      model('WaSalePay', PaySchema, 'wa_sale_pay'),
  WaSaleEvent:    model('WaSaleEvent', EventSchema, 'wa_sale_events'),
};
