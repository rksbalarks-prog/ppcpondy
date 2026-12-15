const express = require('express');
const AddModel = require('../AddModel');
const DetailSchema = require ('./DetailModel');
const { updateSearchIndex } = require('../SendDataAdmin/DataModel');
const NotificationUser = require('../Notification/NotificationDetailModel');
const router = express.Router();
const BuyerAssistance = require("../BuyerAssistance/BuyerAssistanceModel");
const UserModel = require('../user/UserModel');
const UserViewsModel = require("../ViewsModel");
const ContactLog = require('../ContactLog'); // import this

const mongoose = require('mongoose');

// "Removed from MY list" markers for /delete-detail-property (15 Dec 2026).
// That route used to set the PROPERTY's status to "delete" (and
// /undo-delete-detail set it to "incomplete"), so one buyer removing a card
// from their own Interest / Shortlist / Contacted / Help / Sold-out / Report /
// Viewed list took the listing down for everyone. The removal is now
// remembered per person here (phone = last 10 digits), and the list routes
// whose website pages build a "Removed" tab from status === 'delete'
// (get-interest-owner, get-favorite-owner, remove-favorite-owner,
// get-contact-owner, get-help-as-owner, get-soldout-owner,
// get-reportproperty-owner) report status "delete" to that person only.
const ppcPhone10 = (phone) => String(phone == null ? '' : phone).replace(/\D/g, '').slice(-10);
const PpcDetailRemoved = mongoose.models.PpcDetailRemoved || mongoose.model(
  'PpcDetailRemoved',
  new mongoose.Schema({
    phone: { type: String, index: true },
    ppcId: { type: Number },
    removedAt: { type: Date, default: Date.now },
  }),
  'ppc_detail_removed'
);
// Set of ppcIds (Number) this person removed from their own lists.
const ppcRemovedPpcIds = async (phone) => {
  const set = new Set();
  const p10 = ppcPhone10(phone);
  if (!p10) return set;
  try {
    const rows = await PpcDetailRemoved.find({ phone: p10 }, { ppcId: 1 }).lean();
    rows.forEach((r) => { if (r.ppcId != null) set.add(Number(r.ppcId)); });
  } catch (e) {
    console.error('[detail-removed] read failed:', e.message);
  }
  return set;
};


const normalizePhoneNumber = (number) => {
    if (!number) return "";
  
    number = number.replace(/\D/g, ""); // Remove non-digits
    if (number.length === 10) return "+91" + number;
    if (number.length === 12 && number.startsWith("91")) return "+" + number;
    if (number.length === 13 && number.startsWith("+91")) return number;
  
    return number; // fallback
  };
  

router.post("/send-interests", async (req, res) => {
    const { phoneNumber, ppcId } = req.body;

    try {
        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found" });
        }

        const isAlreadyInterested = property.interestRequests.some(
            (request) => request.phoneNumber === phoneNumber
        );

        if (isAlreadyInterested) {
            return res.status(400).json({
                message: "You have already shown interest in this property.",
                status: "alreadySaved",
                alreadySaved: property.interestRequests.map(req => req.phoneNumber),
            });
        }

        const updatedProperty = await AddModel.findOneAndUpdate(
            { ppcId },
            {
                $push: { interestRequests: { phoneNumber, createdAt: new Date() } },
                $set: { updatedAt: new Date() }
            },
            { new: true }
        );

        // ✅ Save notification with error handling
        try {
            const notification = await NotificationUser.create({
                recipientPhoneNumber: updatedProperty.phoneNumber,
                senderPhoneNumber: phoneNumber,
                ppcId,
                message: `One interest has been recorded! Interest sent by user ${phoneNumber}.`,
                createdAt: new Date()
            });
        } catch (notifErr) {
        }

        return res.status(200).json({
            message: "Your interest has been recorded!",
            status: "sendInterest",
            ppcId:updatedProperty.ppcId,
            postedUserPhoneNumber: updatedProperty.phoneNumber,
            ownerName: updatedProperty.ownerName,
            propertyMode: updatedProperty.propertyMode,
            propertyType: updatedProperty.propertyType,
            price: updatedProperty.price,
            area: updatedProperty.area,
            city: updatedProperty.city,
            createdAt: updatedProperty.createdAt,
            updatedAt: updatedProperty.updatedAt,
            alreadySaved: updatedProperty.interestRequests.map(req => req.phoneNumber),
            views: updatedProperty.views,
            photos: updatedProperty.photos || []
        });

    } catch (error) {
        return res.status(500).json({
            message: "Internal Server Error",
            error: error.message
        });
    }
});


router.get("/total-interest-count", async (req, res) => {
    try {
        // Aggregate all properties and sum the length of interestRequests arrays
        const properties = await AddModel.find({});

        // Calculate the total number of interest requests
        const totalInterestCount = properties.reduce((total, property) => {
            return total + property.interestRequests.length;
        }, 0);

        return res.status(200).json({
            message: "Total interest count fetched successfully",
            totalInterestCount
        });
    } catch (error) {
        return res.status(500).json({
            message: "Server Error",
            error: error.message
        });
    }
});


router.get("/get-user-notifications", async (req, res) => {
    let { phoneNumber } = req.query;
  
    if (!phoneNumber) {
      return res.status(400).json({ message: "Phone number is required" });
    }
  
    phoneNumber = phoneNumber.replace(/\D/g, ""); // Remove non-digits
  
    const variants = [
      "+91" + phoneNumber.slice(-10),
      "91" + phoneNumber.slice(-10),
      phoneNumber.slice(-10)
    ];
  
  
    try {
      const notifications = await NotificationUser.find({
        recipientPhoneNumber: { $in: variants }
      }).sort({ createdAt: -1 });
  
      return res.status(200).json({
        message: "Notifications fetched successfully",
        notifications
      });
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });

  router.get("/get-unread-notifications", async (req, res) => {
    let { phoneNumber } = req.query;
  
    if (!phoneNumber) {
      return res.status(400).json({ message: "Phone number is required" });
    }
  
    phoneNumber = phoneNumber.replace(/\D/g, "");
  
    const variants = [
      "+91" + phoneNumber.slice(-10),
      "91" + phoneNumber.slice(-10),
      phoneNumber.slice(-10)
    ];
  
    try {
      const notifications = await NotificationUser.find({
        recipientPhoneNumber: { $in: variants },
        isRead: false
      }).sort({ createdAt: -1 });
  
      return res.status(200).json({
        message: "Unread notifications fetched successfully",
        notifications
      });
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });
  

  router.get("/get-read-notifications", async (req, res) => {
    let { phoneNumber } = req.query;
  
    if (!phoneNumber) {
      return res.status(400).json({ message: "Phone number is required" });
    }
  
    phoneNumber = phoneNumber.replace(/\D/g, "");
  
    const variants = [
      "+91" + phoneNumber.slice(-10),
      "91" + phoneNumber.slice(-10),
      phoneNumber.slice(-10)
    ];
  
    try {
      const notifications = await NotificationUser.find({
        recipientPhoneNumber: { $in: variants },
        isRead: true
      }).sort({ createdAt: -1 });
  
      return res.status(200).json({
        message: "Read notifications fetched successfully",
        notifications
      });
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });

  
  router.get("/get-all-notifications", async (req, res) => {
    try {
      const notifications = await NotificationUser.find({}).sort({ createdAt: -1 });
  
      return res.status(200).json({
        message: "All notifications fetched successfully",
        notifications
      });
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });

  router.get("/get-all-notifications-read", async (req, res) => {
    const { isRead } = req.query;  // Optional query parameter to filter by read/unread
    
    const query = isRead !== undefined ? { isRead: isRead === 'true' } : {};
  
    try {
      const notifications = await NotificationUser.find(query).sort({ createdAt: -1 });
  
      return res.status(200).json({
        message: "Notifications fetched successfully",
        notifications
      });
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });
  
  

  
  router.put("/mark-notifications-read", async (req, res) => {
    let { phoneNumber } = req.body;
  
    if (!phoneNumber) {
      return res.status(400).json({ message: "Phone number is required" });
    }
  
    phoneNumber = phoneNumber.replace(/\D/g, "");
  
    const variants = [
      "+91" + phoneNumber.slice(-10),
      "91" + phoneNumber.slice(-10),
      phoneNumber.slice(-10),
    ];
  
    try {
      const result = await NotificationUser.updateMany(
        {
          recipientPhoneNumber: { $in: variants },
          isRead: false,
        },
        { $set: { isRead: true } }
      );
  
      return res.status(200).json({
        message: "Notifications marked as read",
        modifiedCount: result.modifiedCount,
      });
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });
  
  router.put('/mark-single-notification-read/:id', async (req, res) => {
    try {
      const { id } = req.params;
      await NotificationUser.findByIdAndUpdate(id, { isRead: true });
      res.status(200).json({ message: "Notification marked as read." });
    } catch (err) {
      res.status(500).json({ message: "Error marking notification as read." });
    }
  });
  

  
  // DELETE /delete-notification/:id
router.delete('/delete-notification/:id', async (req, res) => {
    try {
      const { id } = req.params;
  
      // Validate MongoDB ObjectId
   
      const deletedNotification = await NotificationUser.findByIdAndDelete(id);
  
      if (!deletedNotification) {
        return res.status(404).json({ message: "Notification not found." });
      }
  
      res.status(200).json({ message: "Notification deleted successfully." });
    } catch (error) {
      res.status(500).json({ message: "Error deleting notification.", error: error.message });
    }
  });
  

  // DELETE /delete-notification-by-time
router.delete('/delete-notification-by-time', async (req, res) => {
    try {
      const { createdAt } = req.body;
  
      if (!createdAt) {
        return res.status(400).json({ message: "createdAt timestamp is required." });
      }
  
      // Scope to the caller's own notifications when a phone is sent (body or
      // query: phoneNumber / recipientPhoneNumber). Callers that send no phone
      // (website Notification.jsx and the app today) keep the old behaviour:
      // first notification with that timestamp, whoever it belongs to.
      const filter = { createdAt: new Date(createdAt) };
      const body = req.body || {};
      const query = req.query || {};
      const rawPhone = [body.phoneNumber, body.recipientPhoneNumber, query.phoneNumber, query.recipientPhoneNumber]
        .find((v) => v !== undefined && v !== null && String(v).trim() !== '');
      if (rawPhone !== undefined) {
        const raw = String(rawPhone).trim();
        const digits = raw.replace(/\D/g, '');
        const variants = new Set([raw]);
        if (digits) {
          const last10 = digits.slice(-10);
          [digits, last10, '+91' + last10, '91' + last10].forEach((v) => variants.add(v));
        }
        filter.recipientPhoneNumber = { $in: Array.from(variants) };
      }

      const deletedNotification = await NotificationUser.findOneAndDelete(filter);
  
      if (!deletedNotification) {
        return res.status(404).json({ message: "Notification not found with the given timestamp." });
      }
  
      res.status(200).json({ message: "Notification deleted successfully." });
    } catch (error) {
      res.status(500).json({ message: "Error deleting notification.", error: error.message });
    }
  });
  

router.get("/notification-unread-count", async (req, res) => {
    let { phoneNumber } = req.query;
  
    if (!phoneNumber) {
      return res.status(400).json({ message: "Phone number is required" });
    }
  
    phoneNumber = phoneNumber.replace(/\D/g, "");
  
    const variants = [
      "+91" + phoneNumber.slice(-10),
      "91" + phoneNumber.slice(-10),
      phoneNumber.slice(-10)
    ];
  
    try {
      const unreadNotifications = await NotificationUser.find({
        recipientPhoneNumber: { $in: variants },
        isRead: false,
      });
  
      // Deduplicate by ppcId + message
      const uniqueMap = new Map();
      unreadNotifications.forEach((n) => {
        const key = `${n.ppcId}_${n.message}`;
        if (!uniqueMap.has(key)) uniqueMap.set(key, n);
      });
  
      return res.status(200).json({
        message: "Unique unread notification count fetched successfully",
        count: uniqueMap.size,
      });
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });
  



router.get('/get-interest-owner', async (req, res) => {
    try {
        const { phoneNumber } = req.query;  // Extract phoneNumber from query parameters
        
        if (!phoneNumber) {
            return res.status(400).json({ message: 'Phone number is required.' });
        }

        // Fetch properties where the phone number is included in the interestRequests
        const propertiesWithInterestRequests = await AddModel.find({
            'interestRequests.phoneNumber': phoneNumber
        });

        if (propertiesWithInterestRequests.length === 0) {
            return res.status(404).json({ message: 'No properties found for this phone number.' });
        }

        // Map through the properties to get the relevant data
        const removedByMe = await ppcRemovedPpcIds(phoneNumber); // cards this person removed from their own list
        const interestRequestsData = propertiesWithInterestRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber,  // Property owner's phone number
            interestedUserPhoneNumbers: property.interestRequests ? 
                property.interestRequests.map(request => request.phoneNumber) : [],  // Collecting the phone numbers of users who showed interest
                views: property.views || 0,
                propertyMode:property.propertyMode,
                propertyType:property.propertyType,
                area:property.area,
                city:property.city,
                totalArea:property.totalArea,
                areaUnit:property.areaUnit,
                length:property.length,
                bedrooms:property.bedrooms,
                postedBy:property.postedBy,
                createdAt:property.createdAt,
                updatedAt:property.updatedAt,
                price:property.price,
            status: removedByMe.has(Number(property.ppcId)) ? 'delete' : property.status, // see PpcDetailRemoved
            photos: property.photos || []               
        }));

        return res.status(200).json({ message: 'Interest requests fetched successfully', interestRequestsData });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});



// ✅ Get interested buyers for properties posted by a specific user
router.get("/get-interest-buyers", async (req, res) => {
    try {
      let { postedPhoneNumber } = req.query;
  
      if (!postedPhoneNumber) {
        return res.status(400).json({ message: "Posted user phone number is required." });
      }
  
      // Normalize phone number format (removes non-numeric characters)
      postedPhoneNumber = postedPhoneNumber.replace(/\D/g, "");
      if (postedPhoneNumber.startsWith("91") && postedPhoneNumber.length === 12) {
        postedPhoneNumber = postedPhoneNumber.slice(2);
      }
  
      // Find properties posted by the owner
      const propertiesByOwner = await AddModel.find({
        $or: [
          { phoneNumber: postedPhoneNumber },
          { phoneNumber: `+91${postedPhoneNumber}` },
          { phoneNumber: `91${postedPhoneNumber}` }
        ]
      });
  
      if (!propertiesByOwner.length) {
        return res.status(404).json({ message: "No properties found for this owner." });
      }
  
      // Extract only properties with interested buyers
      const propertiesWithInterest = propertiesByOwner
        .filter(property => property.interestRequests?.length > 0)
        .map(property => ({
          ppcId: property.ppcId,
          _id: property._id,
          status: property.status,
          views: property.views || 0,
          propertyMode:property.propertyMode,
          propertyType:property.propertyType,
          area:property.area,
          city:property.city,
          createdAt:property.createdAt,
          updatedAt:property.updatedAt,
          price:property.price,
          photos: property.photos || [],
          postedUserPhoneNumber: property.phoneNumber,
          propertyDetails: property.propertyDetails || {},
          interestedUsers: property.interestRequests.map(req => req.phoneNumber),
        }));
  
      if (!propertiesWithInterest.length) {
        return res.status(404).json({ message: "No interested buyers found for this owner." });
      }
  
      return res.status(200).json({ message: "Properties with interested buyers", propertiesData: propertiesWithInterest });
  
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });
  
  // ✅ Delete property or remove interest based on ppcId and phoneNumber
  router.post("/delete-details-property", async (req, res) => {
    const { ppcId, phoneNumber } = req.body;
  
    try {
      // Find the property by its ppcId
      const property = await AddModel.findOne({ ppcId });
  
      if (!property) {
        return res.status(404).json({ message: "Property not found." });
      }
  
      // Check if the user's phone number exists in the interestRequests array
      const userInterestIndex = property.interestRequests.findIndex(request => request.phoneNumber === phoneNumber);
      
      if (userInterestIndex !== -1) {
        // If user exists, remove their interest
        property.interestRequests.splice(userInterestIndex, 1);
      }
  
      // If there are no more interested users, mark the property as 'deleted'
      if (property.interestRequests.length === 0) {
        property.status = "delete";
      }
  
      await property.save();
  
      return res.status(200).json({ message: "Property status updated successfully.", property });
  
    } catch (error) {
      return res.status(500).json({ message: "Error removing property.", error: error.message });
    }
  });

router.get('/get-all-sendinterest', async (req, res) => {
    try {
        // Fetch all properties where interest requests exist
        const interestedProperties = await AddModel.find({ interestRequests: { $exists: true, $ne: [] } });

        // If no interested properties are found
        if (interestedProperties.length === 0) {
            return res.status(404).json({ message: 'No interest requests found.' });
        }

        // Extracting interest request details
        const interestRequestsData = interestedProperties.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            interestedUserPhoneNumbers: property.interestRequests.map(request => request.phoneNumber),
            propertyMode: property.propertyMode, // Rent/Sale
            propertyType: property.propertyType, // House/Apartment
            price: property.price, // Property price
            area: property.area,
            ownerName: property.ownerName || 'Unknown', // Fallback if owner name is missing
            views: property.views || 0, // Default views to 0 if missing
            createdAt: property.createdAt,
            updatedAt: property.updatedAt
        }));

        const propertiesData = interestedProperties.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            propertyDetails: property.propertyDetails || 'No details available', // Fallback value
            interestedUsers: property.interestRequests.map(request => request.phoneNumber),
            views: property.views || 0,
            views: property.views || 0,
            propertyMode:property.propertyMode,
            propertyType:property.propertyType,
            area:property.area,
            city:property.city,
            createdAt:property.createdAt,
            updatedAt:property.updatedAt,
            price:property.price,
            status: property.status  ,
            photos: property.photos || [],  
        }));

        return res.status(200).json({
            message: 'Interest request data fetched successfully',
            interestRequestsData,
            propertiesData
        });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


// Delete property by PPC ID
router.delete('/delete-interest/:ppcId', async (req, res) => {
    try {
        const { ppcId } = req.params;  // Extract PPC ID from URL params

        // Find and delete the property with the given PPC ID
        const deletedProperty = await AddModel.findOneAndDelete({ ppcId });

        if (!deletedProperty) {
            return res.status(404).json({ message: 'Property not found.' });
        }

        return res.status(200).json({ message: 'Property deleted successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


router.get('/get-all-owners-and-buyers', async (req, res) => {
    try {
        // Fetch all properties from the database
        const allProperties = await AddModel.find({});

        // If no properties are found
        if (allProperties.length === 0) {
            return res.status(404).json({ message: 'No properties found.' });
        }

        // Extract owners' and buyers' data separately
        const owners = allProperties.map(property => ({
            ppcId: property.ppcId,
            status: property.status  ,
            photos: property.photos || [],            
            ownerPhoneNumber: property.phoneNumber,  // Property owner's phone number
            views: property.views || 0,
            propertyMode:property.propertyMode,
            propertyType:property.propertyType,
            area:property.area,
            city:property.city,
            createdAt:property.createdAt,
            updatedAt:property.updatedAt,
            price:property.price,
            propertyDetails: property.propertyDetails  // Additional property details
        }));

        const buyers = [];

        allProperties.forEach(property => {
            if (property.interestRequests && property.interestRequests.length > 0) {
                property.interestRequests.forEach(request => {
                    buyers.push({
                        interestedUserPhoneNumber: request.phoneNumber,
                        interestedInPpcId: property.ppcId,
                        interestedInOwnerPhoneNumber: property.phoneNumber,
                        views: property.views || 0,
            propertyMode:property.propertyMode,
            propertyType:property.propertyType,
            area:property.area,
            city:property.city,
            createdAt:property.createdAt,
            updatedAt:property.updatedAt,
            price:property.price,
                        views: property.views || 0,  // Default to 0 if undefined
                        createdAt: property.createdAt,
                        updatedAt: property.updatedAt,
                        status: property.status  ,
                        photos: property.photos || [],  
                    });
                });
            }
        });

        return res.status(200).json({ message: 'Owners and Buyers fetched successfully', owners, buyers });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});




  router.get('/total-help-request-count', async (req, res) => {
    try {
      const result = await AddModel.aggregate([
        {
          $project: {
            helpRequestCount: { $size: { $ifNull: ["$helpRequests", []] } }
          }
        },
        {
          $group: {
            _id: null,
            totalHelpRequests: { $sum: "$helpRequestCount" }
          }
        }
      ]);
  
      const totalHelpRequests = result[0]?.totalHelpRequests || 0;
  
      res.status(200).json({ totalHelpRequests });
    } catch (error) {
      res.status(500).json({
        message: 'Failed to get total help request count',
        error: error.message
      });
    }
  });
  


router.post('/need-help', async (req, res) => {
  const { phoneNumber, ppcId, selectHelpReason, comment } = req.body;

  // Enum check for help reasons
  const allowedHelpReasons = [
    'Help Me to Buy this Property',
    'Book for Property Visit',
    'Loan Help',
    'Property Valuation',
    'Document Verification',
    'Property Surveying',
    'EC',
    'Patta Name Change',
    'Registration Help',
    'Others'
  ];

  if (!allowedHelpReasons.includes(selectHelpReason)) {
    return res.status(400).json({
      message: `Invalid help reason. Must be one of: ${allowedHelpReasons.join(', ')}.`
    });
  }

  try {
    const property = await AddModel.findOne({ ppcId });

    if (!property) {
      return res.status(404).json({ message: 'Property not found' });
    }

    const isAlreadyHelped = property.helpRequests?.some(
      (req) => req.phoneNumber === phoneNumber && req.selectHelpReason === selectHelpReason
    );

    if (isAlreadyHelped) {
      return res.status(400).json({
        message: "You have already submitted this help request for this property.",
        status: "alreadyRequested",
        alreadyHelpedNumbers: property.helpRequests.map((r) => ({
          phoneNumber: r.phoneNumber,
          selectHelpReason: r.selectHelpReason
        })),
      });
    }

    const updatedProperty = await AddModel.findOneAndUpdate(
      { ppcId },
      {
        $push: {
          helpRequests: {
            phoneNumber,
            selectHelpReason,
            comment,
            requestedAt: new Date()
          }
        },
        $set: { updatedAt: new Date() }
      },
      { new: true, runValidators: true }
    );

    try {
      await NotificationUser.create({
        recipientPhoneNumber: updatedProperty.phoneNumber,
        senderPhoneNumber: phoneNumber,
        ppcId,
        message: `User ${phoneNumber} requested help: "${selectHelpReason}"`,
        createdAt: new Date()
      });
    } catch (notifErr) {
    }

    return res.status(200).json({
      message: 'Your help request has been recorded!',
      status: 'needHelp',
      postedUserPhoneNumber: updatedProperty.phoneNumber,
      ownerName: updatedProperty.ownerName,
      propertyMode: updatedProperty.propertyMode,
      propertyType: updatedProperty.propertyType,
      price: updatedProperty.price,
      area: updatedProperty.area,
      city: updatedProperty.city,
      createdAt: updatedProperty.createdAt,
      updatedAt: updatedProperty.updatedAt,
      views: updatedProperty.views,
      status: updatedProperty.status,
      photos: updatedProperty.photos || [],
      helpRequests: updatedProperty.helpRequests.map(r => ({
        phoneNumber: r.phoneNumber,
        selectHelpReason: r.selectHelpReason,
        comment: r.comment,
        requestedAt: r.requestedAt
      }))
    });

  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: error.message });
    }
    return res.status(500).json({
      message: 'Internal Server Error',
      error: error.message
    });
  }
});

router.get('/get-help-requests', async (req, res) => {
  try {
    const properties = await AddModel.find({ "helpRequests.0": { $exists: true } }); // Only fetch properties with helpRequests

    const helpRequests = [];

    properties.forEach(property => {
      property.helpRequests.forEach(request => {
        helpRequests.push({
          ppcId: property.ppcId,
          ownerName: property.ownerName,
          ownerPhoneNumber: property.phoneNumber,
          propertyMode: property.propertyMode,
          propertyType: property.propertyType,
          price: property.price,
          area: property.area,
          city: property.city,
          state: property.state,
          createdAt: property.createdAt,
          updatedAt: property.updatedAt,
          phoneNumber: request.phoneNumber,
          selectHelpReason: request.selectHelpReason,
          comment: request.comment,
          requestedAt: request.requestedAt
        });
      });
    });

    return res.status(200).json({
      message: 'Help request data fetched successfully',
      data: helpRequests
    });

  } catch (error) {
    return res.status(500).json({
      message: 'Internal Server Error',
      error: error.message
    });
  }
});

  

router.get('/get-help-as-buyer', async (req, res) => {
    try {
        let { postedPhoneNumber } = req.query;

        if (!postedPhoneNumber) {
            return res.status(400).json({ message: 'Posted user phone number is required.' });
        }

        // Normalize phone number format
        postedPhoneNumber = postedPhoneNumber.replace(/\D/g, '');
        if (postedPhoneNumber.startsWith('91') && postedPhoneNumber.length === 12) {
            postedPhoneNumber = postedPhoneNumber.slice(2);
        }

        // Fetch properties where phone number matches AND helpRequests is not empty
        const propertiesWithBuyerHelpRequests = await AddModel.find({
            $and: [
                {
                    $or: [
                        { phoneNumber: postedPhoneNumber },
                        { phoneNumber: `+91${postedPhoneNumber}` },
                        { phoneNumber: `91${postedPhoneNumber}` }
                    ]
                },
                { helpRequests: { $exists: true, $ne: [] } }
            ]
        });

        if (propertiesWithBuyerHelpRequests.length === 0) {
            return res.status(404).json({ message: 'No buyer help requests found for this user.' });
        }

        // Format response
        const helpRequestsData = propertiesWithBuyerHelpRequests.map(property => ({
            ppcId: property.ppcId,
            status: property.status,
            views: property.views || 0,
            propertyMode: property.propertyMode,
            propertyType: property.propertyType,
            area: property.area,
            city: property.city,
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            price: property.price,
            photos: property.photos || [],
            postedUserPhoneNumber: property.phoneNumber,
            propertyDetails: property.propertyDetails || {},
            helpRequestersPhoneNumbers: (property.helpRequests || [])
                .filter(req => req.phoneNumber)
                .map(req => req.phoneNumber)
        }));

        return res.status(200).json({
            message: 'Buyer help requests fetched successfully.',
            helpRequestsData
        });

    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


const normalizePhoneFormats = (phone) => {
    const clean = phone.replace(/\D/g, ""); // remove non-digits
    return [clean, `+91${clean}`, `91${clean}`];
  };
  
  router.get('/get-help-as-owner', async (req, res) => {
      const { phoneNumber } = req.query;
  
      if (!phoneNumber) {
          return res.status(400).json({ message: 'Phone number is required.' });
      }
  
      const variants = normalizePhoneFormats(phoneNumber);
  
      try {
          // Match any variant of phone number inside helpRequests
          const propertiesWithHelpRequests = await AddModel.find({
              'helpRequests.phoneNumber': { $in: variants }
          });
  
          if (propertiesWithHelpRequests.length === 0) {
              return res.status(404).json({ message: 'No properties found with help requests for this phone number.' });
          }
  
          const removedByMe = await ppcRemovedPpcIds(phoneNumber); // cards this person removed from their own list
          const helpRequestsData = propertiesWithHelpRequests.map(property => ({
              ppcId: property.ppcId,
              status: removedByMe.has(Number(property.ppcId)) ? 'delete' : property.status, // see PpcDetailRemoved
              photos: property.photos || [],
              postedUserPhoneNumber: property.phoneNumber,
              ownerName: property.ownerName,
              views: property.views || 0,
              propertyMode: property.propertyMode,
              propertyType: property.propertyType,
              area: property.area,
              city: property.city,
              createdAt: property.createdAt,
              updatedAt: property.updatedAt,
              price: property.price,
              helpRequestedUserPhoneNumbers: property.helpRequests?.map(req => req.phoneNumber) || [],
          }));
  
          return res.status(200).json({ 
              message: 'Help requests fetched successfully', 
              helpRequestsData 
          });
      } catch (error) {
          return res.status(500).json({ message: 'Internal Server Error', error: error.message });
      }
  });
  

router.get('/get-all-help-requests', async (req, res) => {
    try {
        // Fetch all properties where help requests exist
        const propertiesWithHelpRequests = await AddModel.find({ helpRequests: { $exists: true, $ne: [] } });

        // If no help request properties are found
        if (propertiesWithHelpRequests.length === 0) {
            return res.status(404).json({ message: 'No help requests found.' });
        }

        // Extracting help request details for owners
        const helpRequestsData = propertiesWithHelpRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            helpRequestedUserPhoneNumbers: property.helpRequests.map(request => request.phoneNumber),
            propertyMode: property.propertyMode, // Rent/Sale
            propertyType: property.propertyType, // House/Apartment
            price: property.price, // Property price
            area: property.area,
            ownerName: property.ownerName || 'Unknown', // Fallback if owner name is missing
            views: property.views || 0, // Default views to 0 if missing
            views: property.views || 0,
            propertyMode:property.propertyMode,
            propertyType:property.propertyType,
            area:property.area,
            city:property.city,
            createdAt:property.createdAt,
            updatedAt:property.updatedAt,
            price:property.price,
            status: property.status  ,
            photos: property.photos || [],  
        }));

        // Extracting help request details for buyers
        const propertiesData = propertiesWithHelpRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            propertyDetails: property.propertyDetails || 'No details available', // Fallback value
            helpRequesters: property.helpRequests.map(request => request.phoneNumber),
            views: property.views || 0,
            views: property.views || 0,
            propertyMode:property.propertyMode,
            propertyType:property.propertyType,
            area:property.area,
            city:property.city,
            createdAt:property.createdAt,
            updatedAt:property.updatedAt,
            price:property.price,
            status: property.status  ,
            photos: property.photos || [],  
        }));

        return res.status(200).json({
            message: 'Help request data fetched successfully',
            helpRequestsData,
            propertiesData
        });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});



// Delete a help request for a specific property (ppcId)
router.delete('/delete-help/:ppcId', async (req, res) => {
    try {
        const { ppcId } = req.params;  // Extract PPC ID from URL params

        // Update the property by pulling out the helpRequests entry
        const updatedProperty = await AddModel.findOneAndUpdate(
            { ppcId },
            { $pull: { helpRequests: { phoneNumber: { $exists: true } } } },
            { new: true }
        );

        if (!updatedProperty) {
            return res.status(404).json({ message: 'Property not found or no help request to delete.' });
        }

        return res.status(200).json({ message: 'Help request removed successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});




// Hard-delete a single help request (by requester phone) for the admin table.
// Atomic $pull avoids re-validating the whole document (which the save()-based
// /help/delete endpoint does — that one is the soft-delete/undo flow for the user app).
router.delete('/delete-helprequest/:ppcId/:phoneNumber', async (req, res) => {
    try {
        const { ppcId, phoneNumber } = req.params;

        const updatedProperty = await AddModel.findOneAndUpdate(
            { ppcId },
            { $pull: { helpRequests: { phoneNumber } } },
            { new: true }
        );

        if (!updatedProperty) {
            return res.status(404).json({ message: 'Property not found or no help request to delete.' });
        }

        return res.status(200).json({ message: 'Help request removed successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


function getLast10Digits(phone) {
  if (!phone) return null;
  const digitsOnly = phone.replace(/\D/g, '');
  return digitsOnly.slice(-10);
}

function isToday(someDate) {
  const today = new Date();
  const date = new Date(someDate);
  return date.getDate() === today.getDate() &&
         date.getMonth() === today.getMonth() &&
         date.getFullYear() === today.getFullYear();
}



// router.post('/contact-send-property', async (req, res) => {
//   try {
//     const { phoneNumber, ppcId } = req.body;

//     if (!phoneNumber || !ppcId) {
//       return res.status(400).json({ success: false, message: 'Phone number and PPC ID required' });
//     }

//     const cleanedPhone = getLast10Digits(phoneNumber);
//     const today = new Date();

//     // Step 1: Enforce daily contact limit per user
//     let userView = await UserModel.findOne({ phoneNumber: cleanedPhone });

//     if (userView) {
//       if (!isToday(userView.lastViewDate)) {
//         userView.dailyViewsCount = 0; // reset daily count if new day
//         userView.lastViewDate = today;
//       }
//       if (userView.dailyViewsCount >= 30) {
//         return res.status(429).json({ success: false, message: "Daily contact limit reached" });
//       }
//       userView.dailyViewsCount += 1;
//     } else {
//       userView = new UserModel({
//         phoneNumber: cleanedPhone,
//         dailyViewsCount: 1,
//         lastViewDate: today,
//       });
//     }

//     await userView.save();

//     // Step 2: Find property by ppcId
//     const property = await AddModel.findOne({ ppcId });

//     if (!property) {
//       return res.status(404).json({ success: false, message: 'Property not found' });
//     }

//     // Step 3: Update property contactRequests, views, status, updatedAt
//     if (!Array.isArray(property.contactRequests)) {
//       property.contactRequests = [];
//     }

//     property.contactRequests.push({
//       phoneNumber: cleanedPhone,
//       createdAt: today,
//     });

//     property.views = (property.views || 0) + 1;
//     property.status = 'contact send';
//     property.updatedAt = today;

//     await property.save();

//     // Step 4: Send notification to property owner
//     try {
//       await NotificationUser.create({
//         recipientPhoneNumber: property.phoneNumber,
//         senderPhoneNumber: cleanedPhone,
//         ppcId,
//         message: `User ${cleanedPhone} requested contact for your property.`,
//         createdAt: today,
//       });
//     } catch (notifErr) {
//       console.error("Notification error:", notifErr);
//     }

//     // Step 5: Prepare response with contact info
//     const assignedPhoneNumber = property.assignedPhoneNumber || null;
//     const postedUserPhoneNumber = property.phoneNumber;
//     const setPpcId = Boolean(assignedPhoneNumber);

//     return res.status(200).json({
//       success: true,
//       message: "Contact request sent!",
//       setPpcId,
//       assignedPhoneNumber,
//       postedUserPhoneNumber,
//       views: property.views,
//       contactRequests: property.contactRequests,
//       createdAt: property.createdAt,
//       updatedAt: property.updatedAt,
//     });

//   } catch (error) {
//     console.error("Contact API error:", error);
//     return res.status(500).json({ success: false, message: "Server Error", error: error.message });
//   }
// });


// routes/contact.js
router.get('/get-contact-logs', async (req, res) => {
  try {
    const logs = await ContactLog.find().sort({ contactedAt: -1 }); // latest first
    res.status(200).json({ success: true, data: logs });
  } catch (err) {
    console.error('Fetch logs error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});



// routes/contact.js or similar
// router.post('/contact-send-property', async (req, res) => {
//   try {
//     const { userPhone, postedUserPhone, ppcId } = req.body;

//     if (!userPhone || !postedUserPhone || !ppcId) {
//       return res.status(400).json({ success: false, message: 'Missing fields' });
//     }

//     const newContact = new ContactLog({
//       userPhone,
//       postedUserPhone,
//       ppcId,
//       status: 'contactSend', // default status
//     });

//     await newContact.save();

//     res.status(200).json({ success: true, message: 'Contact log saved', data: newContact });
//   } catch (error) {
//     console.error('Contact API error:', error);
//     res.status(500).json({ success: false, message: 'Server error' });
//   }
// });



router.post('/contact-send-property', async (req, res) => {
  try {
    const { userPhone, postedUserPhone, ppcId } = req.body;

    if (!userPhone || !postedUserPhone || !ppcId) {
      return res.status(400).json({ success: false, message: 'Missing fields' });
    }

    // Save contact log
    const newContact = new ContactLog({
      userPhone,
      postedUserPhone,
      ppcId,
      status: 'contactSend', // default status
    });

    await newContact.save();

    // Find property to validate ppcId
    const property = await AddModel.findOne({ ppcId });
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const today = new Date();

    // Create notification
  await NotificationUser.create({
  recipientPhoneNumber: userPhone,             // 👈 user gets notified
  senderPhoneNumber: postedUserPhone,          // 👈 owner is sender
  ppcId,
  message: `Your contact has been sent to the property owner.`,
  createdAt: today,
});


    res.status(200).json({
      success: true,
      message: 'Contact log and notification saved',
      data: newContact,
    });
  } catch (error) {
    console.error('Contact-send-property API error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});







router.get('/contact-send-property/:userPhone', async (req, res) => {
  try {
    const { userPhone } = req.params;

    if (!userPhone) {
      return res.status(400).json({ success: false, message: 'Missing userPhone' });
    }

    // Fetch the most recent contact entry for the user
    const lastContact = await ContactLog.findOne({ userPhone })
      .sort({ createdAt: -1 }) // newest first
      .limit(1);

    if (!lastContact) {
      return res.status(404).json({ success: false, message: 'No contact found' });
    }

    res.status(200).json({
      success: true,
      data: lastContact,
    });
  } catch (error) {
    console.error('Fetch last contact-send-property error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});




router.get('/contact-log', async (req, res) => {
  try {
    const { ppcId, userPhone } = req.query;

    if (!ppcId || !userPhone) {
      return res.status(400).json({ 
        success: false, 
        message: 'PPC ID and user phone number are required' 
      });
    }

    // Find the most recent contact log for this property and user
    const log = await ContactLog.findOne({ 
      ppcId: Number(ppcId),
      userPhone: getLast10Digits(userPhone)
    }).sort({ contactedAt: -1 }); // Get most recent first

    if (!log) {
      return res.status(404).json({ 
        success: false, 
        message: 'No contact log found' 
      });
    }

    res.status(200).json({
      success: true,
      log: {
        ppcId: log.ppcId,
        userPhone: log.userPhone,
        postedUserPhone: log.postedUserPhone,
        contactedAt: log.contactedAt
      }
    });

  } catch (error) {
    console.error("Contact log fetch error:", error);
    res.status(500).json({ 
      success: false, 
      message: "Server error fetching contact log",
      error: error.message 
    });
  }
});


// GET all contact logs
router.get('/get-all-contact-logs', async (req, res) => {
  try {
    const logs = await ContactLog.find({})
      .sort({ contactedAt: -1 }); // Optional: sort from newest to oldest

    if (!logs || logs.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No contact logs found'
      });
    }

    res.status(200).json({
      success: true,
      message: 'All contact logs fetched successfully',
      data: logs,
    });
  } catch (error) {
    console.error("Error fetching contact logs:", error);
    res.status(500).json({
      success: false,
      message: 'Server error fetching contact logs',
      error: error.message,
    });
  }
});






router.get('/get-contact-sent-properties/:phoneNumber', async (req, res) => {
  try {
    const phone = getLast10Digits(req.params.phoneNumber);

    // Get all contact logs for this user
    const logs = await ContactLog.find({ userPhone: phone }).sort({ contactedAt: -1 });

    if (!logs.length) {
      return res.status(200).json({ success: true, message: 'No contacted properties', properties: [] });
    }

    // Extract all PPC IDs
    const ppcIds = logs.map(log => log.ppcId);

    // Get all matching property details
    const properties = await AddModel.find({ ppcId: { $in: ppcIds } });

    // Merge logs and property info
    const merged = logs.map(log => {
      const matched = properties.find(p => p.ppcId === log.ppcId);
      return {
        ppcId: log.ppcId,
        contactedAt: log.contactedAt,
        postedUserPhone: log.postedUserPhone, // ✅ this is what you want
        property: matched || null,
      };
    });

    return res.status(200).json({
      success: true,
      message: 'Contacted properties fetched',
      count: merged.length,
      properties: merged,
    });

  } catch (err) {
    console.error('Fetch contact logs error:', err);
    return res.status(500).json({ success: false, message: 'Server error', error: err.message });
  }
});


router.get('/get-users-received-contacted/:postedUserPhone', async (req, res) => {
  try {
    const postedPhone = getLast10Digits(req.params.postedUserPhone);

    // Find all contact logs where this user is the posted property owner
    const logs = await ContactLog.find({ postedUserPhone: postedPhone }).sort({ contactedAt: -1 });

    if (!logs.length) {
      return res.status(200).json({
        success: true,
        message: 'No users have received contacted your properties yet',
        users: []
      });
    }

    // Return minimal contact info
    const users = logs.map(log => ({
      ppcId: log.ppcId,
      userPhone: log.userPhone,
      contactedAt: log.contactedAt
    }));

    return res.status(200).json({
      success: true,
      message: 'Received contacted your properties',
      users
    });

  } catch (err) {
    console.error('Error in fetching contacted users:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: err.message
    });
  }
});


// router.get('/get-contact-sent-properties/:phoneNumber', async (req, res) => {
//   try {
//     const phone = getLast10Digits(req.params.phoneNumber);

//     // Get all logs for this user
//     const logs = await ContactLog.find({ userPhone: phone });

//     if (!logs.length) {
//       return res.status(200).json({ success: true, message: 'No contacted properties', properties: [] });
//     }

//     // Extract unique PPC IDs
//     const ppcIds = [...new Set(logs.map(log => log.ppcId))];

//     // Get properties for these PPC IDs
//     const properties = await AddModel.find({ ppcId: { $in: ppcIds } });

//     return res.status(200).json({
//       success: true,
//       message: 'Contacted properties fetched',
//       properties,
//     });

//   } catch (err) {
//     console.error('Fetch contact logs error:', err);
//     return res.status(500).json({ success: false, message: 'Server error', error: err.message });
//   }
// });


router.get('/get-all-contact-sent-properties', async (req, res) => {
  try {
    // 1. Get all contact logs
    const logs = await ContactLog.find().sort({ contactedAt: -1 });

    if (!logs.length) {
      return res.status(200).json({ success: true, message: 'No contact logs found', properties: [] });
    }

    // 2. Get all unique PPC IDs
    const ppcIds = [...new Set(logs.map(log => log.ppcId))];

    // 3. Fetch matching properties from AddModel
    const properties = await AddModel.find({ ppcId: { $in: ppcIds } });

    // 4. Merge log and property info
    const merged = logs.map(log => {
      const matched = properties.find(p => p.ppcId === log.ppcId);
      return {
        ppcId: log.ppcId,
        contactedAt: log.contactedAt,
        userPhone: log.userPhone,
        postedUserPhone: log.postedUserPhone,
        property: matched || null,
      };
    });

    return res.status(200).json({
      success: true,
      message: 'All contact-sent properties fetched',
      count: merged.length,
      properties: merged,
    });

  } catch (err) {
    console.error('Error fetching all contact-sent properties:', err);
    return res.status(500).json({ success: false, message: 'Server error', error: err.message });
  }
});




// router.post('/contact-send-property', async (req, res) => {
//   try {
//     const { phoneNumber, ppcId } = req.body;

//     if (!phoneNumber || !ppcId) {
//       return res.status(400).json({ success: false, message: 'Phone number and PPC ID required' });
//     }

//     const cleanedPhone = getLast10Digits(phoneNumber);
//     const today = new Date();

//     // Fetch the property
//     const property = await AddModel.findOne({ ppcId });

//     if (!property) {
//       return res.status(404).json({ success: false, message: 'Property not found' });
//     }

//     // Optional: update views count only
//     property.views = (property.views || 0) + 1;
//     property.updatedAt = today;
//     await property.save();

//     // Optional: send notification to property owner
//     try {
//       await NotificationUser.create({
//         recipientPhoneNumber: property.phoneNumber,
//         senderPhoneNumber: cleanedPhone,
//         ppcId,
//         message: `User ${cleanedPhone} requested contact for your property.`,
//         createdAt: today,
//       });
//     } catch (notifErr) {
//       console.error("Notification error:", notifErr);
//     }

//     // 🟡 DO NOT change property.status in DB, only send "contact send" in response
//     return res.status(200).json({
//       success: true,
//       message: "Contact Send",
//       status: "contact send", // ← Hardcoded response status
//       views: property.views,
//       updatedAt: property.updatedAt,
//       postedUserPhoneNumber: property.phoneNumber,
//       assignedPhoneNumber: property.assignedPhoneNumber || null,
//       setPpcId: Boolean(property.assignedPhoneNumber),
//     });

//   } catch (error) {
//     console.error("Contact API error:", error);
//     return res.status(500).json({ success: false, message: "Server Error", error: error.message });
//   }
// });








const isSameDay = (date1, date2) => {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate()
  );
};

router.post("/contact", async (req, res) => {
  try {
    const { phoneNumber, ppcId } = req.body;

    if (!phoneNumber || !ppcId) {
      return res.status(400).json({
        success: false,
        message: "Phone number and PPC ID are required.",
      });
    }

    const cleanedPhone = phoneNumber.replace(/\D/g, "").slice(-10);
    const today = new Date();

    // Get or create user in UserViewsModel
    let user = await UserViewsModel.findOne({ phoneNumber: cleanedPhone });
    if (!user) {
      user = await UserViewsModel.create({
        phoneNumber: cleanedPhone,
        contactLimitPerDay: 30,
        contactedProperties: [],
      });
    }

    const limit = user.contactLimitPerDay || 30;

    // Filter only today's contacts
    const todayContacts = user.contactedProperties.filter((entry) =>
      isSameDay(new Date(entry.contactedAt), today)
    );

    // Check if already contacted this property
    const alreadyContactedToday = todayContacts.some((entry) => entry.ppcId === ppcId);

    // If not already contacted, enforce limit
    if (!alreadyContactedToday && todayContacts.length >= limit) {
      return res.status(429).json({
        success: false,
        message: ` Contact limit reached. You can only contact ${limit} unique properties per day.`,
        contactLimitPerDay: limit,
        remainingContacts: 0,
      });
    }

    // Add new contact only if not already contacted
    if (!alreadyContactedToday) {
      user.contactedProperties.push({ ppcId, contactedAt: today });
      await user.save();
    }

    // Find property
    const property = await AddModel.findOne({ ppcId });
    if (!property) {
      return res.status(404).json({ success: false, message: "Property not found." });
    }

    // Add to contactRequests
    if (!Array.isArray(property.contactRequests)) {
      property.contactRequests = [];
    }

    property.contactRequests.push({ phoneNumber: cleanedPhone, date: today });
    property.views = (property.views || 0) + 1;
    property.status = "active";
    property.updatedAt = today;

    await property.save();

    // Create notification
    await NotificationUser.create({
      recipientPhoneNumber: property.phoneNumber,
      senderPhoneNumber: cleanedPhone,
      ppcId,
      message: `User ${cleanedPhone} requested contact for your property.`,
      createdAt: today,
    });

    const assignedPhoneNumber = property.assignedPhoneNumber || property.phoneNumber;
    const remainingContacts = limit - todayContacts.length - (alreadyContactedToday ? 0 : 1);

    return res.status(200).json({
      success: true,
      message: `✅ Contact request sent! You have ${remainingContacts} / ${limit} remaining today.`,
      contactLimitPerDay: limit,
      remainingContacts,
      assignedPhoneNumber,
      postedUserPhoneNumber: property.phoneNumber,
      ppcId: property.ppcId,
      views: property.views,
      setPpcId: Boolean(property.assignedPhoneNumber),
      createdAt: property.createdAt,
      updatedAt: property.updatedAt,
      status:property.status,
        contactRequests: property.contactRequests  // ⬅️ add this line

    });
  } catch (error) {
    console.error("Contact API error:", error);
    return res.status(500).json({ success: false, message: "Server Error", error: error.message });
  }
});




  router.get('/owners-contact-count/:phoneNumber', async (req, res) => {
    const { phoneNumber } = req.params;
  
    try {
      const properties = await AddModel.find({ phoneNumber });
  
      const totalContactCount = properties.reduce((acc, prop) => {
        return acc + (prop.contactRequests?.length || 0);
      }, 0);
  
      return res.status(200).json({
        success: true,
        phoneNumber,
        totalContactCount,
      });
  
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
  });
  


  router.post('/contact-send', async (req, res) => {
    const { phoneNumber } = req.body;
  
    try {
      // Find the property where the owner has the given phone number
      const property = await AddModel.findOne({ phoneNumber });
  
      if (!property) {
        return res.status(404).json({ success: false, message: 'Property not found for this phone number' });
      }
  
      const postedUserPhoneNumber = property.phoneNumber;
      const {
        propertyMode, propertyType, price, area, email,
        bestTimeToCall, ownerName, status, photos = [], ppcId
      } = property;
  
      // Update the property with a new contact request
      const updatedProperty = await AddModel.findOneAndUpdate(
        { phoneNumber },
        {
          $push: { contactRequests: { phoneNumber, createdAt: new Date() } },
          $set: { status: 'contact', updatedAt: new Date() },
          $inc: { views: 1 }
        },
        { new: true }
      );
  
      // Save a notification to the owner
      try {
        await NotificationUser.create({
          recipientPhoneNumber: postedUserPhoneNumber,
          senderPhoneNumber: phoneNumber,
          ppcId,
          message: `User ${phoneNumber} requested contact for your property.`,
          createdAt: new Date()
        });
      } catch (notifErr) {
      }
  
      return res.status(200).json({
        success: true,
        message: 'Contact request sent!',
        postedUserPhoneNumber,
        email,
        propertyMode,
        propertyType,
        price,
        area,
        bestTimeToCall,
        ownerName,
        status: updatedProperty.status,
        photos,
        views: updatedProperty.views,
        contactRequests: updatedProperty.contactRequests,
        createdAt: new Date(),
        updatedAt: new Date()
      });
  
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Server Error', error: error.message });
    }
  });
  

  
  router.get('/total-contact-count', async (req, res) => {
    try {
      // Aggregate total contact requests for all properties using contactRequests field
      const contactCount = await AddModel.aggregate([
        { $unwind: "$contactRequests" },
        { $group: { _id: null, totalContactRequests: { $sum: 1 } } }
      ]);
  
      // Aggregate total contact-send requests (assuming similar field)
      const contactSendCount = await AddModel.aggregate([
        { $match: { contactRequests: { $ne: [] } } }, // Filter properties with contact requests
        { $project: { contactRequests: 1 } },
        { $unwind: "$contactRequests" },
        { $group: { _id: null, totalContactSendRequests: { $sum: 1 } } }
      ]);
  
      // Get total counts from the result
      const totalContactRequests = contactCount[0]?.totalContactRequests || 0;
      const totalContactSendRequests = contactSendCount[0]?.totalContactSendRequests || 0;
  
      // Calculate total contact count
      const totalContactCount = totalContactRequests + totalContactSendRequests;
  
      res.status(200).json({
        success: true,
        totalContactRequests,
        totalContactSendRequests,
        totalContactCount,
      });
  
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Server Error', error: error.message });
    }
  });
  


// router.get("/get-contact-buyer", async (req, res) => {
//     try {
//         let { postedPhoneNumber } = req.query;

//         if (!postedPhoneNumber) {
//             return res.status(400).json({ message: "Posted user phone number is required." });
//         }

//         // Normalize phone number format for consistent querying
//         postedPhoneNumber = postedPhoneNumber.replace(/\D/g, ""); // Remove non-numeric characters
//         if (postedPhoneNumber.startsWith("91") && postedPhoneNumber.length === 12) {
//             postedPhoneNumber = postedPhoneNumber.slice(2); // Convert '917878789090' → '7878789090'
//         }

//         // Find properties listed by this owner
//         const propertiesWithBuyerContactRequests = await AddModel.find({
//             $or: [
//                 { phoneNumber: postedPhoneNumber },
//                 { phoneNumber: `+91${postedPhoneNumber}` },
//                 { phoneNumber: `91${postedPhoneNumber}` }
//             ]
//         });

//         if (propertiesWithBuyerContactRequests.length === 0) {
//             return res.status(404).json({ message: "No properties found for this owner." });
//         }

//         // Map properties and fetch contact request phone numbers
//         const contactRequestsData = propertiesWithBuyerContactRequests.map(property => ({
//             ppcId: property.ppcId,
//             status: property.status,
//             views: property.views || 0,
//             propertyMode:property.propertyMode,
//             propertyType:property.propertyType,
//             area:property.area,
//             city:property.city,
//             createdAt:property.createdAt,
//             updatedAt:property.updatedAt,
//             price:property.price,
//             photos: property.photos || [],
//             postedUserPhoneNumber: property.phoneNumber,
//             propertyDetails: property.propertyDetails || {},
//             contactRequestersPhoneNumbers: property.contactRequests
//                 .filter(req => req.phoneNumber) // Ensure no null values
//                 .map(req => req.phoneNumber)
//         }));

//         return res.status(200).json({
//             message: "Properties with contact requests fetched successfully.",
//             contactRequestsData
//         });

//     } catch (error) {
//         return res.status(500).json({ message: "Internal Server Error", error: error.message });
//     }
// });




// // ✅ GET: Contact buyers for properties posted by a specific user
// router.get("/get-contact-buyer", async (req, res) => {
//   try {
//     let { postedPhoneNumber } = req.query;

//     // Validate phone number
//     if (!postedPhoneNumber) {
//       return res.status(400).json({ message: "Posted user phone number is required." });
//     }

//     // Normalize phone number (remove non-digits and handle prefixes)
//     postedPhoneNumber = postedPhoneNumber.replace(/\D/g, "");
//     if (postedPhoneNumber.startsWith("91") && postedPhoneNumber.length === 12) {
//       postedPhoneNumber = postedPhoneNumber.slice(2); // Remove '91' if it's already included
//     }

//     // Find properties by the posted phone number (in different formats)
//     const properties = await AddModel.find({
//       $or: [
//         { phoneNumber: postedPhoneNumber },
//         { phoneNumber: `+91${postedPhoneNumber}` },
//         { phoneNumber: `91${postedPhoneNumber}` }
//       ]
//     });

//     if (properties.length === 0) {
//       return res.status(404).json({ message: "No properties found for this owner." });
//     }

//     // Filter only properties where status is "contact"
//     const contactRequestsData = properties
//       .filter(property => property.status === "contact")
//       .map(property => ({
//         ppcId: property.ppcId,
//         _id: property._id,
//         status: property.status,
//         views: property.views || 0,
//         propertyMode: property.propertyMode,
//         propertyType: property.propertyType,
//         area: property.area,
//         city: property.city,
//         createdAt: property.createdAt,
//         updatedAt: property.updatedAt,
//           postedBy:property.postedBy,
//           totalArea:property.totalArea,
//           areaUnit:property.areaUnit,
//                               bedrooms:property.bedrooms,
//         price: property.price,
//               status:property.status,

//         photos: property.photos || [],
//         postedUserPhoneNumber: property.phoneNumber,
//         propertyDetails: property.propertyDetails || {},
//         contactRequestersPhoneNumbers: (property.contactRequests || [])
//           .filter(req => req.phoneNumber)
//           .map(req => req.phoneNumber)
//       }));

//     return res.status(200).json({
//       message: "Only contact status properties fetched successfully.",
//       contactRequestsData
//     });

//   } catch (error) {
//     console.error("Error in /get-contact-buyer:", error);
//     return res.status(500).json({
//       message: "Internal Server Error",
//       error: error.message
//     });
//   }
// });













router.get("/get-contact-buyer", async (req, res) => {
  try {
    let { postedPhoneNumber } = req.query;

    if (!postedPhoneNumber) {
      return res.status(400).json({ message: "Posted user phone number is required." });
    }

    // Normalize phone number
    postedPhoneNumber = postedPhoneNumber.replace(/\D/g, "");
    if (postedPhoneNumber.startsWith("91") && postedPhoneNumber.length === 12) {
      postedPhoneNumber = postedPhoneNumber.slice(2);
    }

    // 🔍 Fetch all properties by this user (regardless of status)
    const properties = await AddModel.find({
      $or: [
        { phoneNumber: postedPhoneNumber },
        { phoneNumber: `+91${postedPhoneNumber}` },
        { phoneNumber: `91${postedPhoneNumber}` }
      ]
    });

    if (!properties.length) {
      return res.status(404).json({ message: "No properties found for this owner." });
    }

    // 🔹 Include only properties where at least 1 valid contact request exists
    const contactRequestsData = properties
      .filter(property =>
        Array.isArray(property.contactRequests) &&
        property.contactRequests.some(req => req.phoneNumber)
      )
      .map(property => ({
        ppcId: property.ppcId,
        _id: property._id,
        views: property.views || 0,
        status: property.status,
        propertyMode: property.propertyMode,
        propertyType: property.propertyType,
        area: property.area,
        city: property.city,
        postedBy: property.postedBy,
        totalArea: property.totalArea,
        areaUnit: property.areaUnit,
        bedrooms: property.bedrooms,
        price: property.price,
        photos: property.photos || [],
        createdAt: property.createdAt,
        updatedAt: property.updatedAt,
        postedUserPhoneNumber: property.phoneNumber,
        propertyDetails: property.propertyDetails || {},

        // ✅ Extract only valid contact phone numbers
        contactRequestersPhoneNumbers: property.contactRequests
          .filter(req => req.phoneNumber)
          .map(req => req.phoneNumber),

        // Optional: Include full contactRequests if needed
        fullContactRequests: property.contactRequests
      }));

    return res.status(200).json({
      message: "Contacted buyer data fetched successfully.",
      contactRequestsData
    });

  } catch (error) {
    console.error("Error in /get-contact-buyer:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      error: error.message
    });
  }
});



// router.get("/get-contact-buyer", async (req, res) => {
//     try {
//         let { postedPhoneNumber } = req.query;

//         if (!postedPhoneNumber) {
//             return res.status(400).json({ message: "Posted user phone number is required." });
//         }

//         // Normalize phone number format
//         postedPhoneNumber = postedPhoneNumber.replace(/\D/g, "");
//         if (postedPhoneNumber.startsWith("91") && postedPhoneNumber.length === 12) {
//             postedPhoneNumber = postedPhoneNumber.slice(2);
//         }

//         const propertiesWithBuyerContactRequests = await AddModel.find({
//             $or: [
//                 { phoneNumber: postedPhoneNumber },
//                 { phoneNumber: `+91${postedPhoneNumber}` },
//                 { phoneNumber: `91${postedPhoneNumber}` }
//             ]
//         });

//         if (propertiesWithBuyerContactRequests.length === 0) {
//             return res.status(404).json({ message: "No properties found for this owner." });
//         }

//         // Filter and map only properties with status = "contact"
//         const contactRequestsData = propertiesWithBuyerContactRequests
//             .filter(property => property.status === "contact")
//             .map(property => ({
//                 ppcId: property.ppcId,
//                 status: property.status,
//                 views: property.views || 0,
//                 propertyMode: property.propertyMode,
//                 propertyType: property.propertyType,
//                 area: property.area,
//                 city: property.city,
//                 createdAt: property.createdAt,
//                 updatedAt: property.updatedAt,
//                 price: property.price,
//                 photos: property.photos || [],
//                 postedUserPhoneNumber: property.phoneNumber,
//                 propertyDetails: property.propertyDetails || {},
//                 contactRequestersPhoneNumbers: (property.contactRequests || [])
//                     .filter(req => req.phoneNumber)
//                     .map(req => req.phoneNumber)
//             }));


// return res.status(200).json({
//     message: "Only contact status properties fetched successfully.",
//     contactRequestsData
// });

      

//     } catch (error) {
//         return res.status(500).json({ message: "Internal Server Error", error: error.message });
//     }
// });




// 📌 PUT: Delete a Contact Buyer Request
router.put("/contact/delete/:ppcId/:contactUser", async (req, res) => {
    try {
        const { ppcId, contactUser } = req.params;

        const property = await AddModel.findOne({ ppcId });
        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Filter out the deleted contact request
        property.contactRequests = property.contactRequests.filter(req => req.phoneNumber !== contactUser);

        await property.save();

        return res.status(200).json({ message: "Contact request deleted successfully." });

    } catch (error) {
        return res.status(500).json({ message: "Error deleting contact request.", error: error.message });
    }
});

// 📌 PUT: Undo a Deleted Contact Buyer Request
router.put("/contact/undo/:ppcId/:contactUser", async (req, res) => {
    try {
        const { ppcId, contactUser } = req.params;

        const property = await AddModel.findOne({ ppcId });
        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Check if the contact already exists to prevent duplicates
        if (!property.contactRequests.some(req => req.phoneNumber === contactUser)) {
            property.contactRequests.push({ phoneNumber: contactUser });
        }

        await property.save();

        return res.status(200).json({
            message: "Contact request restored successfully.",
            property,
            createdAt:property.createdAt
        });

    } catch (error) {
        return res.status(500).json({ message: "Error restoring contact request.", error: error.message });
    }
});



router.get('/get-contact-owner', async (req, res) => {
    const { phoneNumber } = req.query;

    if (!phoneNumber) {
        return res.status(400).json({ success: false, message: 'Phone number is required.' });
    }

    try {
        const cleanPhone = phoneNumber.trim().replace(/[^+\d]/g, '');
        const regex = new RegExp(`${cleanPhone}$`, 'i');

        const propertiesWithContactRequests = await AddModel.find({
            'contactRequests.phoneNumber': { $regex: regex }
        });

        if (!propertiesWithContactRequests.length) {
            return res.status(404).json({ success: false, message: 'No properties found with contact requests for this phone number.' });
        }

        const removedByMe = await ppcRemovedPpcIds(phoneNumber); // cards this person removed from their own list
        const contactRequestsData = propertiesWithContactRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber,
            contactRequestedUserPhoneNumbers: property.contactRequests.map(req => req.phoneNumber),
            views: property.views || 0,
            propertyMode: property.propertyMode,
            propertyType: property.propertyType,
            area: property.area,
            city: property.city,
              postedBy:property.postedBy,
          totalArea:property.totalArea,
          areaUnit:property.areaUnit,
                              floorNo:property.floorNo,
                              bedrooms:property.bedrooms,
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            price: property.price,
            bestTimeToCall: property.bestTimeToCall,
            email: property.email,
            status: removedByMe.has(Number(property.ppcId)) ? 'delete' : property.status, // see PpcDetailRemoved
            photos: property.photos || [],
        }));

        return res.status(200).json({ success: true, message: 'Contact requests fetched successfully', contactRequestsData });

    } catch (error) {
        return res.status(500).json({ success: false, message: 'Internal Server Error', error: error.message });
    }
});


// router.get('/get-all-contact-requests', async (req, res) => {
//     try {
//         // Fetch all properties where contact requests exist
//         const propertiesWithContactRequests = await AddModel.find({ contactRequests: { $exists: true, $ne: [] } });

//         // If no contact request properties are found
//         if (propertiesWithContactRequests.length === 0) {
//             return res.status(404).json({ message: 'No contact requests found.' });
//         }

//         // Extracting contact request details for owners
//         const contactRequestsData = propertiesWithContactRequests.map(property => ({
//             ppcId: property.ppcId,
//             postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
//             contactRequestedUserPhoneNumbers: property.contactRequests.map(request => request.phoneNumber),
//             propertyMode: property.propertyMode, // Rent/Sale
//             propertyType: property.propertyType, // House/Apartment
//             price: property.price, // Property price
//             area: property.area,
//             bestTimeToCall: property.bestTimeToCall || 'Not specified', // Default if missing
//             email: property.email || 'Not provided', // Default if missing
//             views: property.views || 0, // Default views to 0 if missing
//             createdAt: property.createdAt,
//             updatedAt: property.updatedAt,
//             status: property.status  ,
//             photos: property.photos || [],  
//         }));

//         // Extracting contact request details for buyers
//         const propertiesData = propertiesWithContactRequests.map(property => ({
//             ppcId: property.ppcId,
//             postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
//             propertyDetails: property.propertyDetails || 'No details available', // Fallback value
//             contactRequesters: property.contactRequests.map(request => request.phoneNumber),
//             bestTimeToCall: property.bestTimeToCall || 'Not specified',
//             email: property.email || 'Not provided',
//             views: property.views || 0,
//             views: property.views || 0,
//             propertyMode:property.propertyMode,
//             propertyType:property.propertyType,
//             area:property.area,
//             city:property.city,
//             createdAt:property.createdAt,
//             updatedAt:property.updatedAt,
//             price:property.price,
//             status: property.status  ,
//             photos: property.photos || [],  
//         }));

//         return res.status(200).json({
//             message: 'Contact request data fetched successfully',
//             contactRequestsData,
//             propertiesData
//         });
//     } catch (error) {
//         return res.status(500).json({ message: 'Internal Server Error', error: error.message });
//     }
// });


router.get('/get-all-contact-requests', async (req, res) => {
  try {
    const propertiesWithContactRequests = await AddModel.find({
      contactRequests: { $exists: true, $ne: [] }
    });

    if (propertiesWithContactRequests.length === 0) {
      return res.status(404).json({ message: 'No contact requests found.' });
    }

    // Owner View
    const contactRequestsData = propertiesWithContactRequests.map(property => ({
      ppcId: property.ppcId,
      postedUserPhoneNumber: property.phoneNumber,
      contactRequestedUserPhoneNumbers: property.contactRequests.map(request => ({
        phoneNumber: request.phoneNumber,
        date: request.date
      })),
      propertyMode: property.propertyMode,
      propertyType: property.propertyType,
      price: property.price,
      area: property.area,
      bestTimeToCall: property.bestTimeToCall || 'Not specified',
      email: property.email || 'Not provided',
      views: property.views || 0,
      createdAt: property.createdAt,
      updatedAt: property.updatedAt,
      status: property.status,
      photos: property.photos || []
    }));

    // Buyer View
    const propertiesData = propertiesWithContactRequests.map(property => ({
      ppcId: property.ppcId,
      postedUserPhoneNumber: property.phoneNumber,
      propertyDetails: property.propertyDetails || 'No details available',
      contactRequesters: property.contactRequests.map(request => ({
        phoneNumber: request.phoneNumber,
        date: request.date
      })),
      bestTimeToCall: property.bestTimeToCall || 'Not specified',
      email: property.email || 'Not provided',
      views: property.views || 0,
      propertyMode: property.propertyMode,
      propertyType: property.propertyType,
      area: property.area,
      city: property.city,
      createdAt: property.createdAt,
      updatedAt: property.updatedAt,
      price: property.price,
      status: property.status,
      photos: property.photos || []
    }));

    return res.status(200).json({
      message: 'Contact request data fetched successfully',
      contactRequestsData,
      propertiesData
    });
  } catch (error) {
    return res.status(500).json({
      message: 'Internal Server Error',
      error: error.message
    });
  }
});


// Delete all contact requests for a specific property (ppcId)
router.delete('/delete-contact/:ppcId', async (req, res) => {
    try {
        const { ppcId } = req.params;

        // Clear all contact requests for the property
        const updatedProperty = await AddModel.findOneAndUpdate(
            { ppcId },
            { $set: { contactRequests: [] } }, // Removes all contact requests
            { new: true }
        );

        if (!updatedProperty) {
            return res.status(404).json({ message: 'Property not found or no contact requests to delete.' });
        }

        return res.status(200).json({ message: 'All contact requests removed successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


// -----------------









router.post('/report-property', async (req, res) => {
    const { phoneNumber, ppcId, reason, selectReasons } = req.body;
  
    // Quick pre‑check for the enum to return a friendlier error:
    const allowed = [
      'Already Sold',
      'Wrong Information',
      'Not Responding',
      'Fraud',
      'Duplicate Ads',
      'Other'
    ];
    if (!allowed.includes(selectReasons)) {
      return res.status(400).json({
        message: `Invalid report reason. Must be one of: ${allowed.join(', ')}.`
      });
    }
  
    try {
      const property = await AddModel.findOne({ ppcId });
      if (!property) {
        return res.status(404).json({ message: 'Property not found' });
      }
  
      // Has this user already reported?
      if (property.reportProperty.some(r => r.phoneNumber === phoneNumber)) {
        return res.status(400).json({
          message: "You have already reported this property.",
          status: "alreadyReported",
          reportedNumbers: property.reportProperty.map(r => r.phoneNumber)
        });
      }
  
      // Push the new report entry
      const updatedProperty = await AddModel.findOneAndUpdate(
        { ppcId },
        {
          $push: {
            reportProperty: {
              phoneNumber,
              reason,           // free‑form text
              selectReasons,    // one of your enums
              date: new Date()  // or createdAt if you prefer
            }
          },
          $set: { updatedAt: new Date() }
        },
        { new: true, runValidators: true }  // runValidators makes sure enum is checked
      );
  
      // Send notification to the owner
      try {
        await NotificationUser.create({
          recipientPhoneNumber: updatedProperty.phoneNumber,
          senderPhoneNumber: phoneNumber,
          ppcId,
          message: `User ${phoneNumber} reported your property.`,
          createdAt: new Date()
        });
      } catch (notifErr) {
      }
  
      // Build response
      return res.status(200).json({
        message: 'Your report has been recorded!',
        status: 'reportProperties',
        postedUserPhoneNumber: updatedProperty.phoneNumber,
        ownerName: updatedProperty.ownerName,
        propertyMode: updatedProperty.propertyMode,
        propertyType: updatedProperty.propertyType,
        price: updatedProperty.price,
        area: updatedProperty.area,
        city: updatedProperty.city,
        createdAt: updatedProperty.createdAt,
        updatedAt: updatedProperty.updatedAt,
        views: updatedProperty.views,
        status: updatedProperty.status,
        photos: updatedProperty.photos || [],
        reportedNumbers: updatedProperty.reportProperty.map(r => ({
          phoneNumber: r.phoneNumber,
          reason: r.reason,
          selectReasons: r.selectReasons,
          date: r.date
        }))
      });
  
    } catch (error) {
      // If the enum fails validation, Mongoose will throw a ValidationError
      if (error.name === 'ValidationError') {
        return res.status(400).json({ message: error.message });
      }
      return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
  });


  router.get('/get-reported-properties', async (req, res) => {
    try {
      // Find properties where at least one report exists
      const reportedProperties = await AddModel.find({
        reportProperty: { $exists: true, $ne: [] }
      });
  
      if (reportedProperties.length === 0) {
        return res.status(404).json({ message: 'No reported properties found', success: false });
      }
  
      // Return only necessary fields (customize as needed)
      const formattedData = reportedProperties.map(property => ({
        ppcId: property.ppcId,
        ownerPhoneNumber: property.phoneNumber,
        ownerName: property.ownerName,
        propertyMode: property.propertyMode,
        propertyType: property.propertyType,
        price: property.price,
        area: property.area,
        city: property.city,
        state: property.state,
        photos: property.photos || [],
        createdAt: property.createdAt,
        updatedAt: property.updatedAt,
        totalReports: property.reportProperty.length,
        reportDetails: property.reportProperty.map(r => ({
          phoneNumber: r.phoneNumber,
          reason: r.reason,
          selectReasons: r.selectReasons,
          date: r.date
        }))
      }));
  
      res.status(200).json({ success: true, data: formattedData });
  
    } catch (error) {
      res.status(500).json({ success: false, message: 'Internal Server Error', error: error.message });
    }
  });
  
  


router.get('/property-reports-count', async (req, res) => {
    try {
      // Get login mode filter from query params (default to 'web' if not provided)
      const { loginMode = 'web' } = req.query;
  
      // Count the total number of properties that have at least one report and filter by loginMode
      const reportCount = await AddModel.aggregate([
        {
          $match: { 'reportProperty.0': { $exists: true } }  // Match properties with at least one report
        },
        {
          $lookup: {
            from: 'userlogins',  // Assuming your collection for user login info is named 'userlogins'
            localField: 'reportProperty.phoneNumber',  // Field from 'AddModel' that refers to the phone number of the reporter
            foreignField: 'phone',  // Field from 'UserLogin' that refers to the phone number
            as: 'reporterDetails'  // Alias for the result of the join
          }
        },
        {
          $unwind: '$reporterDetails'  // Unwind the result to join the documents
        },
        {
          $match: {
            'reporterDetails.loginMode': { $regex: new RegExp(`^${loginMode}$`, 'i') }  // Match by loginMode (either 'web' or 'app')
          }
        },
        {
          $count: 'totalReportedProperties'  // Count the total number of reported properties
        }
      ]);
  
      const totalReportedProperties = reportCount.length > 0 ? reportCount[0].totalReportedProperties : 0;
  
      return res.status(200).json({
        message: 'Total report counts fetched successfully',
        totalReportedProperties
      });
    } catch (error) {
      return res.status(500).json({
        message: 'Server Error',
        error: error.message
      });
    }
  });
  

router.get('/get-reportproperty-buyer', async (req, res) => {
    try {
        let { postedPhoneNumber } = req.query;

        if (!postedPhoneNumber) {
            return res.status(400).json({ message: 'Posted user phone number is required.' });
        }

        // Normalize phone number format for consistent querying
        postedPhoneNumber = postedPhoneNumber.replace(/\D/g, ''); // Remove non-numeric characters
        if (postedPhoneNumber.startsWith('91') && postedPhoneNumber.length === 12) {
            postedPhoneNumber = postedPhoneNumber.slice(2); // Convert '917878789090' → '7878789090'
        }

        // Fetch properties where the buyer has reported issues
        const propertiesWithBuyerReportRequests = await AddModel.find({
            $or: [
                { phoneNumber: postedPhoneNumber },
                { phoneNumber: `+91${postedPhoneNumber}` },
                { phoneNumber: `91${postedPhoneNumber}` }
            ]
        });

        if (propertiesWithBuyerReportRequests.length === 0) {
            return res.status(404).json({ message: 'No properties found for this buyer report request.' });
        }

        // Map properties to include report requests
        const reportPropertyRequestsData = propertiesWithBuyerReportRequests.map(property => ({
            ppcId: property.ppcId,
            status: property.status,
            views: property.views || 0,
            propertyMode:property.propertyMode,
            propertyType:property.propertyType,
            area:property.area,
            city:property.city,
            createdAt:property.createdAt,
            updatedAt:property.updatedAt,
            price:property.price,
            photos: property.photos || [],
            postedUserPhoneNumber: property.phoneNumber, // Owner's phone number
            propertyDetails: property.propertyDetails || {},
            reportPropertyRequestersPhoneNumbers: (property.reportProperty || []) // Ensure it's an array
                .filter(req => req.phoneNumber) // Remove empty/null entries
                .map(req => req.phoneNumber) // Get phone numbers
        }));

        return res.status(200).json({
            message: 'Properties with report requests fetched successfully.',
            reportPropertyRequestsData
        });

    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// ✅ Delete Report Property Request
router.put("/reportproperty/delete/:ppcId/:phoneNumber", async (req, res) => {
    try {
        const { ppcId, phoneNumber } = req.params;

        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Find the report request related to the phoneNumber
        const reportIndex = property.reportProperty.findIndex(req => req.phoneNumber === phoneNumber);

        if (reportIndex === -1) {
            return res.status(404).json({ message: "Report request not found." });
        }

        // Remove the specific report request
        property.reportProperty.splice(reportIndex, 1);

        // NOTE: only the report entry is removed; the property's status is left
        // as it is (this used to force status = "active" on the last report).

        await property.save();

        res.status(200).json({ message: "Report request removed successfully.", property });
    } catch (error) {
        res.status(500).json({ message: "Error deleting report request.", error: error.message });
    }
});

// ✅ Undo Report Property Request Deletion
router.put("/reportproperty/undo/:ppcId/:phoneNumber", async (req, res) => {
    try {
        const { ppcId, phoneNumber } = req.params;

        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Restore the report request if it was deleted
        if (!property.reportProperty.some(req => req.phoneNumber === phoneNumber)) {
            property.reportProperty.push({ phoneNumber, date: new Date() });
        }

        // NOTE: the property's status is not touched (it used to be reset to
        // previousStatus || "active", which could re-open a sold/removed listing).

        await property.save();

        res.status(200).json({ message: "Report request restored successfully!", property });
    } catch (error) {
        res.status(500).json({ message: "Error restoring report request.", error: error.message });
    }
});


// Delete all report requests for a specific property (ppcId)
router.delete('/delete-reportproperty/:ppcId', async (req, res) => {
    try {
        const { ppcId } = req.params;  // Extract PPC ID from URL params

        // Update the property by pulling out all reportProperty entries
        const updatedProperty = await AddModel.findOneAndUpdate(
            { ppcId },
            { $pull: { reportProperty: { phoneNumber: { $exists: true } } } },
            { new: true }
        );

        if (!updatedProperty) {
            return res.status(404).json({ message: 'Property not found or no report request to delete.' });
        }

        return res.status(200).json({ message: 'Report request removed successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


router.get('/get-reportproperty-owner', async (req, res) => {
    const { phoneNumber } = req.query;

    if (!phoneNumber) {
        return res.status(400).json({ message: 'Phone number is required.' });
    }

    try {
        // Clean and normalize phone number
        const cleanPhone = phoneNumber.trim().replace(/[^+\d]/g, '');
        const regex = new RegExp(`${cleanPhone}$`, 'i'); // Match ending with the digits

        // Find properties where reportProperty includes this phone number
        const propertiesWithReportPropertyRequests = await AddModel.find({
            'reportProperty.phoneNumber': { $regex: regex }
        });

        if (propertiesWithReportPropertyRequests.length === 0) {
            return res.status(404).json({ message: 'No properties found with report property requests for this phone number.' });
        }

        const removedByMe = await ppcRemovedPpcIds(phoneNumber); // cards this person removed from their own list
        const reportPropertyRequestsData = propertiesWithReportPropertyRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber,
            reportPropertyRequestedUserPhoneNumbers: Array.isArray(property.reportProperty)
                ? property.reportProperty.map(request => request.phoneNumber)
                : [],
            views: property.views || 0,
            propertyMode: property.propertyMode,
            propertyType: property.propertyType,
            area: property.area,
            city: property.city,
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            price: property.price,
            status: removedByMe.has(Number(property.ppcId)) ? 'delete' : property.status, // see PpcDetailRemoved
            photos: property.photos || [],
        }));

        return res.status(200).json({
            message: 'Report property requests fetched successfully',
            reportPropertyRequestsData
        });

    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


router.get('/get-all-reportproperty-requests', async (req, res) => {
    try {
        // Fetch all properties where report property requests exist
        const propertiesWithReportRequests = await AddModel.find({ reportProperty: { $exists: true, $ne: [] } });

        // If no report property requests are found
        if (propertiesWithReportRequests.length === 0) {
            return res.status(404).json({ message: 'No report property requests found.' });
        }

        // Extracting report property request details for owners
        const reportPropertyRequestsData = propertiesWithReportRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            reportRequestedUserPhoneNumbers: property.reportProperty.map(request => request.phoneNumber),
            propertyMode: property.propertyMode, // Rent/Sale
            propertyType: property.propertyType, // House/Apartment
            price: property.price, // Property price
            area: property.area,
            views: property.views || 0, // Default views to 0 if missing
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            city:property.city,
            status: property.status  ,
            photos: property.photos || [],  
        }));

        // Extracting report property request details for buyers
        const propertiesData = propertiesWithReportRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            propertyDetails: property.propertyDetails || 'No details available', // Fallback value
            reportRequesters: property.reportProperty.map(request => request.phoneNumber),
            views: property.views || 0,
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            views: property.views || 0,
            propertyMode:property.propertyMode,
            propertyType:property.propertyType,
            area:property.area,
            city:property.city,
            price:property.price,
            status: property.status  ,
            photos: property.photos || [],  
        }));

        return res.status(200).json({
            message: 'Report property request data fetched successfully',
            reportPropertyRequestsData,
            propertiesData
        });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


// Delete all reported property requests for a specific property (ppcId)
router.delete('/delete-report/:ppcId', async (req, res) => {
    try {
        const { ppcId } = req.params;

        // Update the property by removing all reportProperty entries
        const updatedProperty = await AddModel.findOneAndUpdate(
            { ppcId },
            { $set: { reportProperty: [] } }, // Clears all reported requests
            { new: true }
        );

        if (!updatedProperty) {
            return res.status(404).json({ message: 'Property not found or no report to delete.' });
        }

        return res.status(200).json({ message: 'All reported property requests removed successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});



router.post('/report-sold-out', async (req, res) => {
    const { phoneNumber, ppcId } = req.body;

    try {
        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: 'Property not found' });
        }

        // Check if already reported as sold out
        const isAlreadyReported = property.soldOutReport.some(
            (request) => request.phoneNumber === phoneNumber
        );

        if (isAlreadyReported) {
            return res.status(400).json({
                message: "You have already marked this property as sold out.",
                status: "alreadyReported",
                reportedNumbers: property.soldOutReport.map(req => req.phoneNumber),
            });
        }

        // Update the property status and add report entry
        const updatedProperty = await AddModel.findOneAndUpdate(
            { ppcId },
            {
                $push: { soldOutReport: { phoneNumber, createdAt: new Date() } },
                $set: { status: 'active', updatedAt: new Date() }
            },
            { new: true }
        );

        // ✅ Send Notification to Property Owner
        try {
            const soldOutNotification = await NotificationUser.create({
                recipientPhoneNumber: updatedProperty.phoneNumber, // Owner
                senderPhoneNumber: phoneNumber,                   // Reporting user
                ppcId,
                message: `User ${phoneNumber} reported your property as sold out.`,
                createdAt: new Date()
            });
        } catch (notifErr) {
        }

        return res.status(200).json({
            message: 'The property has been marked as sold out.',
            status: 'active',
            postedUserPhoneNumber: updatedProperty.phoneNumber,
            propertyMode: updatedProperty.propertyMode,
            propertyType: updatedProperty.propertyType,
            price: updatedProperty.price,
            area: updatedProperty.area,
            ownerName: updatedProperty.ownerName,
            views: updatedProperty.views,
            city: updatedProperty.city,
            updatedAt: updatedProperty.updatedAt,
            createdAt: updatedProperty.createdAt,
            photos: updatedProperty.photos || [],
            reportedNumbers: updatedProperty.soldOutReport.map(req => ({
                phoneNumber: req.phoneNumber,
                reportedAt: req.createdAt
            }))
        });

    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


router.get('/get-soldout-buyer', async (req, res) => {
    try {
        let { postedPhoneNumber } = req.query;

        if (!postedPhoneNumber) {
            return res.status(400).json({ message: 'Posted user phone number is required.' });
        }

        // Normalize phone number format
        postedPhoneNumber = postedPhoneNumber.replace(/\D/g, '');
        if (postedPhoneNumber.startsWith('91') && postedPhoneNumber.length === 12) {
            postedPhoneNumber = postedPhoneNumber.slice(2);
        }

        // Fetch properties where the owner matches and soldOutReport exists
        const propertiesWithSoldOutRequests = await AddModel.find({
            $and: [
                {
                    $or: [
                        { phoneNumber: postedPhoneNumber },
                        { phoneNumber: `+91${postedPhoneNumber}` },
                        { phoneNumber: `91${postedPhoneNumber}` }
                    ]
                },
                { soldOutReport: { $exists: true, $ne: [] } }
            ]
        });

        if (propertiesWithSoldOutRequests.length === 0) {
            return res.status(404).json({ message: 'No sold-out requests found for this user.' });
        }

        // Map response data
        const soldOutRequestsData = propertiesWithSoldOutRequests.map(property => ({
            ppcId: property.ppcId,
            area: property.area,
            city: property.city,
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            price: property.price,
            totalArea: property.totalArea,
            areaUnit: property.areaUnit,
            ownerName: property.ownerName,
            bedrooms: property.bedrooms,
            ownership: property.ownership,
            status: property.status,
            photos: property.photos || [],
            postedUserPhoneNumber: property.phoneNumber,
            propertyDetails: property.propertyDetails || {},
            soldOutRequestersPhoneNumbers: (property.soldOutReport || [])
                .filter(req => req.phoneNumber)
                .map(req => req.phoneNumber)
        }));

        return res.status(200).json({
            message: 'Properties with sold-out requests fetched successfully.',
            soldOutRequestsData
        });

    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});




router.put("/soldout/delete/:ppcId/:phoneNumber", async (req, res) => {
    try {
        const { ppcId, phoneNumber } = req.params;

        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Find the sold-out request related to the phoneNumber
        const soldOutIndex = property.soldOutReport.findIndex(req => req.phoneNumber === phoneNumber);

        if (soldOutIndex === -1) {
            return res.status(404).json({ message: "Sold-out request not found." });
        }

        // Remove the specific sold-out request
        property.soldOutReport.splice(soldOutIndex, 1);

        // NOTE: only the sold-out entry is removed; the property's status is left
        // as it is (this used to set status = "delete" on the last entry).

        await property.save();

        res.status(200).json({ message: "Sold-out request removed successfully.", property });
    } catch (error) {
        res.status(500).json({ message: "Error deleting sold-out request.", error: error.message });
    }
});

// ✅ Undo Sold-Out Request Deletion
router.put("/soldout/undo/:ppcId/:phoneNumber", async (req, res) => {
    try {
        const { ppcId, phoneNumber } = req.params;

        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Restore the sold-out request if it was deleted
        if (!property.soldOutReport.some(req => req.phoneNumber === phoneNumber)) {
            property.soldOutReport.push({ phoneNumber, date: new Date() });
        }

        // NOTE: the property's status is not touched (it used to be reset to
        // previousStatus || "active").

        await property.save();

        res.status(200).json({ message: "Sold-out request restored successfully!", property });
    } catch (error) {
        res.status(500).json({ message: "Error restoring sold-out request.", error: error.message });
    }
});




router.get('/get-soldout-owner', async (req, res) => {
    const { phoneNumber } = req.query;

    if (!phoneNumber) {
        return res.status(400).json({ message: 'Phone number is required.' });
    }

    try {
        const cleanPhone = phoneNumber.trim().replace(/[^+\d]/g, '');
        const regex = new RegExp(`${cleanPhone}$`, 'i');

        const propertiesWithSoldOutRequests = await AddModel.find({
            'soldOutReport.phoneNumber': { $regex: regex }
        });

        if (!propertiesWithSoldOutRequests.length) {
            return res.status(404).json({
                message: 'No properties found with soldout requests for this phone number.',
                phoneNumber
            });
        }

        const removedByMe = await ppcRemovedPpcIds(phoneNumber); // cards this person removed from their own list
        const soldOutRequestsData = propertiesWithSoldOutRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber,
            soldOutRequestedUserPhoneNumbers: Array.isArray(property.soldOutReport)
                ? property.soldOutReport.map(req => req.phoneNumber)
                : [],
            views: property.views || 0,
            propertyMode: property.propertyMode,
            propertyType: property.propertyType,
            area: property.area,
            city: property.city,
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            price: property.price,
            status: removedByMe.has(Number(property.ppcId)) ? 'delete' : property.status, // see PpcDetailRemoved
            photos: property.photos || []
        }));

        return res.status(200).json({
            success: true,
            message: 'Soldout requests fetched successfully',
            soldOutRequestsData
        });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});



router.get('/get-all-soldout-requests', async (req, res) => {
    try {
        // Fetch all properties where sold-out requests exist
        const propertiesWithSoldOutRequests = await AddModel.find({ soldOutReport: { $exists: true, $ne: [] } });

        // If no sold-out properties are found
        if (propertiesWithSoldOutRequests.length === 0) {
            return res.status(404).json({ message: 'No sold-out requests found.' });
        }

        // Extracting sold-out request details for owners
        const soldOutRequestsData = propertiesWithSoldOutRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            soldOutRequestedUserPhoneNumbers: property.soldOutReport.map(request => request.phoneNumber),
            views: property.views || 0,
            propertyMode:property.propertyMode,
            propertyType:property.propertyType,
            area:property.area,
            city:property.city,
            createdAt:property.createdAt,
            updatedAt:property.updatedAt,
            price:property.price,
            status: property.status  ,
            photos: property.photos || [],  
        }));

        // Extracting sold-out request details for buyers
        const propertiesData = propertiesWithSoldOutRequests.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            propertyDetails: property.propertyDetails || 'No details available', // Fallback value
            soldOutRequesters: property.soldOutReport.map(request => request.phoneNumber),
            views: property.views || 0,
            propertyMode:property.propertyMode,
            propertyType:property.propertyType,
            area:property.area,
            city:property.city,
            createdAt:property.createdAt,
            updatedAt:property.updatedAt,
            price:property.price,
            status: property.status  ,
            photos: property.photos || [],  
        }));

        return res.status(200).json({
            message: 'Sold-out request data fetched successfully',
            soldOutRequestsData,
            propertiesData
        });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


// Delete a sold-out request for a specific property (ppcId)
router.delete('/delete-soldout/:ppcId', async (req, res) => {
    try {
        const { ppcId } = req.params;  // Extract PPC ID from URL params

        // Update the property by pulling out the soldOutReport entry
        const updatedProperty = await AddModel.findOneAndUpdate(
            { ppcId },
            { $pull: { soldOutReport: { phoneNumber: { $exists: true } } } },
            { new: true }
        );

        if (!updatedProperty) {
            return res.status(404).json({ message: 'Property not found or no sold-out request to delete.' });
        }

        return res.status(200).json({ message: 'Sold-out request removed successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});


// ---------------------------


// router.post("/add-favorite", async (req, res) => {
//     const { phoneNumber, ppcId } = req.body;

//     if (!phoneNumber || !ppcId) {
//         return res.status(400).json({ message: "Phone number and Property ID are required" });
//     }

//     try {
//         const property = await AddModel.findOne({ ppcId });

//         if (!property) {
//             return res.status(404).json({ message: "Property not found" });
//         }

//         await property.favoriteRequests(phoneNumber);

//         // ✅ Notification to owner
//         try {
//             await NotificationUser.create({
//                 recipientPhoneNumber: property.phoneNumber,
//                 senderPhoneNumber: phoneNumber,
//                 ppcId,
//                 message: `User ${phoneNumber} added your property to favorites.`,
//                 createdAt: new Date()
//             });
//         } catch (notifErr) {
//         }

//         return res.status(200).json({
//             message: "Property added to your favorites!",
//             status: "favorite",
//             postedUserPhoneNumber: property.phoneNumber,
//             ownerName: property.ownerName,
//             propertyMode: property.propertyMode,
//             propertyType: property.propertyType,
//             price: property.price,
//             area: property.area,
//             city: property.city,
//             createdAt: property.createdAt,
//             updatedAt: new Date(),
//             photos: property.photos || [],
//             views: property.views,
//             favoriteRequests: property.favoriteRequests.map(fav => ({
//                 phoneNumber: fav.phoneNumber,
//                 favoritedAt: fav.date
//             })),
//             readStatus: "Unread"
//         });
//     } catch (error) {
//         return res.status(500).json({ message: "Internal Server Error", error: error.message });
//     }
// });


router.post("/add-favorite", async (req, res) => {
  const { phoneNumber, ppcId } = req.body;

  if (!phoneNumber || !ppcId) {
      return res.status(400).json({ message: "Phone number and Property ID are required" });
  }

  try {
      const property = await AddModel.findOne({ ppcId });

      if (!property) {
          return res.status(404).json({ message: "Property not found" });
      }

      // ✅ Add to favorites
      property.favoriteRequests.push({ phoneNumber });
      await property.save();

      // ✅ Create notification for the property owner
      try {
          await NotificationUser.create({
              recipientPhoneNumber: property.phoneNumber,
              senderPhoneNumber: phoneNumber,
              ppcId,
              message: `User ${phoneNumber} added your property to favorites.`,
              createdAt: new Date()
          });
      } catch (notifErr) {
      }

      return res.status(200).json({
          message: "Property added to your favorites!",
          status: "favorite",
          postedUserPhoneNumber: property.phoneNumber,
          ownerName: property.ownerName,
          propertyMode: property.propertyMode,
          propertyType: property.propertyType,
          price: property.price,
          area: property.area,
          city: property.city,
          createdAt: property.createdAt,
          updatedAt: new Date(),
          photos: property.photos || [],
          views: property.views,
          favoriteRequests: property.favoriteRequests.map(fav => ({
              phoneNumber: fav.phoneNumber,
              favoritedAt: fav.date
          })),
          readStatus: "Unread"
      });

  } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
});


router.get('/favorite-counts/:phoneNumber', async (req, res) => {
    const { phoneNumber } = req.params;
  
    try {
      const properties = await AddModel.find({ phoneNumber });
  
      const totalFavoriteCount = properties.reduce((acc, property) => {
        return acc + (property.favoriteRequests?.length || 0);
      }, 0);
  
      return res.status(200).json({
        success: true,
        phoneNumber,
        totalFavoriteCount,
      });
  
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Server Error', error: error.message });
    }
  });
  



router.post("/remove-favorite", async (req, res) => {
    const { phoneNumber, ppcId } = req.body;

    if (!phoneNumber || !ppcId) {
        return res.status(400).json({ message: "Phone number and Property ID are required" });
    }

    try {
        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found" });
        }

        await property.removeFavoriteRequest(phoneNumber);

        // ✅ Notification to owner
        try {
            await NotificationUser.create({
                recipientPhoneNumber: property.phoneNumber,
                senderPhoneNumber: phoneNumber,
                ppcId,
                message: `User ${phoneNumber} removed your property from favorites.`,
                createdAt: new Date()
            });
        } catch (notifErr) {
        }

        return res.status(200).json({
            message: "Property removed from your favorites!",
            status: "favoriteRemoved",
            postedUserPhoneNumber: property.phoneNumber,
            ownerName: property.ownerName,
            propertyMode: property.propertyMode,
            propertyType: property.propertyType,
            price: property.price,
            area: property.area,
            city: property.city,
            createdAt: property.createdAt,
            updatedAt: new Date(),
            favoriteRequests: property.favoriteRequests.map(fav => fav.phoneNumber),
            favoriteRemoved: property.favoriteRemoved.map(fav => ({
                phoneNumber: fav.phoneNumber,
                removedAt: fav.removedAt
            }))
        });
    } catch (error) {
        return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
});



router.get("/favorite-history/:phoneNumber", async (req, res) => {
    const { phoneNumber } = req.params;

    if (!phoneNumber) {
        return res.status(400).json({ message: "Phone number is required." });
    }

    try {
        // Find all properties where the user has added or removed favorites
        const properties = await AddModel.find({
            $or: [
                { "favoriteRequests.phoneNumber": phoneNumber },
                { "favoriteRemoved.phoneNumber": phoneNumber }
            ]
        });

        // Format response data
        const favoriteAdded = properties
            .filter(property => property.favoriteRequests.some(fav => fav.phoneNumber === phoneNumber))
            .map(property => ({
                ppcId: property.ppcId,
                ownerPhoneNumber: property.phoneNumber, // Property owner's phone number
                propertyType: property.propertyType,
                price: property.price,
                city: property.city,
                addedAt: property.favoriteRequests.find(fav => fav.phoneNumber === phoneNumber)?.date,
                addedByPhoneNumber: phoneNumber // The user who added this property to favorites
            }));

        const favoriteRemoved = properties
            .filter(property => property.favoriteRemoved.some(fav => fav.phoneNumber === phoneNumber))
            .map(property => ({
                ppcId: property.ppcId,
                ownerPhoneNumber: property.phoneNumber, // Property owner's phone number
                propertyType: property.propertyType,
                price: property.price,
                city: property.city,
                removedAt: property.favoriteRemoved.find(fav => fav.phoneNumber === phoneNumber)?.removedAt,
                removedByPhoneNumber: phoneNumber // The user who removed this property from favorites
            }));

        return res.status(200).json({ favoriteAdded, favoriteRemoved });
    } catch (error) {
        return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
});



router.get("/favorite-removed-buyer/:phoneNumber", async (req, res) => {
    const { phoneNumber } = req.params;

    if (!phoneNumber) {
        return res.status(400).json({ message: "Phone number is required." });
    }

    try {
        // Fetch all properties posted by this user
        const properties = await AddModel.find({ postedUserPhoneNumber: phoneNumber });

        // Format the response with all favoriteRemoved entries
        const favoriteRemoved = properties.flatMap(property => 
            property.favoriteRemoved.map(fav => ({
                ppcId: property.ppcId,
                ownerPhoneNumber: property.postedUserPhoneNumber,
                removedByPhoneNumber: fav.phoneNumber,
                propertyType: property.propertyType,
                price: property.price,
                area: property.area,
                city: property.city,
                removedAt: fav.removedAt
            }))
        );

        return res.status(200).json({ favoriteRemoved });
    } catch (error) {
        return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
});











router.get("/remove-favorite-buyer", async (req, res) => {
    try {
        let { postedPhoneNumber } = req.query;

        if (!postedPhoneNumber) {
            return res.status(400).json({ message: "Posted user phone number is required." });
        }

        // Normalize phone number format for consistent querying
        postedPhoneNumber = postedPhoneNumber.replace(/\D/g, ""); // Remove non-numeric characters
        if (postedPhoneNumber.startsWith("91") && postedPhoneNumber.length === 12) {
            postedPhoneNumber = postedPhoneNumber.slice(2); // Convert '917878789090' → '7878789090'
        }

        // Fetch properties listed by the given owner
        const propertiesWithfavoriteRemoved = await AddModel.find({
            $or: [
                { phoneNumber: postedPhoneNumber },
                { phoneNumber: `+91${postedPhoneNumber}` },
                { phoneNumber: `91${postedPhoneNumber}` }
            ]
        });

        if (propertiesWithfavoriteRemoved.length === 0) {
            return res.status(404).json({ message: "No properties found for this owner." });
        }

        // Map properties to include details about the favorite requests and removed favorites
        const favoriteRemovedData = propertiesWithfavoriteRemoved.map(property => ({
            ppcId: property.ppcId,
            status: property.status,
            propertyMode: property.propertyMode,
            propertyType: property.propertyType,
            bedrooms:property.bedrooms,
            totalArea:property.totalArea,
            bestTimeToCall:property.bestTimeToCall,
            areaUnit:property.areaUnit,
            ownerShip:property.ownership,
            ownerName:property.ownerName,
            area: property.area,
            city: property.city,
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            price: property.price,
            photos: property.photos || [],
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            propertyDetails: property.propertyDetails || {}, // Property details
       
            removedFavoriteUserPhoneNumbers: (property.favoriteRemoved || []) // Ensure it's an array
                .map(fav => ({
                    phoneNumber: fav.phoneNumber,
                    removedAt: fav.removedAt
                })) // Get removed favorite users
        }));

        return res.status(200).json({
            message: "Properties with favorite requests fetched successfully.",
            favoriteRemovedData: favoriteRemovedData || [] // Ensure an array
        });
        

    } catch (error) {
        return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
});



router.get('/remove-favorite-owner', async (req, res) => {
    try {
      const { phoneNumber } = req.query;
  
      if (!phoneNumber) {
        return res.status(400).json({ message: "Phone number is required." });
      }
  
      // Normalize to last 10 digits
      const cleanPhone = phoneNumber.replace(/\D/g, '').slice(-10);
      const regex = new RegExp(`${cleanPhone}$`, 'i');
  
      // Fetch only properties where at least one favoriteRemoved entry matches the user
      const properties = await AddModel.find({
        favoriteRemoved: {
          $elemMatch: {
            phoneNumber: { $regex: regex }
          }
        }
      });
  
      if (!properties.length) {
        return res.status(404).json({ message: "No removed favorite properties found for this phone number." });
      }
  
      // Build clean response with only relevant favoriteRemoved entries
      const removedByMe = await ppcRemovedPpcIds(phoneNumber); // cards this person removed from their own list
      const favoriteRemovedData = properties.map((property) => {
        const matchedRemovals = property.favoriteRemoved.filter(entry =>
          regex.test(entry.phoneNumber)
        );
  
        return {
          ppcId: property.ppcId,
          postedUserPhoneNumber: property.phoneNumber,
          removedFavoriteUserPhoneNumbers: matchedRemovals.map(entry => entry.phoneNumber),
          propertyMode: property.propertyMode,
          propertyType: property.propertyType,
          bedrooms: property.bedrooms,
          totalArea: property.totalArea,
          bestTimeToCall: property.bestTimeToCall,
          areaUnit: property.areaUnit,
          ownerShip: property.ownership,
          ownerName: property.ownerName,
          area: property.area,
          city: property.city,
          createdAt: property.createdAt,
          updatedAt: property.updatedAt,
          price: property.price,
          status: removedByMe.has(Number(property.ppcId)) ? 'delete' : property.status, // see PpcDetailRemoved
          photos: property.photos || [],
        };
      });
  
      return res.status(200).json({
        message: "Favorite removed properties fetched successfully",
        favoriteRemovedData,
        count: favoriteRemovedData.length
      });
  
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });
  

router.put("/favoriteRemoved/delete/:ppcId/:favoriteUserPhone", async (req, res) => {
    try {
        const { ppcId, favoriteUserPhone } = req.params;

        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        property.favoriteRemoved = property.favoriteRemoved.filter(
            (fav) => fav.phoneNumber !== favoriteUserPhone
        );

        await property.save();

        return res.status(200).json({
            message: "Favorite request removed successfully.",
        });
    } catch (error) {
        return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
});

router.put("/favoriteRemoved/undo/:ppcId/:favoriteUserPhone", async (req, res) => {
    try {
        const { ppcId, favoriteUserPhone } = req.params;

        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Remove from removed list
        property.favoriteRemoved = property.favoriteRemoved.filter(
            (fav) => fav.phoneNumber !== favoriteUserPhone
        );

        await property.save();

        return res.status(200).json({
            message: "Favorite request restored successfully.",
        });
    } catch (error) {
        return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
});


router.get('/get-favorite-owner', async (req, res) => {
    try {
      const { phoneNumber } = req.query;
  
      if (!phoneNumber) {
        return res.status(400).json({ message: "Phone number is required." });
      }
  
      const cleanPhone = phoneNumber.replace(/\D/g, '').slice(-10); // Normalize to last 10 digits
      const regex = new RegExp(`${cleanPhone}$`, 'i');
  
      // Find properties where favoriteRequests includes this user
      const properties = await AddModel.find({
        favoriteRequests: {
          $elemMatch: {
            phoneNumber: { $regex: regex }
          }
        }
      });
  
      if (properties.length === 0) {
        return res.status(404).json({ message: "No favorite properties found for this phone number." });
      }
  
      // Filter favoriteRequests to include only matching phone numbers
      const removedByMe = await ppcRemovedPpcIds(phoneNumber); // cards this person removed from their own list
      const favoriteRequestsData = properties.map((property) => {
        const matchingFavorites = property.favoriteRequests.filter(fav =>
          regex.test(fav.phoneNumber)
        );
  
        return {
          ppcId: property.ppcId,
          postedUserPhoneNumber: property.phoneNumber,
          favoritedUserPhoneNumbers: matchingFavorites.map(fav => fav.phoneNumber),
          propertyMode: property.propertyMode,
          propertyType: property.propertyType,
          area: property.area,
          city: property.city,
          postedBy:property.postedBy,
          totalArea:property.totalArea,
                              bedrooms:property.bedrooms,
  views:property.views,
                              floorNo:property.floorNo,
          areaUnit:property.areaUnit,
          createdAt: property.createdAt,
          updatedAt: property.updatedAt,
          price: property.price,
          status: removedByMe.has(Number(property.ppcId)) ? 'delete' : property.status, // see PpcDetailRemoved
          photos: property.photos || [],
        };
      });
  
      return res.status(200).json({
        message: "Favorite requests fetched successfully.",
        favoriteRequestsData,
        count: favoriteRequestsData.length
      });
  
    } catch (error) {
      return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
  });
  


router.get("/get-favorite-buyer", async (req, res) => {
    try {
        let { postedPhoneNumber } = req.query;

        if (!postedPhoneNumber) {
            return res.status(400).json({ message: "Posted user phone number is required." });
        }

        // Normalize phone number
        postedPhoneNumber = postedPhoneNumber.replace(/\D/g, "");
        if (postedPhoneNumber.startsWith("91") && postedPhoneNumber.length === 12) {
            postedPhoneNumber = postedPhoneNumber.slice(2);
        }

        // Fetch only properties listed by the owner and where favoriteRequests is not empty
        const propertiesWithFavoriteRequests = await AddModel.find({
            $and: [
                {
                    $or: [
                        { phoneNumber: postedPhoneNumber },
                        { phoneNumber: `+91${postedPhoneNumber}` },
                        { phoneNumber: `91${postedPhoneNumber}` }
                    ]
                },
                { favoriteRequests: { $exists: true, $ne: [] } }
            ]
        });

        if (propertiesWithFavoriteRequests.length === 0) {
            return res.status(404).json({ message: "No favorite requests found for this user." });
        }

        // Build response data
        const favoriteRequestsData = propertiesWithFavoriteRequests.map(property => ({
            ppcId: property.ppcId,
            status: property.status,
            propertyMode: property.propertyMode,
            propertyType: property.propertyType,
            area: property.area,
            postedBy:property.postedBy,
          totalArea:property.totalArea,
                              bedrooms:property.bedrooms,
          areaUnit:property.areaUnit,
            city: property.city,
            state:property.state,
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            price: property.price,
            photos: property.photos || [],
            postedUserPhoneNumber: property.phoneNumber,
            propertyDetails: property.propertyDetails || {},
            favoritedUsersPhoneNumbers: (property.favoriteRequests || [])
                .filter(req => req.phoneNumber)
                .map(req => req.phoneNumber)
        }));

        return res.status(200).json({
            message: "Properties with favorite requests fetched successfully.",
            favoriteRequestsData
        });

    } catch (error) {
        return res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
});


router.put("/favorite/delete/:ppcId/:favoriteUser", async (req, res) => {
    try {
        const { ppcId, favoriteUser } = req.params;

        const property = await AddModel.findOne({ ppcId });
        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Remove the favorite request from the array
        property.favoriteRequests = property.favoriteRequests.filter(req => req.phoneNumber !== favoriteUser);

        await property.save();

        return res.status(200).json({ message: "Favorite request deleted successfully." });

    } catch (error) {
        return res.status(500).json({ message: "Error deleting favorite request.", error: error.message });
    }
});

// 📌 PUT: Undo a Deleted Favorite Buyer Request
router.put("/favorite/undo/:ppcId/:favoriteUser", async (req, res) => {
    try {
        const { ppcId, favoriteUser } = req.params;

        const property = await AddModel.findOne({ ppcId });
        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Ensure the favorite request isn't duplicated
        if (!property.favoriteRequests.some(req => req.phoneNumber === favoriteUser)) {
            property.favoriteRequests.push({ phoneNumber: favoriteUser });
        }

        await property.save();

        return res.status(200).json({
            message: "Favorite request restored successfully.",
            property
        });

    } catch (error) {
        return res.status(500).json({ message: "Error restoring favorite request.", error: error.message });
    }
});



router.get('/get-all-favorite-requests', async (req, res) => {
    try {
        // Fetch all properties where favorite requests exist
        const propertiesWithFavorites = await AddModel.find({ favoriteRequests: { $exists: true, $ne: [] } });

        // If no favorite properties are found
        if (propertiesWithFavorites.length === 0) {
            return res.status(404).json({ message: 'No favorite properties found.' });
        }

        // Extracting favorite request details for owners
        const favoriteRequestsData = propertiesWithFavorites.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            favoritedUserPhoneNumbers: property.favoriteRequests.map(fav => fav.phoneNumber),
            propertyMode: property.propertyMode, // Rent/Sale
            propertyType: property.propertyType, // House/Apartment
            price: property.price,
              postedBy:property.postedBy,
          totalArea:property.totalArea,
                              bedrooms:property.bedrooms,
          areaUnit:property.areaUnit, // Property price
            area: property.area,
            views: property.views || 0, // Default views to 0 if missing
            createdAt: property.createdAt,
            updatedAt: property.updatedAt,
            status: property.status  ,
            photos: property.photos || [],  
        }));

        // Extracting favorite request details for buyers
        const propertiesData = propertiesWithFavorites.map(property => ({
            ppcId: property.ppcId,
            postedUserPhoneNumber: property.phoneNumber, // Property owner's phone number
            propertyDetails: property.propertyDetails || 'No details available', // Fallback value
            favoritedUsers: property.favoriteRequests.map(fav => fav.phoneNumber),
            views: property.views || 0,
            createdAt: property.createdAt,
              postedBy:property.postedBy,
          totalArea:property.totalArea,
                              bedrooms:property.bedrooms,
          areaUnit:property.areaUnit,
            updatedAt: property.updatedAt,
            status: property.status  ,
            photos: property.photos || [],  
        }));

        return res.status(200).json({
            message: 'Favorite request data fetched successfully',
            favoriteRequestsData,
            propertiesData
        });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});




router.get("/get-all-favorite-removed", async (req, res) => {
  try {
      // Fetch all properties where `favoriteRemoved` contains entries
      const properties = await AddModel.find({ "favoriteRemoved.0": { $exists: true } });

      // Format the response data
      const favoriteRemovedData = properties.map((property) => ({
        ppcId: property.ppcId,
        postedUserPhoneNumber: property.phoneNumber,
          ownerName: property.ownerName,
          propertyMode: property.propertyMode,
          propertyType: property.propertyType,
          price: property.price,
            postedBy:property.postedBy,
          totalArea:property.totalArea,
                              bedrooms:property.bedrooms,
          areaUnit:property.areaUnit,
          area: property.area,
          city: property.city,
          createdAt: property.createdAt,
          updatedAt: property.updatedAt,
          favoriteRemoved: property.favoriteRemoved.map((fav) => ({
              phoneNumber: fav.phoneNumber,
              removedAt: fav.removedAt,
          })),
      }));

      res.status(200).json({
          message: "Favorite removed data fetched successfully!",
          data: favoriteRemovedData,
      });
  } catch (error) {
      res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
});



router.delete("/delete-favorite-remove/:ppcId", async (req, res) => {
  const { ppcId } = req.params;

  if (!ppcId) {
    return res.status(400).json({ message: "Property ID is required" });
  }

  try {
    // Find and delete the property by `ppcId`
    const property = await AddModel.findOneAndDelete({ ppcId });

    if (!property) {
      return res.status(404).json({ message: "Property not found" });
    }

    res.status(200).json({
      message: "Property deleted successfully!",
      deletedProperty: {
        ppcId: property.ppcId,
        ownerName: property.ownerName,
        propertyMode: property.propertyMode,
        propertyType: property.propertyType,
        price: property.price,
        area: property.area,
        city: property.city,
          postedBy:property.postedBy,
          totalArea:property.totalArea,
                              bedrooms:property.bedrooms,
          areaUnit:property.areaUnit,
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
});

// Delete a favorite request for a specific property (ppcId)
router.delete('/delete-favorite/:ppcId', async (req, res) => {
    try {
        const { ppcId } = req.params;  // Extract PPC ID from URL params

        // Update the property by pulling out the favoriteRequests entry
        const updatedProperty = await AddModel.findOneAndUpdate(
            { ppcId },
            { $pull: { favoriteRequests: { phoneNumber: { $exists: true } } } },
            { new: true }
        );

        if (!updatedProperty) {
            return res.status(404).json({ message: 'Property not found or no favorite request to delete.' });
        }

        return res.status(200).json({ message: 'Favorite request removed successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});





// **************** Delete And Undo Property Actions *****************


// Delete property endpoint
router.post('/delete-detail-property', async (req, res) => {
    const { ppcId, phoneNumber } = req.body;

    try {
      // No ppcId -> nothing to act on (findOne({ ppcId: undefined }) would
      // otherwise match the first property that has no ppcId).
      if (ppcId === undefined || ppcId === null || String(ppcId).trim() === '') {
        return res.status(404).json({ message: 'Property not found.' });
      }
      // Find the property by its ppcId and phoneNumber
      const property = await AddModel.findOne({ ppcId });
  
      if (!property) {
        return res.status(404).json({ message: 'Property not found.' });
      }
  
      // Check if the user's phone number is in the interestRequests array
      const userInterestIndex = property.interestRequests.findIndex(request => request.phoneNumber === phoneNumber);
      if (userInterestIndex !== -1) {
        // If the user is interested, remove their interest or handle as needed
        property.interestRequests.splice(userInterestIndex, 1);  // Remove the user's interest
      }
  
      // NOTE (15 Dec 2026): the property's own status is no longer touched (this
      // used to set status = 'delete', taking the listing down for everyone).
      // Only the caller's own interest entry (above) is removed, and the
      // removal is remembered for this person (PpcDetailRemoved).
      if (userInterestIndex !== -1) {
        await property.save();
      }

      const p10 = ppcPhone10(phoneNumber);
      if (p10 && Number.isFinite(Number(property.ppcId))) {
        try {
          await PpcDetailRemoved.updateOne(
            { phone: p10, ppcId: Number(property.ppcId) },
            { $set: { removedAt: new Date() } },
            { upsert: true }
          );
        } catch (e) {
          console.error('[delete-detail-property] marker write failed:', e.message);
        }
      }

      // Send the updated property as a response
      res.status(200).json({ message: 'Property removed successfully.', property });
    } catch (error) {
      res.status(500).json({ message: 'Error removing property.' });
    }
  });
  



// Undo delete property endpoint
router.post('/undo-delete-detail', async (req, res) => {
    const { ppcId, phoneNumber } = req.body;

    try {
      // No ppcId -> nothing to act on (findOne({ ppcId: undefined }) would
      // otherwise match the first property that has no ppcId).
      if (ppcId === undefined || ppcId === null || String(ppcId).trim() === '') {
        return res.status(404).json({ message: 'Property not found.' });
      }
      // Find the property by its ppcId
      const property = await AddModel.findOne({ ppcId });
  
      if (!property) {
        return res.status(404).json({ message: 'Property not found.' });
      }
  
      // NOTE (15 Dec 2026): the property's own status is no longer touched (this
      // used to force status = 'incomplete', which hid a live listing).
      // Re-add the caller's interest entry as before (only when we know who is
      // asking; without a phone this used to push an empty interest entry).
      const hasPhone = phoneNumber !== undefined && phoneNumber !== null && String(phoneNumber).trim() !== '';
      if (hasPhone && !property.interestRequests.some(request => request.phoneNumber === phoneNumber)) {
        property.interestRequests.push({ phoneNumber, date: new Date() });
        await property.save();
      }

      const p10 = ppcPhone10(phoneNumber);
      if (p10) {
        try {
          await PpcDetailRemoved.deleteMany({ phone: p10, ppcId: Number(property.ppcId) });
        } catch (e) {
          console.error('[undo-delete-detail] marker clear failed:', e.message);
        }
      }

      // Send the updated property as a response
      res.status(200).json({ message: 'Property status reverted successfully!', property });
    } catch (error) {
      res.status(500).json({ message: 'Error undoing property status.' });
    }
  });
  
// // ********

router.put("/interest/delete/:ppcId/:phoneNumber", async (req, res) => {
    try {
      const { ppcId, phoneNumber } = req.params;
  
      const property = await AddModel.findOne({ ppcId });
  
      if (!property) {
        return res.status(404).json({ message: "Property not found." });
      }
  
      // Find the interest request related to the phoneNumber
      const interestIndex = property.interestRequests.findIndex(
        (req) => req.phoneNumber === phoneNumber
      );
  
      if (interestIndex === -1) {
        return res.status(404).json({ message: "Interest request not found." });
      }
  
      property.interestRequests.splice(interestIndex, 1); // Remove the specific request

      // NOTE: only the interest entry is removed; the property's status is left
      // as it is (this used to set status = "delete" on the last interest).

      await property.save();
  
      res.status(200).json({ message: "Interest request removed successfully.", property });
    } catch (error) {
      res.status(500).json({ message: "Error deleting interest request.", error: error.message });
    }
  });


  
  router.put("/interest/undo/:ppcId/:phoneNumber", async (req, res) => {
    try {
      const { ppcId, phoneNumber } = req.params;
  
      const property = await AddModel.findOne({ ppcId });
  
      if (!property) {
        return res.status(404).json({ message: "Property not found." });
      }
  
    //   if (!property.previousStatus) {
    //     return res.status(400).json({ message: "No previous status found to restore." });
    //   }
  
      // Restore the interest request if it was deleted
      if (!property.interestRequests.some((req) => req.phoneNumber === phoneNumber)) {
        property.interestRequests.push({ phoneNumber, date: new Date() });
      }
      // NOTE: the property's status is not touched (it used to be set to
      // previousStatus, which interest delete never saved -> status was wiped).

      await property.save();
  
      res.status(200).json({ message: "Interest request restored successfully!", property });
    } catch (error) {
      res.status(500).json({ message: "Error restoring interest request.", error: error.message });
    }
  });

//   -------------help -------------



router.put("/help/delete/:ppcId/:phoneNumber", async (req, res) => {
    try {
        const { ppcId, phoneNumber } = req.params;

        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Find the help request to delete
        const helpIndex = property.helpRequests.findIndex(req => req.phoneNumber === phoneNumber);

        if (helpIndex === -1) {
            return res.status(404).json({ message: "Help request not found." });
        }

        // Remove the help request
        property.helpRequests.splice(helpIndex, 1);

        // NOTE: only the help entry is removed; the property's status and
        // previousStatus are left as they are (this used to save previousStatus
        // and set status = "delete" on the last help request).

        await property.save();

        res.status(200).json({ message: "Help request removed successfully.", property });
    } catch (error) {
        res.status(500).json({ message: "Error deleting help request.", error: error.message });
    }
});


router.put("/help/undo/:ppcId/:phoneNumber", async (req, res) => {
    try {
        const { ppcId, phoneNumber } = req.params;

        const property = await AddModel.findOne({ ppcId });

        if (!property) {
            return res.status(404).json({ message: "Property not found." });
        }

        // Check if the request already exists
        if (!property.helpRequests.some(req => req.phoneNumber === phoneNumber)) {
            property.helpRequests.push({ phoneNumber, date: new Date() });
        }

        // NOTE: the property's status is not touched (it used to be restored from
        // previousStatus, which could re-open a listing the owner had removed).

        await property.save();

        res.status(200).json({ message: "Help request restored successfully!", property });
    } catch (error) {
        res.status(500).json({ message: "Error restoring help request.", error: error.message });
    }
});


  
module.exports = router;
