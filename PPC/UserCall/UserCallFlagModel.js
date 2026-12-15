// UserCall flags (added 15 Dec 2026).
//
// The "My Called List" / admin "User Call List" rows come from two EXISTING
// collections that this feature only READS:
//   * ContactLog   (written by POST /contact-send-property on every call tap)
//   * CallUserList (legacy rows written by the old POST /call-user route)
// Soft-delete / undo / permanent-delete must not write to those collections,
// so the remove state lives here instead, keyed by the source row's _id.
// Nothing is ever really deleted: "permanent delete" only hides the row.
const mongoose = require('mongoose');

const UserCallFlagSchema = new mongoose.Schema(
  {
    sourceId: { type: String, required: true, unique: true, index: true },
    source: { type: String, enum: ['contactLog', 'callUserList'], required: true },
    isDeleted: { type: Boolean, default: false },
    purged: { type: Boolean, default: false }, // admin "Permanent Delete" (hidden everywhere)
    deletedAt: { type: Date, default: null },
    restoredAt: { type: Date, default: null },
    purgedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'ppc_user_call_flags' }
);

module.exports =
  mongoose.models.PpcUserCallFlag ||
  mongoose.model('PpcUserCallFlag', UserCallFlagSchema);
