

const mongoose = require('mongoose');

// City-base (PY/CH) helpers — tag each user's base on save and auto-filter
// admin list/count queries to the active city.
const { resolveBaseForSave } = require('../utils/baseFilter');
const { getScopedBase } = require('../utils/baseScope');
const cityScopePlugin = require('../utils/cityScopePlugin');

const countryCodes = [
    '+1',   // USA, Canada
    '+44',  // UK
    '+91',  // India
    '+61',  // Australia
    '+81',  // Japan
    '+49',  // Germany
    '+33',  // France
    '+34',  // Spain
    '+55',  // Brazil
    '+52',  // Mexico
    '+61',  // Australia
    '+86',  // China
    '+39',  // Italy
    '+7',   // Russia (and Kazakhstan)
    '+34',  // Spain
    '+81',  // Japan
    '+64',  // New Zealand
    '+27',  // South Africa
    '+31',  // Netherlands
    '+46',  // Sweden
    '+47',  // Norway
    '+48',  // Poland
    '+55',  // Brazil
    '+53',  // Cuba
    '+60',  // Malaysia
    '+62',  // Indonesia
    '+63',  // Philippines
    '+64',  // New Zealand
    '+66',  // Thailand
    '+72',  // Sri Lanka
    '+92',  // Pakistan
    '+94',  // Sri Lanka
    '+98',  // Iran
    '+996', // Kyrgyzstan
    '+233', // Ghana
    '+216', // Tunisia
    '+251', // Ethiopia
    '+254', // Kenya
    '+256', // Uganda
    '+263', // Zimbabwe
    '+972', // Israel
    '+971', // UAE
    '+880', // Bangladesh
    '+234', // Nigeria
    '+254', // Kenya
    '+503', // El Salvador
    '+504', // Honduras
    '+505', // Nicaragua
    '+506', // Costa Rica
    '+507', // Panama
    '+512', // Peru
    '+593', // Ecuador
    '+595', // Paraguay
    '+597', // Suriname
    '+598', // Uruguay
    '+1-246', // Barbados
    '+1-268', // Antigua and Barbuda
    '+1-345', // Cayman Islands
    '+1-441', // Bermuda
    '+1-473', // Grenada
    '+1-649', // Turks and Caicos Islands
    '+1-664', // Montserrat
    '+1-721', // Sint Maarten
    '+1-758', // Saint Lucia
    '+1-784', // Saint Vincent and the Grenadines
    '+1-787', // Puerto Rico
    '+1-939', // Puerto Rico (alternate)
    '+44-20', // London (UK)
    '+44-121', // Birmingham (UK)
    '+44-161', // Manchester (UK)
    '+44-113', // Leeds (UK)
  ];
  

  const UserLogin = new mongoose.Schema({
    phone: {
        type: String, // Changed from Number to String
        // required: true,
        match: [/^\d{10}$/, 'Phone number must be 10 digits'],
    },
    otp: {
        type: String,
        // required: true,
    },
    loginDate: {
        type: Date,
        // required: true,
        default: Date.now, // Automatically set login date if not provided
    },
    otpStatus: {
        type: String,
        // required: true,
        enum: ['pending', 'verified','unverified'],
        default: 'pending',
    },
    countryCode: {
        type: String,
        // required: true,
        enum: countryCodes,
        default: '+91',
    },
    loginMode: {
        type: String,
        enum: ['web', 'app'],
    },
    reportDate: { type: Date, default: null },
    deletedDate: { type: Date, default: null },
    deleteReason:{type:String},
    bannedDate: { type: Date, default: null },
    version: { type: String, default: null },
    staffName: { type: String, default: null },
    // remarks: { type: String, default: '' },
remarks: {
  type: String,
  enum: ['seller', 'buyer', 'visitor', 'ring', 'notinterested', 'noresponse', ''],  // Include empty string in allowed values
  default: ''
},
// What the user said they are, from the app's "Seller or Buyer?" pop-up after
// login (owner, 1 Dec 2026). Kept apart from `remarks` (which staff edit): this
// decides whether the app asks again. Choosing also sets remarks seller / buyer
// and queues the matching WhatsApp template (WhatsAppSale module).
userRole: { type: String, enum: ['seller', 'buyer', ''], default: '' },
userRoleAt: { type: Date, default: null },

        updatedBy: { type: String, default: null },

         reportedBy: { type: String, default: null },
                deletedBy: { type: String, default: null },
                bannedBy: { type: String, default: null },


unReportedBy: { type: String, default: null },
                unDeletedBy: { type: String, default: null },
                unBannedBy: { type: String, default: null },
                  unReportedDate: { type: Date },
                unDeletedDate: { type: Date},
                unBannedDate: { type: Date},


    // issueDetails: { type: String, default: null },
    bannedReason: { type: String, default: null },
     status: {
        type: String,
        enum: ['active', 'banned', 'deleted','normal','reported','unReported','unDeleted'], // Added 'active' as a default status
        default: 'active',
    },
    permanentlyLoggedOut: {
        type: Boolean,
        default: false
      },

        updateDate: {
    type: Date,
    default: Date.now,  // Add this line
  },
    phoneNumber: String,

    planName: String ,// e.g. 'FREE', 'PREMIUM'

    directVerified: {
  type: Boolean,
  default: false
},

deletedDate: { type: Date, default: null },

unverifiedBy: {
  type: String,
  default: null
},
verifiedBy: {
  type: String,
  default: null
},


  directLogout: {
    type: Boolean,
    default: false,
  },
  logoutDate: {
    type: Date,
    default: null,
  },
  loggedOutBy: {
    type: String,
    default: null,
  },
  unLoggedOutBy: {
    type: String,
    default: null,
  },
 revokedDate: {
    type: Date,
    default: null,
  },

  // Conversion Status Fields
  conversionStatus: {
    type: String,
    enum: ['pending', 'free', 'paid'],
    default: 'pending'
  },
  conversion: {
    type: Boolean,
    default: false
  },
  conversionDate: {
    type: Date,
    default: null
  },
  conversionUpdatedBy: {
    type: String,
    default: null
  },

  // ✅ City base: 'PY' = Pondicherry (default), 'CH' = Chennai. Legacy users
  // without this field are treated as 'PY' by the base filter.
  base: {
    type: String,
    enum: ['PY', 'CH'],
    default: 'PY'
  },

    }, { timestamps: true });

// City-base tagging: stamp `base` on creation (or any untagged user). A
// PY/CH-scoped admin / city app forces that city; otherwise defaults to 'PY'.
UserLogin.pre('save', function (next) {
  if (this.isNew || !this.base) {
    this.base = resolveBaseForSave(getScopedBase(), this);
  }
  next();
});

// UserLogin stores one document per login, but the admin's remark and
// conversion status describe the phone, not a single login. New login records
// copy them from the phone's earlier records (so a re-login isn't blank in the
// Login Report), and admin updates write them to every record of the phone.
// findOne is used on purpose: it is not city-scoped (see cityScopePlugin), so
// a phone keeps its classification across cities.
UserLogin.statics.getClassification = async function (phone) {
  const [remarked, converted] = await Promise.all([
    this.findOne({ phone, remarks: { $nin: ['', null] } })
      .sort({ updateDate: -1 })
      .select('remarks updatedBy updateDate')
      .lean(),
    this.findOne({ phone, conversionStatus: { $in: ['free', 'paid'] } })
      .sort({ conversionDate: -1 })
      .select('conversionStatus conversionDate conversionUpdatedBy')
      .lean(),
  ]);

  return {
    ...(remarked && {
      remarks: remarked.remarks,
      updatedBy: remarked.updatedBy,
      updateDate: remarked.updateDate,
    }),
    ...(converted && {
      conversionStatus: converted.conversionStatus,
      conversion: true,
      conversionDate: converted.conversionDate,
      conversionUpdatedBy: converted.conversionUpdatedBy,
    }),
  };
};

// Auto-filter list/count/aggregate queries to the request's active base.
UserLogin.plugin(cityScopePlugin);

module.exports = mongoose.model('UserLogin', UserLogin);
