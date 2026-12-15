// "How was the call?" answers (added 15 Dec 2026).
// Written by POST /called-experience (website DetailProperty.jsx / Details.jsx,
// app property_service.dart logCallExperience). Older answers live in the
// AddModel.calledExprience array; those are only read, never written.
const mongoose = require('mongoose');

const CALLED_REASONS = ['Already Sold', 'Wrong Information', 'Not Responding', 'Fraud', 'Duplicate Ads', 'Other'];

const CalledExperienceSchema = new mongoose.Schema(
  {
    ppcId: { type: Number, required: true, index: true },
    phoneNumber: { type: String, required: true }, // caller, as sent
    phone10: { type: String, required: true, index: true }, // caller, last 10 digits
    selectCalledReasons: { type: String, enum: CALLED_REASONS.concat(['']), default: '' },
    reasonCalled: { type: String, default: '' },
    date: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'ppc_called_experiences' }
);

// One answer per caller per property (the website shows "already shared").
CalledExperienceSchema.index({ ppcId: 1, phone10: 1 }, { unique: true });

const PpcCalledExperience =
  mongoose.models.PpcCalledExperience ||
  mongoose.model('PpcCalledExperience', CalledExperienceSchema);

module.exports = PpcCalledExperience;
module.exports.CALLED_REASONS = CALLED_REASONS;
