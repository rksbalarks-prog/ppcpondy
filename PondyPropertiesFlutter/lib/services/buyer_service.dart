import '../core/api_client.dart';
import '../core/formatters.dart';
import '../models/buyer_assistance.dart';
import '../models/misc_models.dart';
import 'response_utils.dart';

/// Buyer-assistance (buyer requirement) endpoints — ports BuyerAssistance.jsx,
/// BuyerLists.jsx, BuyerList.jsx and the "Buyer Menu" screens.
class BuyerService {
  BuyerService._();

  static final _api = ApiClient.instance;

  /// Public buyer list shown under the "Buyer List" top-bar tab.
  static Future<List<BuyerAssistance>> fetchAll() async {
    final body = await _api.get('/get-buyerAssistances');
    return _sorted(asList(body));
  }

  /// Only the records an admin has activated.
  static Future<List<BuyerAssistance>> fetchActive() async {
    try {
      final body = await _api.get('/baActive-buyerAssistance-all-plans');
      final items = _sorted(asList(body));
      if (items.isNotEmpty) return items;
    } catch (_) {}
    final all = await fetchAll();
    return all.where((b) => b.isActive).toList();
  }

  /// The signed-in user's own requirements.
  ///
  /// The route matches `phoneNumber` exactly. The web saves the full
  /// `+91XXXXXXXXXX` login number, while this app's form pre-fills the bare
  /// 10 digits, so ask for both spellings and merge.
  static Future<List<BuyerAssistance>> fetchMine(String phoneNumber) async {
    final rows = <Map<String, dynamic>>[];
    final seen = <String>{};
    for (final phone in _phoneSpellings(phoneNumber)) {
      final body = await _api.get('/get-buyerAssistance', query: {
        'phoneNumber': phone,
      });
      for (final row in asList(body)) {
        final key = (row['_id'] ?? row['ba_id'] ?? row.hashCode).toString();
        if (seen.add(key)) rows.add(row);
      }
    }
    return _sorted(rows);
  }

  static List<String> _phoneSpellings(String phoneNumber) {
    final digits = Fmt.plainPhone(phoneNumber);
    return {phoneNumber, if (digits.isNotEmpty) digits}.toList();
  }

  static Future<BuyerAssistance?> fetchById(String baId) async {
    try {
      final json = asObject(await _api.get('/fetch-buyerAssistance/$baId'));
      if (json != null && json.isNotEmpty) return BuyerAssistance(json);
    } catch (_) {}
    try {
      final json = asObject(await _api.get('/get-buyerAssistance/$baId'));
      if (json != null && json.isNotEmpty) return BuyerAssistance(json);
    } catch (_) {}
    return null;
  }

  static Future<int> countMine(String phoneNumber) async {
    // Same two spellings as [fetchMine]; each record matches exactly one.
    var total = 0;
    for (final phone in _phoneSpellings(phoneNumber)) {
      try {
        total += asCount(await _api.get('/count-buyerAssistance/$phone'));
      } catch (_) {}
    }
    return total;
  }

  static Future<void> create(Map<String, dynamic> payload) =>
      _api.post('/add-buyerAssistance', data: payload);

  static Future<void> update(String baId, Map<String, dynamic> payload) =>
      _api.put('/update-buyerAssistance/$baId', data: payload);

  static Future<void> remove(String baId) =>
      _api.delete('/delete-buyerAssistance/$baId');

  /// "Send interest" against a buyer requirement.
  static Future<void> sendInterest({
    required String baId,
    required String phoneNumber,
  }) =>
      _api.post('/buyer-assistance-interests', data: {
        'ba_id': baId,
        'phoneNumber': phoneNumber,
      });

  /// Interests this user has sent to buyer requirements.
  ///
  /// The route filters on `?phone=` (and, without it, returns EVERY user's
  /// interests). POST /buyer-assistance-interests stores the bare 10 digits.
  /// "None yet" is a 404.
  static Future<List<ActivityEntry>> fetchMyInterests(String phoneNumber) async {
    final phone = Fmt.plainPhone(phoneNumber);
    if (phone.isEmpty) return const [];
    try {
      final body = await _api.get('/buyer-assistance-interests-phone', query: {
        'phone': phone,
      });
      return asList(body).map(ActivityEntry.fromJson).toList();
    } on ApiException catch (e) {
      if (e.statusCode == 404) return const [];
      rethrow;
    }
  }

  /// Owner-side: who viewed my requirement.
  static Future<List<ActivityEntry>> fetchViews(String phoneNumber) async {
    final body = await _api.get('/get-buyer-assist-views', query: {
      'phoneNumber': phoneNumber,
    });
    return asList(body).map(ActivityEntry.fromJson).toList();
  }

  static Future<void> logView({
    required String baId,
    required String phoneNumber,
  }) async {
    try {
      await _api.post('/log-buyer-assist-view', data: {
        'ba_id': baId,
        'phoneNumber': phoneNumber,
      });
    } catch (_) {}
  }

  /// Owner contacting a buyer from the Buyer List card.
  static Future<void> contactBuyer({
    required String phoneNumber,
    required String buyerPhoneNumber,
    String? baId,
  }) async {
    await _api.post('/contact-buyer-send', data: {
      'phoneNumber': phoneNumber,
      'buyerPhoneNumber': buyerPhoneNumber,
      if (baId != null) 'ba_id': baId,
    });
  }

  /// Whether this user's plan lets them see buyer contact details.
  ///
  /// The route is a POST with `{ phoneNumber }` (a GET fell through to a
  /// catch-all and 500'd, so access was always denied). Same gate as the
  /// web's BuyerListFilter.jsx: has a property, has a paid plan, and still has
  /// views left.
  static Future<bool> hasBuyerAccess(String phoneNumber) async {
    try {
      final body = await _api.post('/check-user-access-buyer-assistance', data: {
        'phoneNumber': phoneNumber,
      });
      if (body is Map) {
        final remaining = body['remainingViews'];
        final left = remaining is num
            ? remaining
            : (num.tryParse('${remaining ?? ''}') ?? 0);
        return body['success'] == true &&
            body['userHasProperty'] == true &&
            body['userIsPaid'] == true &&
            left > 0;
      }
    } catch (_) {}
    return false;
  }

  static List<BuyerAssistance> _sorted(List<Map<String, dynamic>> rows) {
    final items = rows.map(BuyerAssistance.fromJson).toList();
    items.sort((a, b) {
      final ad = a.createdAt, bd = b.createdAt;
      if (ad == null && bd == null) return 0;
      if (ad == null) return 1;
      if (bd == null) return -1;
      return bd.compareTo(ad);
    });
    return items;
  }
}
