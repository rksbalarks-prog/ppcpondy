// The installed app's own private OTP, for the apps inside that need the
// person to prove their number once (Pondicherry Matrimony, 3 Dec 2026): someone
// who logged in before Pondy Pass, or whose pass is too old, has no good pass.
// The installed app fills these in from its lib/hub_login.dart (main.dart).

import 'package:flutter/foundation.dart';

class PondyOtp {
  PondyOtp._();

  /// Send a code to a 10-digit number. Throws; the text is shown.
  static Future<void> Function(String phone)? send;

  /// Check the code, log the installed app in when it is not, and keep the
  /// new pass. Throws when the code is wrong or no pass came back.
  static Future<void> Function(String phone, String otp)? verify;

  static bool get ready => send != null && verify != null;

  /// The number the installed app is logged in with right now (10 digits), or
  /// null when it is logged out. Kept up to date by its lib/hub_login.dart.
  /// Pondicherry Matrimony opens by this number with no OTP (owner, 9 Dec
  /// 2026).
  static final ValueNotifier<String?> hostPhone = ValueNotifier<String?>(null);

  /// The installed app's login changed: [raw] = its number, or null.
  static void setHostPhone(String? raw) {
    final d = (raw ?? '').replaceAll(RegExp(r'\D'), '');
    final p10 = d.length > 10 ? d.substring(d.length - 10) : d;
    hostPhone.value = p10.length == 10 ? p10 : null;
  }
}
