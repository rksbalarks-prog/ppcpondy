import 'package:dio/dio.dart';

import '../core/api_client.dart';
import '../core/formatters.dart';

/// Login / OTP flow — ports `Components/Login.jsx`.
///
/// Order of operations kept identical to the web app:
///   1. check `/user/direct-verified-users` for an admin "direct verify" bypass
///   2. otherwise `/hub/otp/send` (the server itself sends SMS + WhatsApp and
///      never sends the code back); an older server: `/send-otp`, then the app
///      mirrors the OTP over WhatsApp `/send-message`
///   3. `/hub/otp/verify` (or the older `/verify-otp`) to finish, then a success WhatsApp notification
class AuthService {
  AuthService._();

  static final _api = ApiClient.instance;

  /// True when an admin has pre-verified this number (skip OTP entirely).
  static Future<bool> isDirectVerified(String phoneDigits) async {
    try {
      final body = await _api.get('/user/direct-verified-users');
      final users = (body is Map ? body['users'] : null);
      if (users is! List) return false;
      final plain = Fmt.plainPhone(phoneDigits);
      return users.any((u) =>
          u is Map &&
          Fmt.plainPhone(u['phone']?.toString()) == plain &&
          u['directVerified'] == true);
    } catch (_) {
      // A failed check must fall back to the normal OTP flow, never block login.
      return false;
    }
  }

  // Pondy Pass: the private OTP logs the person in to all three Pondy apps.
  static bool _hubOtp = false;

  /// The server already sent the last OTP over WhatsApp itself.
  static bool sentOnWhatsApp = false;

  /// Sends the OTP. With an older server this returns the OTP it generated (that
  /// backend echoes it in `result.otp` so the client can relay it over WhatsApp).
  static Future<String?> sendOtp({
    required String fullPhoneNumber,
    required String countryCode,
    String loginMode = 'app',
    String? fcmToken,
  }) async {
    sentOnWhatsApp = false;
    try {
      final hub = await _api.post('/hub/otp/send', data: {
        'phoneNumber': fullPhoneNumber,
        'loginMode': loginMode,
      });
      _hubOtp = true;
      sentOnWhatsApp = hub is Map && hub['whatsapp'] == true;
      return null;
    } on ApiException catch (e) {
      if (e.statusCode != 404) rethrow;
      _hubOtp = false; // a server without the private OTP
    } on DioException catch (e) {
      if (e.response?.statusCode != 503) rethrow;
      _hubOtp = false;
    }
    final body = await _api.post('/send-otp', data: {
      'phoneNumber': fullPhoneNumber,
      'loginMode': loginMode,
      'countryCode': countryCode,
      if (fcmToken != null) 'fcmToken': fcmToken,
    });
    final result = body is Map ? body['result'] : null;
    final otp = result is Map ? result['otp'] : null;
    return otp?.toString();
  }

  /// Returns the server's Pondy Pass ticket (or null). Keep it with
  /// PondyPass.save only AFTER this app is signed in: saving it earlier makes
  /// the hub sign this app in a second time (a double login record).
  static Future<Object?> verifyOtp({
    required String fullPhoneNumber,
    required String otp,
    String? fcmToken,
  }) async {
    final body = await _api.post(_hubOtp ? '/hub/otp/verify' : '/verify-otp', data: {
      'phoneNumber': fullPhoneNumber,
      'otp': otp,
      if (fcmToken != null) 'fcmToken': fcmToken,
    });
    return body is Map ? body['hubTicket'] : null;
  }

  /// A number outside India, proved by a Firebase SMS code (11 Dec 2026):
  /// the server checks Firebase's token and logs the number in. No Pondy
  /// Pass - the shared login across the Pondy apps is India-only.
  static Future<void> firebaseLogin({
    required String idToken,
    required String phoneNumber,
    required String countryCode,
    String loginMode = 'app',
  }) async {
    await _api.post('/user/firebase-login', data: {
      'idToken': idToken,
      'phoneNumber': phoneNumber,
      'countryCode': countryCode,
      'loginMode': loginMode,
    });
  }

  /// WhatsApp relay used for OTP / login / logout notices. Delivery stays
  /// best-effort — it must never block login — but the caller gets to know
  /// whether it actually went out, so the OTP screen can stop promising a
  /// WhatsApp message the upstream provider rejected.
  static Future<bool> sendWhatsApp(String phone, String message) async {
    try {
      final to = Fmt.whatsAppNumber(phone);
      if (to.length < 12) return false;
      await _api.post('/send-message', data: {'to': to, 'message': message});
      return true;
    } catch (_) {
      return false;
    }
  }

  static Future<void> registerFcmToken(String phone, String token) async {
    try {
      await _api.post('/register-token', data: {
        'phoneNumber': phone,
        'fcmToken': token,
      });
    } catch (_) {}
  }

  /// Analytics ping fired on app open (MoblieViews.jsx).
  static Future<void> logAppOpen(String phoneDigits) async {
    try {
      await _api.post('/log-app-open', data: {'phoneNumber': phoneDigits});
    } catch (_) {}
  }

  /// Screen-view analytics (`record-views`), fired by most React screens.
  static Future<void> recordView(String? phone, String viewedFile) async {
    if (phone == null || phone.isEmpty) return;
    try {
      await _api.post('/record-views', data: {
        'phoneNumber': phone,
        'viewedFile': viewedFile,
        'viewTime': DateTime.now().toUtc().toIso8601String(),
      });
    } catch (_) {}
  }

  /// The after-login "Seller / Buyer" choice -> backend (WhatsAppSale
  /// /user/select-role): saves it, sets the admin Login Report remark and the
  /// WhatsApp bot sends the matching template (2 Dec 2026). Fire-and-forget.
  static Future<void> selectRole(String? phone, String role) async {
    final r = role.toLowerCase();
    if (phone == null || phone.isEmpty || (r != 'seller' && r != 'buyer')) return;
    try {
      await _api.post('/user/select-role', data: {'phoneNumber': phone, 'role': r});
    } catch (_) {}
  }

  /// The "What brings you here?" pop-up was closed without a choice (Skip /
  /// tap outside): the WhatsApp bot sends ONE message with both Seller and
  /// Buyer buttons (owner, 9 Dec 2026; nothing if a role is already saved).
  static Future<void> skipRole(String? phone) async {
    if (phone == null || phone.isEmpty) return;
    try {
      await _api.post('/user/role-skip', data: {'phoneNumber': phone});
    } catch (_) {}
  }

  // ── WhatsApp message templates (verbatim from Login.jsx / Navbar.jsx) ────

  static String otpMessage(String otp) => '''Hi there, 👋

Your OTP for Pondy property login is: $otp

⏱️ This OTP expires in 30 minutes.
🔒 Never share this OTP with anyone.

If you didn't request this OTP, please ignore this message.

– Team Pondy Property''';

  static const String loginSuccessMessage = '''Hi Owner, 👋
Welcome to Pondy Property! 🏡

✅ Login Successful

You can now add, manage, and promote your properties easily.
We're happy to have you with us!

– Team Pondy Property''';

  static const String failedOtpMessage = '''Hi Owner, 🔔

⚠️ Login Attempt Failed

We noticed an incorrect OTP was entered during login.

If this wasn't you, please secure your account immediately.

For assistance, contact our support team:
📞 +91-8300622013
📧 info.rentpondy@gmail.com

Stay secure!
– Team Pondy property''';

  static const String logoutMessage = '''Hi Owner, 👋

🔓 You've Been Logged Out

Your Pondy Property account has been logged out successfully.

If you didn't perform this action, please:
📞 Contact us: +91-8300622013
📧 Email: info.ppc@gmail.com

Stay safe and secure!

– Team Rent Pondy''';
}
