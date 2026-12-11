// Firebase phone sign-in belongs to the installed app's own Firebase project,
// so the matrimony copy does not use it: verifyPhoneNumber "fails" and the
// screen sends its OTP by SMS instead, as it does in a browser.

class FirebaseAuthException implements Exception {
  FirebaseAuthException({required this.code, this.message});
  final String code;
  final String? message;
}

class User {
  String get uid => '';
  Future<String?> getIdToken() async => null;
}

class UserCredential {
  User? get user => null;
}

class AuthCredential {}

class PhoneAuthCredential extends AuthCredential {
  String? get smsCode => null;
}

class PhoneAuthProvider {
  static PhoneAuthCredential credential({
    required String verificationId,
    required String smsCode,
  }) => PhoneAuthCredential();
}

class FirebaseAuth {
  FirebaseAuth._();
  static final FirebaseAuth instance = FirebaseAuth._();

  User? get currentUser => null;

  Future<void> verifyPhoneNumber({
    String? phoneNumber,
    Duration timeout = Duration.zero,
    required void Function(PhoneAuthCredential) verificationCompleted,
    required void Function(FirebaseAuthException) verificationFailed,
    required void Function(String, int?) codeSent,
    required void Function(String) codeAutoRetrievalTimeout,
    int? forceResendingToken,
  }) async {
    verificationFailed(FirebaseAuthException(code: 'not-in-this-app'));
  }

  Future<UserCredential> signInWithCredential(AuthCredential c) async =>
      throw FirebaseAuthException(code: 'not-in-this-app');

  Future<void> signOut() async {}
}
