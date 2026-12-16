import '../core/api_client.dart';

/// In-app account deletion (screens/account/delete_account_screen.dart,
/// 16 Dec 2026). The private OTP proves the number; its ticket (fresh, issued
/// by this app) is the only thing POST /user/self-delete accepts. Never the
/// old OTP. Same flow as the web page pondyproperty.com/delete-account/.
class AccountDeleteService {
  AccountDeleteService._();

  static final _api = ApiClient.instance;

  /// POST /hub/otp/send. Throws [ApiException] with the server's message.
  static Future<void> sendOtp(String phone10) async {
    await _api.post('/hub/otp/send', data: {
      'phoneNumber': phone10,
      'loginMode': 'app',
      'version': 'delete-account',
    });
  }

  /// POST /hub/otp/verify -> the ticket that proves the number.
  static Future<String> verifyOtp(String phone10, String otp) async {
    final body = await _api.post('/hub/otp/verify', data: {
      'phoneNumber': phone10,
      'otp': otp,
    });
    final ticket = body is Map ? body['hubTicket'] : null;
    if (ticket is! String || ticket.isEmpty) {
      throw ApiException('Verification is not available right now.');
    }
    return ticket;
  }

  /// POST /user/self-delete. A 401 ([ApiException.statusCode]) = the ticket
  /// is too old: verify again.
  static Future<void> deleteAccount(String ticket, String reason) async {
    await _api.post('/user/self-delete', data: {
      'hubTicket': ticket,
      'reason': reason,
    });
  }
}
