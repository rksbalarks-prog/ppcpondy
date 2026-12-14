import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:pondy_properties/hub/pondy_hub.dart';
import 'package:pondy_properties/hub/pondy_login.dart';
import 'package:pondy_properties/hub/pondy_pass.dart';
import 'package:provider/provider.dart';

import '../core/api_client.dart';
import '../core/city_base.dart';
import '../routes.dart';
import '../services/auth_service.dart';
import '../services/otp_autofill.dart';
import '../state/session_provider.dart';
import '../widgets/common.dart';

/// Phone + OTP login, on the Pondy apps' shared login page
/// (lib/hub/pondy_login.dart): the same page as Rent Pondy with the Pondy
/// Property card (owner, 11 Dec 2026: "they open the PP app and it asks the
/// phone number to login" - the old city and "What do you need?" steps are
/// gone; the city is the one the app is already on).
///
/// India uses the server's OTP (Pondy Pass /hub/otp/*, older /send-otp as a
/// fallback, relayed on WhatsApp when the server allows); any other country
/// gets a Firebase SMS code checked by /PPC/user/firebase-login.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, this.forcedCity});

  /// Set from a city-locked entry point; pins the base.
  final String? forcedCity;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  static const _otpLen = 6;

  final _phoneController = TextEditingController();
  final _otpController = TextEditingController();

  PondyCountry _country = kPondyIndia;
  String get _countryCode => _country.dial;

  bool _otpSent = false;
  bool _busy = false;
  String? _otpError;
  int _timer = 30;
  Timer? _ticker;

  // Outside India (owner, 11 Dec 2026): Firebase sends the SMS. India's OTP
  // below is unchanged.
  String? _verificationId;
  int? _resendToken;
  bool get _intl => !_country.isIndia;

  @override
  void initState() {
    super.initState();
    if (widget.forcedCity != null) {
      CityBase.setActive(CityBase.fromCitySlug(widget.forcedCity!));
    }
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _phoneController.dispose();
    _otpController.dispose();
    OtpAutofill.stop();
    super.dispose();
  }

  String get _digits => _phoneController.text
      .trim()
      .replaceAll(RegExp(r'\D'), '')
      .replaceFirst(RegExp(r'^0+'), '');

  String get _fullPhone => '$_countryCode${_phoneController.text.trim()}';

  Future<void> _sendOtp() async {
    final phone = _phoneController.text.trim();
    if (_intl) {
      final d = _digits;
      if (d.length < _country.min || d.length > _country.max) {
        showToast(context,
            'Please enter a valid ${_country.digits}-digit mobile number.',
            error: true);
        return;
      }
      return _sendFirebase(d);
    }
    if (phone.length != 10) {
      showToast(context, 'Please enter a valid 10-digit mobile number.',
          error: true);
      return;
    }
    setState(() => _busy = true);
    try {
      // 1. Admin "direct verify" bypass — skip OTP entirely.
      if (await AuthService.isDirectVerified(phone)) {
        if (!mounted) return;
        showToast(context, 'User is directly verified. Logging in...');
        await _finishLogin(sendWelcome: false);
        return;
      }

      // 2. Normal flow: ask the backend for an OTP, then relay it on WhatsApp.
      //    The backend only echoes `result.otp` back when it is willing to let
      //    the client relay it; without it there is no WhatsApp copy to send.
      final otp = await AuthService.sendOtp(
        fullPhoneNumber: _fullPhone,
        countryCode: _countryCode,
      );
      final onWhatsApp = otp == null
          ? AuthService.sentOnWhatsApp
          : await AuthService.sendWhatsApp(phone, AuthService.otpMessage(otp));
      if (!mounted) return;
      // Only name the channels that actually accepted the message — claiming
      // WhatsApp when the relay failed sends people to hunt for a message that
      // was never delivered.
      showToast(
        context,
        onWhatsApp
            ? 'OTP sent! Check your WhatsApp and SMS.'
            : 'OTP sent by SMS. Check your messages.',
      );
      setState(() {
        _otpSent = true;
        _otpError = null;
        _otpController.clear();
      });
      _startTimer();
      _autoRead();
    } catch (e) {
      if (mounted) showToast(context, describeError(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Non-Indian number: Firebase sends the SMS (and on Android may read it
  /// by itself and log straight in).
  Future<void> _sendFirebase(String phone) async {
    setState(() => _busy = true);
    try {
      if (Firebase.apps.isEmpty) await Firebase.initializeApp();
    } catch (_) {
      if (!mounted) return;
      setState(() => _busy = false);
      showToast(context,
          'Login for numbers outside India is not ready yet. Please try again later.',
          error: true);
      return;
    }
    try {
      await FirebaseAuth.instance.verifyPhoneNumber(
        phoneNumber: '$_countryCode$phone',
        forceResendingToken: _otpSent ? _resendToken : null,
        timeout: const Duration(seconds: 60),
        verificationCompleted: (cred) => _finishFirebase(cred),
        verificationFailed: (e) {
          if (!mounted) return;
          setState(() => _busy = false);
          showToast(context, _firebaseError(e), error: true);
        },
        codeSent: (id, token) {
          if (!mounted) return;
          _verificationId = id;
          _resendToken = token;
          showToast(context, 'OTP sent by SMS. Check your messages.');
          setState(() {
            _otpSent = true;
            _busy = false;
            _otpError = null;
            _otpController.clear();
          });
          _startTimer();
        },
        codeAutoRetrievalTimeout: (id) => _verificationId = id,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      showToast(context, describeError(e), error: true);
    }
  }

  String _firebaseError(FirebaseAuthException e) {
    switch (e.code) {
      case 'invalid-phone-number':
        return 'Please enter a valid phone number.';
      case 'too-many-requests':
      case 'quota-exceeded':
        return 'Too many attempts. Please try again later.';
      case 'invalid-verification-code':
        return 'Invalid OTP';
      case 'session-expired':
        return 'The code has expired. Tap Resend OTP.';
    }
    return e.message ?? e.code;
  }

  Future<void> _finishFirebase(PhoneAuthCredential cred) async {
    if (!mounted) return;
    setState(() {
      _busy = true;
      _otpError = null;
    });
    final auth = FirebaseAuth.instance;
    try {
      final user = (await auth.signInWithCredential(cred)).user;
      final token = await user?.getIdToken();
      if (token == null) throw 'Login failed. Please try again.';
      await AuthService.firebaseLogin(
        idToken: token,
        phoneNumber: _digits,
        countryCode: _countryCode,
      );
      if (!mounted) return;
      showToast(context, 'OTP verified successfully!');
      // No WhatsApp welcome: those go to +91 numbers only.
      await _finishLogin(sendWelcome: false);
    } on FirebaseAuthException catch (e) {
      if (mounted) setState(() => _otpError = _firebaseError(e));
    } catch (e) {
      if (mounted) setState(() => _otpError = describeError(e));
    } finally {
      try {
        await auth.signOut();
      } catch (_) {}
      if (mounted) setState(() => _busy = false);
    }
  }

  /// OTP auto read (Android): the SMS code fills the box and verifies itself.
  void _autoRead() {
    OtpAutofill.listen((code) {
      if (!mounted || !_otpSent || _busy) return;
      _otpController.text = code;
      _verifyOtp();
    });
  }

  Future<void> _verifyOtp() async {
    final otp = _otpController.text.trim();
    if (otp.length < 4) {
      setState(() => _otpError = 'Please enter the OTP.');
      return;
    }
    if (_intl) {
      final id = _verificationId;
      if (id == null) {
        setState(() => _otpError = 'The code has expired. Tap Resend OTP.');
        return;
      }
      return _finishFirebase(
          PhoneAuthProvider.credential(verificationId: id, smsCode: otp));
    }
    setState(() {
      _busy = true;
      _otpError = null;
    });
    try {
      final ticket =
          await AuthService.verifyOtp(fullPhoneNumber: _fullPhone, otp: otp);
      if (!mounted) return;
      showToast(context, 'OTP verified successfully!');
      await _finishLogin(sendWelcome: true, ticket: ticket);
    } catch (e) {
      unawaited(AuthService.sendWhatsApp(
        _phoneController.text.trim(),
        AuthService.failedOtpMessage,
      ));
      // Wrong / expired code: shown under the boxes, not in a pop-up.
      if (mounted) setState(() => _otpError = describeError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resend() async {
    if (_timer > 0 || _busy) return;
    if (_intl) return _sendFirebase(_digits);
    return _sendOtp();
  }

  /// Back to the number page (back arrow, Edit chip, phone Back button).
  void _backToPhone() {
    OtpAutofill.stop();
    _ticker?.cancel();
    setState(() {
      _otpSent = false;
      _otpError = null;
    });
  }

  Future<void> _finishLogin({required bool sendWelcome, Object? ticket}) async {
    if (sendWelcome) {
      unawaited(AuthService.sendWhatsApp(
        _phoneController.text.trim(),
        AuthService.loginSuccessMessage,
      ));
    }
    await context.read<SessionProvider>().signIn(_fullPhone);
    // Pondy Pass: the same number logs in to Rent Pondy and Pondy Job.
    await PondyPass.save(ticket, _fullPhone);
    if (!mounted) return;
    Navigator.pushNamedAndRemoveUntil(
      context,
      AppRoutes.home,
      (_) => false,
      arguments: 'bottomHome',
    );
  }

  void _startTimer() {
    _ticker?.cancel();
    setState(() => _timer = 30);
    _ticker = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return t.cancel();
      setState(() => _timer--);
      if (_timer <= 0) t.cancel();
    });
  }

  @override
  Widget build(BuildContext context) {
    return PondyLoginView(
      app: PondyApp.property,
      base: CityBase.active,
      phoneCtrl: _phoneController,
      otpCtrl: _otpController,
      country: _country,
      // Other countries use Firebase with Pondy Property's own project, so
      // only when Pondy Property is the installed app.
      onCountry: PondyHub.host == PondyApp.property
          ? (c) => setState(() => _country = c)
          : null,
      otpSent: _otpSent,
      loading: _busy,
      otpError: _otpError,
      resendIn: _timer,
      otpLength: _otpLen,
      onSend: _sendOtp,
      onVerify: _verifyOtp,
      onResend: _resend,
      onBack: _backToPhone,
      onOtpChanged: (_) {
        if (_otpError != null) setState(() => _otpError = null);
      },
      legal: const Text(
        'By continuing you agree to our Terms & Conditions and Privacy Policy.',
        textAlign: TextAlign.center,
        style: TextStyle(color: Color(0xFF727684), fontSize: 11.5),
      ),
    );
  }
}
