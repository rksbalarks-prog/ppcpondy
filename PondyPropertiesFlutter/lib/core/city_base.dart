import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_client.dart';

/// City-base ('PY' = Pondicherry, 'CH' = Chennai) helpers.
///
/// Port of `src/utils/cityBase.js`. On the web the active base is derived from
/// the URL (`/chennai` -> CH) and mirrored into localStorage; here there is no
/// URL, so the stored value *is* the source of truth. Every backend call gets
/// `?base=PY|CH` appended by [ApiClient]'s interceptor, exactly like the axios
/// interceptor does on the web.
class CityBase {
  CityBase._();

  static const List<String> bases = ['PY', 'CH'];
  static const String _storageKey = 'activeBase';

  /// In-memory mirror so the Dio interceptor stays synchronous.
  static String _active = 'PY';

  static String get active => _active;

  /// Admin "City Settings" (10 Dec 2026, same as Rent Pondy): false = the
  /// Chennai section is switched off - no Pondicherry/Chennai switch, no city
  /// step on login, everything as Pondicherry (the server then stops splitting
  /// lists by city anyway). Last answer kept in prefs; refreshed on start.
  static final ValueNotifier<bool> chennaiEnabled = ValueNotifier<bool>(true);
  static const String _chennaiKey = 'chennaiEnabled';

  static String cityName(String base) =>
      base == 'CH' ? 'Chennai' : 'Pondicherry';

  /// 'chennai' / 'pondicherry' -> 'CH' / 'PY'.
  static String fromCitySlug(String slug) =>
      slug.toLowerCase() == 'chennai' ? 'CH' : 'PY';

  static String toCitySlug(String base) =>
      base == 'CH' ? 'chennai' : 'pondicherry';

  /// Load the persisted base at app startup (call before the first request).
  static Future<String> load() async {
    final prefs = await SharedPreferences.getInstance();
    chennaiEnabled.value = prefs.getBool(_chennaiKey) ?? true;
    _active = prefs.getString(_storageKey) == 'CH' && chennaiEnabled.value
        ? 'CH'
        : 'PY';
    return _active;
  }

  /// Persist the active base. Anything other than 'CH' is treated as 'PY'.
  static Future<void> setActive(String base) async {
    _active = base == 'CH' && chennaiEnabled.value ? 'CH' : 'PY';
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_storageKey, _active);
  }

  /// GET /platform-config: is the Chennai section switched on? Offline or an
  /// older server: keep the last answer.
  static Future<void> refreshConfig() async {
    try {
      final body = await ApiClient.instance.get('/platform-config');
      final v = body is Map ? body['chennaiEnabled'] : null;
      if (v is! bool) return;
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_chennaiKey, v);
      if (!v && _active == 'CH') {
        _active = 'PY';
        await prefs.setString(_storageKey, 'PY');
      }
      chennaiEnabled.value = v;
    } catch (_) {}
  }
}
