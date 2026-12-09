import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// OTP auto read (9 Dec 2026). Android only: Google's SMS User Consent API in
/// android/.../MainActivity.kt. When the OTP SMS arrives Android asks the
/// person "Allow Pondy Properties to read this message?"; on Allow the code is
/// picked out of the text and handed to [listen]'s callback.
///
/// Elsewhere (web, iOS) [listen] does nothing; the OTP box also carries
/// AutofillHints.oneTimeCode, so the keyboard can still offer the code.
class OtpAutofill {
  OtpAutofill._();

  static const _channel = MethodChannel('pondyproperty/otp_autofill');
  static void Function(String code)? _onCode;

  static bool get _supported =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  /// Start waiting for the next OTP SMS (Android waits up to 5 minutes).
  /// Call again after a resend.
  static Future<void> listen(void Function(String code) onCode) async {
    if (!_supported) return;
    _onCode = onCode;
    _channel.setMethodCallHandler((call) async {
      if (call.method != 'sms') return;
      final code = extractCode('${call.arguments ?? ''}');
      if (code != null) _onCode?.call(code);
    });
    try {
      await _channel.invokeMethod<bool>('start');
    } catch (_) {
      // old build without the native side / no Play services: type it in
    }
  }

  static Future<void> stop() async {
    _onCode = null;
    if (!_supported) return;
    try {
      await _channel.invokeMethod('stop');
    } catch (_) {}
  }

  /// The code in an SMS: a 6-digit run first (the Pondy OTP), else 4-8 digits.
  @visibleForTesting
  static String? extractCode(String sms) {
    final six = RegExp(r'(?<!\d)\d{6}(?!\d)').firstMatch(sms);
    if (six != null) return six.group(0);
    return RegExp(r'(?<!\d)\d{4,8}(?!\d)').firstMatch(sms)?.group(0);
  }
}
