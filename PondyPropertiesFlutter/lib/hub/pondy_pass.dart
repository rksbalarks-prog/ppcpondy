// Pondy Pass (2 Dec 2026): one login for Rent Pondy, Pondy Property and Pondy
// Job inside one installed app (see pondy_hub.dart).
//
// When the person logs in to any of the three (real OTP, Firebase, the
// admin's direct-verify list, or Pondy Job's own token), that app's server
// answers with a signed "hub ticket" for the number. It is kept HERE, once per
// installed app (not under a guest's own prefix), so every app inside can use
// it. Each app's lib/hub_login.dart then hands the ticket to ITS OWN server
// (POST .../hub/sso): that server checks the signature, records the person in
// its own database and logs them in - no second OTP. The servers' "Shared
// login" admin switch turns this off per app.
//
// Logging out of any of the apps forgets the ticket, so the others stop
// signing in by themselves (they stay signed in until they log out too).

import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

class PondyPass {
  PondyPass._();

  static const _kTicket = 'pondy_pass.ticket';
  static const _kPhone = 'pondy_pass.phone';

  /// Changes whenever a ticket is saved or forgotten (the last 10 digits of
  /// the number it is for, or null). Apps listen to sign in by themselves.
  static final ValueNotifier<String?> phone = ValueNotifier<String?>(null);

  /// The person's number, only to fill in a form. Proves nothing.
  static String? hint;

  static bool _loaded = false;

  /// Passes below this are refused by every server.
  static const _version = 3;

  /// A pass every server refuses: an older kind, or past its date.
  static bool _tooOld(String ticket) {
    try {
      final d = jsonDecode(
          utf8.decode(base64Url.decode(base64Url.normalize(ticket.split('.').first))));
      if (d is! Map) return false;
      final v = d['v'], exp = d['exp'];
      return (v is int && v < _version) ||
          (exp is num && exp * 1000 < DateTime.now().millisecondsSinceEpoch);
    } catch (_) {
      return false; // not readable here: the server decides
    }
  }

  static Future<SharedPreferences> _prefs() => SharedPreferences.getInstance();

  /// Last 10 digits of any phone format.
  static String last10(String? raw) {
    final d = (raw ?? '').replaceAll(RegExp(r'\D'), '');
    return d.length > 10 ? d.substring(d.length - 10) : d;
  }

  /// Read the saved pass once (main() / the first guest boot).
  static Future<void> load() async {
    if (_loaded) return;
    _loaded = true;
    final p = await _prefs();
    final t = p.getString(_kTicket);
    if (t != null && t.isNotEmpty) hint = p.getString(_kPhone);
    if (t != null && _tooOld(t)) {
      await p.remove(_kTicket);
      await p.remove(_kPhone);
      phone.value = null;
      return;
    }
    phone.value = (t == null || t.isEmpty) ? null : p.getString(_kPhone);
  }

  static Future<String?> ticket() async {
    final t = (await _prefs()).getString(_kTicket);
    return (t == null || t.isEmpty) ? null : t;
  }

  /// Keep [ticket] (from a login / hub-sso answer) for [rawPhone]. A null or
  /// empty ticket - an old server, or the hub not set up there - is ignored.
  static Future<void> save(Object? ticket, String? rawPhone) async {
    if (ticket is! String || ticket.isEmpty) return;
    final p10 = last10(rawPhone);
    if (p10.length != 10) return;
    final p = await _prefs();
    await p.setString(_kTicket, ticket);
    await p.setString(_kPhone, p10);
    _loaded = true;
    hint = p10;
    phone.value = p10;
  }

  /// Logged out somewhere: the other apps must not sign in again by themselves.
  static Future<void> clear() async {
    final p = await _prefs();
    await p.remove(_kTicket);
    await p.remove(_kPhone);
    _loaded = true;
    hint = null;
    phone.value = null;
  }

  @visibleForTesting
  static void forgetLoaded() => _loaded = false;
}
