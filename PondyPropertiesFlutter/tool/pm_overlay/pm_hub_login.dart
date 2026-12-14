// Pondicherry Matrimony's side of Pondy Pass (lib/hub/pondy_pass.dart), for the
// copy of the matrimony app inside Rent Pondy / Pondy Property / Pondy Job.
//
//  * A person logged in to the app around it has a signed pass for their
//    number. It goes to the matrimony server (POST pondyHub/login), which
//    checks it and answers: here is your profile / no profile with this number
//    / your profile is closed.
//  * The sign-in made this way belongs to that number only. When the pass is
//    forgotten (logged out anywhere) or is for another number, the matrimony
//    sign-in on this phone is wiped too - profiles are private.
//  * Someone who logged in on the matrimony login page itself keeps that login.
//  * No pass (9 Dec 2026, owner): the number the app around it is logged in
//    with goes to POST pondyHub/phone - no OTP. Profile -> Home, none ->
//    Register. The OTP card is left only for when the app around it is logged
//    out, or the server's phone door is shut.

import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'package:pmpondy/Common.dart';
import 'package:pmpondy/api_http.dart' show appNavigatorKey;
import 'package:pmpondy/design/app_design.dart';
import 'package:pmpondy/models/DBUtility.dart';
import 'package:pondy_host/hub/pondy_hub.dart';
import 'package:pondy_host/hub/pondy_otp.dart';
import 'package:pondy_host/hub/pondy_pass.dart';
import 'package:pondy_host/hub/pondy_prefs.dart';

/// What the gate should show.
/// [confirm] = no good pass: the person proves their number once with an OTP,
/// then Home or Register. [login] = the matrimony login page, only when that
/// cannot work (the server's door is closed).
enum PmHubStep { home, register, confirm, login, closed, offline }

class PmHubState {
  const PmHubState(this.step, {this.phone = '', this.message = ''});
  final PmHubStep step;
  final String phone;
  final String message;
}

class PmHubLogin {
  PmHubLogin._();

  /// Which Pondy app this copy runs inside, sent with Register
  /// (registerForm/basic "via"): the PM admin's member card then says
  /// "Via Rent Pondy App" / "Via Pondy Property App" / "Via Pondy Job App"
  /// instead of "PM App Registered".
  static String get via => switch (PondyHub.host) {
        PondyApp.rent => 'rent',
        PondyApp.property => 'property',
        PondyApp.job => 'job',
        PondyApp.matrimony => '',
      };

  /// Tests swap the call to the server.
  static Future<http.Response> Function(Uri url, Map<String, String> body)
      send = (url, body) =>
          http.post(url, body: body).timeout(const Duration(seconds: 20));

  /// Tests swap what empties the phone's matrimony data.
  static Future<void> Function() clearCaches = () async {
    Common.clearLive();
    try {
      await DBUtility().clearDatabase();
    } catch (_) {}
  };

  static Future<SharedPreferences> _prefs() => PondyPrefs.scoped('pm');

  /// Whose matrimony sign-in this may be: the pass's number, else the number
  /// the app around it is logged in with.
  static String? _who() => PondyPass.phone.value ?? PondyOtp.hostPhone.value;

  // Kept apart from the app's own keys, which its Logout wipes.
  static Future<SharedPreferences> _meta() => PondyPrefs.scoped('pm_meta');

  /// The number the pass signed in here; null = not signed in by the pass.
  static String? _hubPhone;
  static bool _loaded = false;
  static bool _refused = false;
  static DateTime? _lastPassLogin;

  // The confirm card is checking a code: it opens the next screen itself.
  static bool _confirming = false;
  static DateTime? _confirmed;

  /// No good pass: ask for the OTP. Straight after one, or with no OTP to
  /// send, asking again would go round in circles: the login page.
  /// The app around it logged out (its login page): Pondicherry Matrimony's
  /// own login page, exactly as in the PM app (owner, 11 Dec 2026).
  static PmHubState _needPass({bool refused = false}) {
    final c = _confirmed;
    final justDone = c != null &&
        DateTime.now().difference(c) < const Duration(minutes: 2);
    if (!PondyOtp.ready ||
        PondyOtp.hostPhone.value == null ||
        (refused && justDone)) {
      return const PmHubState(PmHubStep.login);
    }
    return PmHubState(PmHubStep.confirm, phone: PondyPass.hint ?? '');
  }

  /// The confirm card's code. Throws when it is wrong.
  static Future<void> confirm(String phone, String otp) async {
    _confirming = true;
    try {
      await PondyOtp.verify!(phone, otp);
      _confirmed = DateTime.now();
    } finally {
      _confirming = false;
    }
  }

  /// Once, when the app inside first opens.
  static Future<void> attach() async {
    if (_loaded) return;
    _loaded = true;
    await PondyPass.load();
    _hubPhone = (await _meta()).getString('phone');
    PondyPass.phone.addListener(_passChanged);
    PondyOtp.hostPhone.addListener(_passChanged);
  }

  /// Tests only.
  static void reset() {
    PondyPass.phone.removeListener(_passChanged);
    PondyOtp.hostPhone.removeListener(_passChanged);
    _loaded = false;
    _hubPhone = null;
    _refused = false;
    _lastPassLogin = null;
    _confirmed = null;
    _confirming = false;
  }

  static Future<void> _setHubPhone(String? p) async {
    _hubPhone = p;
    final m = await _meta();
    if (p == null) {
      await m.remove('phone');
    } else {
      await m.setString('phone', p);
    }
  }

  /// The menu's Logout (called by the copy of DashboardWidget/SettingsWidget):
  /// the pass goes too, or the next screen would sign straight back in.
  static Future<void> loggedOut() async {
    _confirmed = null;
    await _setHubPhone(null);
    await PondyPass.clear();
  }

  /// The server refused the sign-in token (called by the copy of api_http).
  static void refusedByServer() => _refused = true;

  static Future<void> _passChanged() async {
    if (_confirming) return;
    final pass = _who();
    if (_hubPhone != null && _hubPhone != pass) {
      _restart(); // the gate wipes the old sign-in
      return;
    }
    if (pass != null && !await signedIn()) _restart();
  }

  static void _restart() => appNavigatorKey.currentState
      ?.pushNamedAndRemoveUntil('/', (_) => false);

  /// As main.dart's RootWidget: a login less than a year old.
  static Future<bool> signedIn() async {
    final p = await _prefs();
    final since = DateTime.now().difference(DateTime(1971, 1, 1)).inMinutes -
        (p.getInt('login_time') ?? 0);
    return since < 365 * 24 * 60 && (p.getString('id') ?? '').isNotEmpty;
  }

  static Future<void> _wipe() async {
    final p = await _prefs();
    for (final key in p.getKeys().toList()) {
      if (key == AppDesign.prefKey) continue; // the device's design choice
      await p.remove(key);
    }
    await clearCaches();
  }

  /// Who is here, and what they should see.
  static Future<PmHubState> decide() async {
    await attach();
    final refused = _refused;
    _refused = false;
    final pass = _who();

    if (_hubPhone != null && _hubPhone != pass) {
      await _wipe();
      await _setHubPhone(null);
    }
    if (await signedIn()) return const PmHubState(PmHubStep.home);

    if (pass == null) return _needPass();
    // refused again right after a pass login: do not go round in circles
    final last = _lastPassLogin;
    if (refused &&
        last != null &&
        DateTime.now().difference(last) < const Duration(minutes: 2)) {
      return const PmHubState(PmHubStep.login);
    }
    final ticket = await PondyPass.ticket();
    var s = PondyPass.phone.value == pass && ticket != null
        ? await _ask('pondyHub/login', {'ticket': ticket}, pass)
        : null;
    // no pass, or it was refused: the installed app's number, no OTP
    final host = PondyOtp.hostPhone.value;
    if ((s == null ||
            s.step == PmHubStep.confirm ||
            s.step == PmHubStep.login) &&
        host != null &&
        host == pass) {
      s = await _ask('pondyHub/phone', {'mobile': host}, pass);
    }
    s ??= _needPass();
    // logged out, or another number, while the server was answering
    if (_who() != pass) return decide();
    return s;
  }

  static Future<PmHubState> _ask(
      String route, Map<String, String> body, String phone) async {
    final http.Response r;
    try {
      r = await send(Uri.parse('${Common.apiUrl}$route'), body);
    } catch (_) {
      return const PmHubState(PmHubStep.offline);
    }
    if (r.statusCode == 404) return const PmHubState(PmHubStep.login);
    dynamic j;
    try {
      j = jsonDecode(r.body);
    } catch (_) {}
    if (r.statusCode != 200 || j is! Map) {
      return const PmHubState(PmHubStep.offline);
    }
    // the pass may have changed while we waited: nothing of this is kept
    if (_who() != phone) {
      return const PmHubState(PmHubStep.login);
    }
    switch ('${j['status']}') {
      case '0':
        if (j['userDetails'] is! Map) {
          return const PmHubState(PmHubStep.offline);
        }
        // whose sign-in this is comes first: if the pass changes while it is
        // being stored, the next screen knows to wipe it
        await _setHubPhone(phone);
        await _store(j, phone);
        _lastPassLogin = DateTime.now();
        return const PmHubState(PmHubStep.home);
      case '3':
        // remembered, so the profile made on the register page also goes away
        // with the pass
        await _setHubPhone(phone);
        return PmHubState(PmHubStep.register, phone: phone);
      case '1':
        return PmHubState(PmHubStep.closed,
            phone: phone, message: '${j['statusText'] ?? ''}');
      default: // the pass is not accepted (or the owner's switch is off)
        return _needPass(refused: true);
    }
  }

  /// The same keys the app's own login keeps (OtpVerificationWidget
  /// _authenticateUser).
  static Future<void> _store(Map j, String phone) async {
    final u = j['userDetails'] as Map;
    final p = await _prefs();
    await p.setString('username', phone);
    await p.setString('flag', '${j['flag']}');
    for (final (key, field) in const [
      ('profile_id', 'profile_id'),
      ('fullname', 'name'),
      ('gender', 'gender'),
      ('approved', 'approved'),
      ('otp_verified', 'otp_verified'),
      ('mobileNo', 'mobileNo'),
      ('admin_otp', 'admin_otp'),
      ('member_since', 'member_since'),
      ('is_vip', 'is_vip'),
      ('profile_image', 'profile_image'),
      ('height', 'height'),
      ('caste', 'caste'),
      ('language', 'language'),
      ('religion', 'religion'),
      ('maritalStatus', 'maritalStatus'),
      ('token', 'token'),
      ('id', 'id'),
    ]) {
      final v = '${u[field]}';
      const trimmed = {
        'profile_id',
        'caste',
        'language',
        'religion',
        'maritalStatus',
      };
      await p.setString(key, trimmed.contains(key) ? v.trim() : v);
    }
    for (final key in const [
      'age',
      'profile_completed_percent',
      'fromAge',
      'toAge',
    ]) {
      await p.setInt(key, Common.toInt(u[key]));
    }
    await p.setInt('FirstTime', 1);
    // last: this is what makes it a sign-in
    await p.setInt('login_time',
        DateTime.now().difference(DateTime(1971, 1, 1)).inMinutes);
  }
}
