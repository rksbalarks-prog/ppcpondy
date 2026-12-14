// Pondy Property's side of Pondy Pass (lib/hub/pondy_pass.dart): one login
// for Rent Pondy, Pondy Property and Pondy Job.
//
//  * After Pondy Property's own login, keep the "hub ticket" its server sends.
//  * When a ticket is there (from ANY of the three apps) and Pondy Property is
//    not logged in, hand it to the Pondy Property server (POST /hub/sso). The
//    server checks it, records the number in Pondy Property's own database
//    and says OK: Pondy Property logs in with that number, no OTP. The
//    server's "Shared login" admin switch can say no - then the login stays.
//  * The installed app reads its server's "Show other apps inside the app"
//    switch (GET /hub/config) for the Rent | Property | Jobs strip.
// This file is copied into the other apps with the rest of lib/.

import 'dart:async';

import 'package:pondy_properties/hub/pondy_hub.dart';
import 'package:pondy_properties/hub/pondy_otp.dart';
import 'package:pondy_properties/hub/pondy_pass.dart';

import 'assistant/assistant_fab_slot.dart';
import 'core/api_client.dart';
import 'routes.dart';
import 'services/auth_service.dart';
import 'state/session_provider.dart';

class HubLogin {
  HubLogin._();

  static const _timeout = Duration(seconds: 15);
  static bool _busy = false;
  static SessionProvider? _attached;
  static SessionProvider? _guarded;

  static final _api = ApiClient.instance;

  /// Keep the ticket from a Pondy Property login answer.
  static Future<void> saveFromBody(dynamic body, String phone) async {
    if (body is Map) await PondyPass.save(body['hubTicket'], phone);
  }

  /// The installed app only: the admin's "Show other apps" switch.
  static Future<void> loadConfig() async {
    try {
      final body = await _api.get('/hub/config').timeout(_timeout);
      if (body is Map && body['showOtherApps'] is bool) {
        await PondyHub.setVisible(body['showOtherApps'] as bool);
      }
    } catch (_) {}
  }

  /// Sign in by the shared pass now and whenever a pass appears later.
  static Future<void> attach(SessionProvider session) async {
    await PondyPass.load();
    if (session.isLoggedIn) {
      PondyPass.hint ??= PondyPass.last10(session.phoneNumber);
    }
    if (!identical(_attached, session)) {
      _attached = session;
      PondyPass.phone.addListener(() => _try(session));
    }
    await _try(session);
  }

  /// Inside another app only (embedded.dart; owner, 9 Dec 2026): while the
  /// app around this one is logged out, Pondy Property does not stay logged
  /// in - it shows its own login (OTP). Checked when it opens and whenever
  /// the app around it logs out.
  static Future<void> guardGuest(SessionProvider session) async {
    Future<void> check({bool toLogin = true}) async {
      if (PondyOtp.hostPhone.value != null || !session.isLoggedIn) return;
      await session.signOut(quiet: true);
      if (toLogin) {
        AssistantNav.nav?.pushNamedAndRemoveUntil(AppRoutes.login, (_) => false);
      }
    }

    if (!identical(_guarded, session)) {
      _guarded = session;
      PondyOtp.hostPhone.addListener(() => check());
    }
    await check(toLogin: false);
  }

  /// The installed app only (main.dart): its OTP proves the number for the
  /// apps inside (lib/hub/pondy_otp.dart).
  static void offerOtp(SessionProvider session) {
    // The number Pondicherry Matrimony opens with, no OTP (owner, 9 Dec
    // 2026; lib/hub/pondy_otp.dart).
    // Only an Indian number opens the apps inside (a number from another
    // country is not "the same 10 digits" in India - 11 Dec 2026).
    void host() {
      final p = session.phoneNumber ?? '';
      final indian = !p.startsWith('+') || p.startsWith('+91');
      PondyOtp.setHostPhone(session.isLoggedIn && indian ? p : null);
    }
    session.addListener(host);
    host();
    PondyOtp.send = (phone) => AuthService.sendOtp(
        fullPhoneNumber: '+91$phone', countryCode: '+91');
    PondyOtp.verify = (phone, otp) async {
      final ticket =
          await AuthService.verifyOtp(fullPhoneNumber: '+91$phone', otp: otp);
      if (ticket is! String || ticket.isEmpty) throw 'Please log in again.';
      if (!session.isLoggedIn) {
        await session.signIn('+91$phone', freshLogin: false);
        AssistantNav.nav?.pushNamedAndRemoveUntil(
          AppRoutes.home,
          (_) => false,
          arguments: 'bottomHome',
        );
      }
      await PondyPass.save(ticket, phone);
    };
  }

  static Future<void> _try(SessionProvider session) async {
    if (_busy || session.isLoggedIn) return;
    final ticket = await PondyPass.ticket();
    if (ticket == null) return;
    _busy = true;
    try {
      final body = await _api
          .post('/hub/sso', data: {'ticket': ticket, 'loginMode': 'app'})
          .timeout(_timeout);
      if (body is! Map || body['ok'] != true) return;
      final phone = PondyPass.last10('${body['phone'] ?? ''}');
      if (phone.length != 10 || session.isLoggedIn) return;
      await session.signIn('+91$phone', freshLogin: false);
      await PondyPass.save(body['hubTicket'], phone);
      // Pondy Property moves between login and home by route, not by a gate:
      // signed in while its login (or splash) screen is up -> go home. Before
      // its MaterialApp exists there is no navigator yet; the splash then
      // sees the login and goes home itself.
      AssistantNav.nav?.pushNamedAndRemoveUntil(
        AppRoutes.home,
        (_) => false,
        arguments: 'bottomHome',
      );
    } catch (_) {
      // no network / old server / switched off: the login screen stays
    } finally {
      _busy = false;
    }
  }
}
