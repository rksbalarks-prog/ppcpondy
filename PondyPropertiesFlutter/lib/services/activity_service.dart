import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show visibleForTesting;

import '../core/api_client.dart';
import '../models/misc_models.dart';
import 'response_utils.dart';

/// Which side of a transaction a list screen shows.
///
/// The backend's naming is the opposite of what you'd guess, and the React
/// routes follow it, so we keep the same convention:
///   * `…-buyer`  endpoints answer "which BUYERS acted on MY property"
///     (i.e. what the OWNER MENU shows)
///   * `…-owner`  endpoints answer "which OWNERS' properties did I act on"
///     (i.e. what the BUYER MENU shows)
enum ActivitySide { ownerMenu, buyerMenu }

/// One entry in the Owner/Buyer menu: a title, the endpoint that lists it, and
/// the optional soft-delete/undo endpoints its rows support.
class ActivityFeed {
  const ActivityFeed({
    required this.key,
    required this.title,
    required this.path,
    this.queryKey = 'phoneNumber',
    this.pathParam = false,
    this.deletePath,
    this.undoPath,
    this.emptyText,
    this.phonesKey,
  });

  final String key;
  final String title;

  /// Endpoint template; `{phone}` is substituted.
  final String path;

  /// Query-string parameter name when [pathParam] is false.
  final String queryKey;

  /// True when the phone number goes in the path instead of the query.
  final bool pathParam;

  /// Soft-delete / undo templates (all PUT, like the web). Substituted:
  /// `{phone}` = signed-in user, `{ppcId}` = the row's property,
  /// `{who}` = the other party on the row (the buyer, on Owner-menu lists).
  final String? deletePath;
  final String? undoPath;

  final String? emptyText;

  /// Owner-menu routes answer ONE row per property with the buyers' numbers in
  /// a list field (`interestedUsers`, `favoritedUsersPhoneNumbers`, ...). The
  /// rows are expanded to one entry per buyer so each can be called/removed.
  final String? phonesKey;

  String resolve(String template, String phone,
          {String? ppcId, String? who}) =>
      template
          .replaceAll('{phone}', Uri.encodeComponent(phone))
          .replaceAll('{ppcId}', Uri.encodeComponent(ppcId ?? ''))
          .replaceAll('{who}', Uri.encodeComponent(who ?? ''));
}

/// Loads the Owner-menu / Buyer-menu activity lists.
class ActivityService {
  ActivityService._();

  static final _api = ApiClient.instance;

  // Remove/undo calls the server's PUT /<x>/delete|undo/:ppcId/:userPhone
  // routes, which edit only that request entry. (The interest / help /
  // sold-out / report routes used to also rewrite the whole property's status;
  // the server stopped doing that on 15 Dec 2026, so they are offered again.)

  /// Owner menu — people who acted on the signed-in user's properties.
  static const List<ActivityFeed> ownerFeeds = [
    ActivityFeed(
      key: 'interestedBuyers',
      title: 'Interested Buyers',
      path: '/get-interest-buyers',
      queryKey: 'postedPhoneNumber',
      phonesKey: 'interestedUsers',
      deletePath: '/interest/delete/{ppcId}/{who}',
      undoPath: '/interest/undo/{ppcId}/{who}',
      emptyText: 'No buyer has sent you interest yet.',
    ),
    ActivityFeed(
      key: 'matchedBuyers',
      title: 'Matched Buyers',
      path: '/fetch-matched-datas-buyer-payment',
      emptyText: 'No matching buyers found for your properties yet.',
    ),
    ActivityFeed(
      key: 'offersFromBuyers',
      title: 'Offers From Buyers',
      path: '/offers/buyer/{phone}',
      pathParam: true,
      deletePath: '/offers/delete/{ppcId}/{who}',
      undoPath: '/offers/undo/{ppcId}/{who}',
      emptyText: 'No offers received yet.',
    ),
    ActivityFeed(
      key: 'contactedBuyers',
      title: 'Contacted Buyers',
      path: '/get-contact-buyer',
      queryKey: 'postedPhoneNumber',
      phonesKey: 'contactRequestersPhoneNumbers',
      emptyText: 'No buyer has viewed your contact details yet.',
    ),
    ActivityFeed(
      key: 'photoRequestedBuyers',
      title: 'Photo Requested Buyers',
      path: '/photo-requests/buyer/{phone}',
      pathParam: true,
      deletePath: '/photo-requests/delete/{ppcId}/{who}',
      undoPath: '/photo-requests/undo/{ppcId}/{who}',
      emptyText: 'No photo requests received.',
    ),
    ActivityFeed(
      key: 'shortlistedBuyers',
      title: 'Shortlisted Buyers',
      path: '/get-favorite-buyer',
      queryKey: 'postedPhoneNumber',
      phonesKey: 'favoritedUsersPhoneNumbers',
      deletePath: '/favorite/delete/{ppcId}/{who}',
      undoPath: '/favorite/undo/{ppcId}/{who}',
      emptyText: 'No buyer has shortlisted your properties yet.',
    ),
    ActivityFeed(
      key: 'viewedBuyers',
      title: 'Viewed Buyers',
      path: '/property-buyer-viewed',
      emptyText: 'No views on your properties yet.',
    ),
    ActivityFeed(
      key: 'soldOutBuyers',
      title: 'Sold-Out Reports',
      path: '/get-soldout-buyer',
      queryKey: 'postedPhoneNumber',
      phonesKey: 'soldOutRequestersPhoneNumbers',
      deletePath: '/soldout/delete/{ppcId}/{who}',
      undoPath: '/soldout/undo/{ppcId}/{who}',
      emptyText: 'No sold-out reports.',
    ),
    ActivityFeed(
      key: 'reportedBuyers',
      title: 'Reported By Buyers',
      path: '/get-reportproperty-buyer',
      queryKey: 'postedPhoneNumber',
      phonesKey: 'reportPropertyRequestersPhoneNumbers',
      deletePath: '/reportproperty/delete/{ppcId}/{who}',
      undoPath: '/reportproperty/undo/{ppcId}/{who}',
      emptyText: 'No reports on your properties.',
    ),
    ActivityFeed(
      key: 'helpBuyers',
      title: 'Help Requests From Buyers',
      path: '/get-help-as-buyer',
      queryKey: 'postedPhoneNumber',
      phonesKey: 'helpRequestersPhoneNumbers',
      deletePath: '/help/delete/{ppcId}/{who}',
      undoPath: '/help/undo/{ppcId}/{who}',
      emptyText: 'No help requests received.',
    ),
    // NB the address routes are named the other way round from the rest:
    // /address-requests/buyer/:phone = requests on MY properties (web
    // AddressRequestBuyer.jsx, "Address Requested Buyers").
    ActivityFeed(
      key: 'addressRequestsOwner',
      title: 'Address Requests',
      path: '/address-requests/buyer/{phone}',
      pathParam: true,
      deletePath: '/address-requests/delete/{ppcId}',
      undoPath: '/address-requests/undo/{ppcId}',
      emptyText: 'No address requests received.',
    ),
  ];

  /// Buyer menu — the signed-in user's own activity on other listings.
  static const List<ActivityFeed> buyerFeeds = [
    ActivityFeed(
      key: 'mySentInterest',
      title: 'My Sent Interest',
      path: '/get-interest-owner',
      deletePath: '/interest/delete/{ppcId}/{phone}',
      undoPath: '/interest/undo/{ppcId}/{phone}',
      emptyText: "You haven't sent interest to any property yet.",
    ),
    ActivityFeed(
      key: 'myMatchedProperties',
      title: 'My Matched Properties',
      path: '/fetch-owner-matched-properties',
      emptyText: 'No properties match your requirements yet.',
    ),
    ActivityFeed(
      key: 'myPhotoRequests',
      title: 'My Photo Requests',
      path: '/photo-requests/owner/{phone}',
      pathParam: true,
      deletePath: '/photo-requests/delete/{ppcId}/{phone}',
      undoPath: '/photo-requests/undo/{ppcId}/{phone}',
      emptyText: "You haven't requested photos yet.",
    ),
    ActivityFeed(
      key: 'myContacted',
      title: 'My Contacted Properties',
      path: '/get-contact-owner',
      emptyText: "You haven't contacted any owner yet.",
    ),
    ActivityFeed(
      key: 'myOffers',
      title: 'My Offers',
      path: '/offers/owner/{phone}',
      pathParam: true,
      deletePath: '/offers/delete/{ppcId}/{phone}',
      undoPath: '/offers/undo/{ppcId}/{phone}',
      emptyText: "You haven't made any offers yet.",
    ),
    ActivityFeed(
      key: 'myShortlist',
      title: 'My Shortlisted Properties',
      path: '/get-favorite-owner',
      deletePath: '/favorite/delete/{ppcId}/{phone}',
      undoPath: '/favorite/undo/{ppcId}/{phone}',
      emptyText: 'Your shortlist is empty.',
    ),
    ActivityFeed(
      key: 'myShortlistRemoved',
      title: 'Removed From Shortlist',
      // Web FavoriteRemovedOwner.jsx; this used to re-list the live shortlist.
      path: '/remove-favorite-owner',
      deletePath: '/favoriteRemoved/delete/{ppcId}/{phone}',
      undoPath: '/favoriteRemoved/undo/{ppcId}/{phone}',
      emptyText: 'Nothing removed from your shortlist.',
    ),
    // "My Last Viewed" and "My Most Viewed" return whole property documents, so
    // they render as property cards via PropertyFeedScreen (FeedSource.lastViewed
    // / .mostViewed) rather than through this activity-row list.
    ActivityFeed(
      key: 'mySoldOutReports',
      title: 'My Sold-Out Reports',
      path: '/get-soldOut-owner',
      deletePath: '/soldout/delete/{ppcId}/{phone}',
      undoPath: '/soldout/undo/{ppcId}/{phone}',
      emptyText: "You haven't reported any property as sold out.",
    ),
    ActivityFeed(
      key: 'myReports',
      title: 'My Reported Properties',
      path: '/get-reportProperty-owner',
      deletePath: '/reportproperty/delete/{ppcId}/{phone}',
      undoPath: '/reportproperty/undo/{ppcId}/{phone}',
      emptyText: "You haven't reported any property.",
    ),
    ActivityFeed(
      key: 'myHelpRequests',
      title: 'My Help Requests',
      path: '/get-help-as-owner',
      deletePath: '/help/delete/{ppcId}/{phone}',
      undoPath: '/help/undo/{ppcId}/{phone}',
      emptyText: "You haven't requested help yet.",
    ),
    // The /user-call/* routes do not exist on the PPC server (the web's
    // MyCalledList.jsx 404s too); the list shows its empty state until they do.
    ActivityFeed(
      key: 'myCalls',
      title: 'My Called List',
      path: '/user-call/property-owner/{phone}',
      pathParam: true,
      emptyText: "You haven't called any owner yet.",
    ),
    // /address-requests/owner/:phone = requests I sent (web
    // AddressRequestOwner.jsx, "My Address Requests").
    ActivityFeed(
      key: 'addressRequestsBuyer',
      title: 'My Address Requests',
      path: '/address-requests/owner/{phone}',
      pathParam: true,
      deletePath: '/address-requests/delete/{ppcId}',
      undoPath: '/address-requests/undo/{ppcId}',
      emptyText: "You haven't requested any address.",
    ),
  ];

  static ActivityFeed? feedByKey(String key) {
    for (final f in [...ownerFeeds, ...buyerFeeds]) {
      if (f.key == key) return f;
    }
    return null;
  }

  static Future<List<ActivityEntry>> load(
    ActivityFeed feed,
    String phoneNumber,
  ) async {
    dynamic body;
    try {
      body = feed.pathParam
          ? await _api.get(feed.resolve(feed.path, phoneNumber))
          : await _api.get(feed.path, query: {feed.queryKey: phoneNumber});
    } on ApiException catch (e) {
      // Every one of these routes answers "nothing yet" with a 404.
      if (e.statusCode == 404) return const [];
      rethrow;
    }
    return expand(feed, asList(body)).map(ActivityEntry.fromJson).toList();
  }

  /// Flatten the per-property aggregate rows into one row per buyer/view.
  @visibleForTesting
  static List<Map<String, dynamic>> expand(
    ActivityFeed feed,
    List<Map<String, dynamic>> rows,
  ) {
    final out = <Map<String, dynamic>>[];
    for (final row in rows) {
      // /property-buyer-viewed: { viewerPhoneNumber, viewedProperties: [...] }
      final viewed = row['viewedProperties'];
      if (viewed is List) {
        for (final v in viewed.whereType<Map>()) {
          out.add({
            ...Map<String, dynamic>.from(v),
            'phoneNumber': row['viewerPhoneNumber'],
          });
        }
        continue;
      }
      final key = feed.phonesKey;
      final phones = key == null ? null : row[key];
      if (phones is List) {
        for (final p in phones) {
          final phone = (p is Map ? p['phoneNumber'] : p)?.toString().trim();
          if (phone == null || phone.isEmpty || phone == 'undefined') continue;
          out.add({...row, 'phoneNumber': phone});
        }
        continue;
      }
      out.add(row);
    }
    return out;
  }

  /// Address requests are keyed by ppcId only, so without this the server
  /// acts on whichever requester's record comes first. Name the exact
  /// request (its id, else the requester's phone); other routes get null.
  static Map<String, dynamic>? _addressTarget(String path, ActivityEntry entry) {
    if (!path.startsWith('/address-requests/')) return null;
    final id = (entry.raw['requestId'] ?? '').toString();
    if (RegExp(r'^[a-f0-9]{24}$', caseSensitive: false).hasMatch(id)) {
      return {'requestId': id};
    }
    final phone = (entry.raw['requesterPhoneNumber'] ?? '').toString();
    if (RegExp(r'\d{10}').hasMatch(phone)) {
      return {'requesterPhoneNumber': phone};
    }
    return null;
  }

  static Future<void> softDelete(
    ActivityFeed feed,
    String phoneNumber,
    ActivityEntry entry,
  ) async {
    final path = feed.deletePath;
    if (path == null) return;
    await _api.put(feed.resolve(path, phoneNumber,
            ppcId: entry.ppcId, who: entry.phone),
        data: _addressTarget(path, entry));
  }

  static Future<void> undoDelete(
    ActivityFeed feed,
    String phoneNumber,
    ActivityEntry entry,
  ) async {
    final path = feed.undoPath;
    if (path == null) return;
    await _api.put(feed.resolve(path, phoneNumber,
            ppcId: entry.ppcId, who: entry.phone),
        data: _addressTarget(path, entry));
  }

  /// Accept / reject an offer (Offers From Buyers): PUT with
  /// `{ ppcId, buyerPhoneNumber }`, as OfferBuyer.jsx does.
  static Future<void> respondToOffer({
    required String ppcId,
    required String buyerPhoneNumber,
    required bool accept,
  }) =>
      _api.put(accept ? '/accept-offer' : '/reject-offer', data: {
        'ppcId': ppcId,
        'buyerPhoneNumber': buyerPhoneNumber,
      });

  /// Owner answering a photo request: PUT multipart `photo` to
  /// /photos/send/:ppcId/:requesterPhoneNumber (PhotoRequestBuyer.jsx).
  static Future<void> sendPhoto({
    required String ppcId,
    required String requesterPhoneNumber,
    required MultipartFile photo,
  }) =>
      _api.putMultipart(
        '/photos/send/${Uri.encodeComponent(ppcId)}/'
        '${Uri.encodeComponent(requesterPhoneNumber)}',
        FormData.fromMap({'photo': photo}),
      );

  static Future<void> rejectPhotoRequest({
    required String ppcId,
    required String requesterPhoneNumber,
  }) =>
      _api.put('/photo-requests/reject/${Uri.encodeComponent(ppcId)}',
          data: {'requesterPhoneNumber': requesterPhoneNumber});

  /// Owner sharing the address after an address request (keyed by ppcId).
  static Future<void> sendAddress(String ppcId) =>
      _api.put('/address-requests/send/${Uri.encodeComponent(ppcId)}');
}
