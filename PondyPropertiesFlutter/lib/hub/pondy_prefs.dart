// Saved data for a guest app inside another Pondy app (see pondy_hub.dart).
//
// The generated copy of a guest app calls PondyPrefs.scoped('<key>') wherever
// its source called SharedPreferences.getInstance(). Every key it reads or
// writes gets the prefix 'pondy_hub.<key>.', so the guest's login, city and
// settings never touch the host app's (both apps use names like
// 'phoneNumber'), and clear() only wipes the guest's own keys.

import 'package:shared_preferences/shared_preferences.dart';

class PondyPrefs implements SharedPreferences {
  PondyPrefs._(this._prefs, this._prefix);

  final SharedPreferences _prefs;
  final String _prefix;

  static final Map<String, PondyPrefs> _scopes = {};

  /// The guest app [key]'s own corner of SharedPreferences.
  static Future<SharedPreferences> scoped(String key) async {
    final existing = _scopes[key];
    if (existing != null) return existing;
    final prefs = await SharedPreferences.getInstance();
    return _scopes.putIfAbsent(
      key,
      () => PondyPrefs._(prefs, 'pondy_hub.$key.'),
    );
  }

  String _k(String key) => '$_prefix$key';

  @override
  Set<String> getKeys() => _prefs
      .getKeys()
      .where((k) => k.startsWith(_prefix))
      .map((k) => k.substring(_prefix.length))
      .toSet();

  @override
  Object? get(String key) => _prefs.get(_k(key));

  @override
  bool? getBool(String key) => _prefs.getBool(_k(key));

  @override
  int? getInt(String key) => _prefs.getInt(_k(key));

  @override
  double? getDouble(String key) => _prefs.getDouble(_k(key));

  @override
  String? getString(String key) => _prefs.getString(_k(key));

  @override
  bool containsKey(String key) => _prefs.containsKey(_k(key));

  @override
  List<String>? getStringList(String key) => _prefs.getStringList(_k(key));

  @override
  Future<bool> setBool(String key, bool value) =>
      _prefs.setBool(_k(key), value);

  @override
  Future<bool> setInt(String key, int value) => _prefs.setInt(_k(key), value);

  @override
  Future<bool> setDouble(String key, double value) =>
      _prefs.setDouble(_k(key), value);

  @override
  Future<bool> setString(String key, String value) =>
      _prefs.setString(_k(key), value);

  @override
  Future<bool> setStringList(String key, List<String> value) =>
      _prefs.setStringList(_k(key), value);

  @override
  Future<bool> remove(String key) => _prefs.remove(_k(key));

  @override
  @Deprecated('This method is now a no-op, and should no longer be called.')
  Future<bool> commit() async => true;

  /// Only the guest app's own keys - never the host's.
  @override
  Future<bool> clear() async {
    for (final k
        in _prefs.getKeys().where((k) => k.startsWith(_prefix)).toList()) {
      await _prefs.remove(k);
    }
    return true;
  }

  @override
  Future<void> reload() => _prefs.reload();
}
