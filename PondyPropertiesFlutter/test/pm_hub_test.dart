// Pondicherry Matrimony inside this app (tool/pm_overlay/): what a person sees
// when they switch to it, and that one person's matrimony login never stays
// for another. Same test in every Pondy app.

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:pondy_properties/hub/pondy_app_strip.dart';
import 'package:pondy_properties/hub/pondy_hub.dart';
import 'package:pondy_properties/hub/pondy_otp.dart';
import 'package:pondy_properties/hub/pondy_pass.dart';
import 'package:pondy_properties/hub/pondy_prefs.dart';
import 'package:pondy_properties/hub_apps/pm/api_http.dart' show appNavigatorKey;
import 'package:pondy_properties/hub_apps/pm/brand.dart';
import 'package:pondy_properties/hub_apps/pm/embedded.dart';
import 'package:pondy_properties/hub_apps/pm/pm_hub_login.dart';
import 'package:pondy_properties/hub_apps/pm/pm_hub_teaser.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _a = '9000000001';
const _b = '9000000002';

int _calls = 0;
final _urls = <String>{};
final _sentKeys = <String>{};

Map<String, dynamic> _member(String phone) => {
      'status': 0,
      'flag': 'x',
      'userDetails': {
        'id': 77,
        'profile_id': ' PM77 ',
        'name': 'Test',
        'gender': 'Male',
        'mobileNo': phone,
        'age': '31',
        'fromAge': '20',
        'toAge': 30,
        'profile_completed_percent': '80',
        'token': 'tok-$phone',
        'caste': ' c ',
      },
    };

void _server(Map<String, dynamic> Function() reply, {int code = 200}) {
  PmHubLogin.send = (url, body) async {
    _calls++;
    // plain checks: expect() is refused while the tester is typing
    _urls.add('$url');
    _sentKeys.addAll(body.keys);
    return http.Response(jsonEncode(reply()), code);
  };
}

Future<SharedPreferences> _pm() => PondyPrefs.scoped('pm');

Future<void> _pass(String phone) => PondyPass.save('t.$phone', phone);

void main() {
  setUp(() async {
    final p = await SharedPreferences.getInstance();
    await p.clear();
    await PondyPass.clear();
    PmHubLogin.reset();
    PondyOtp.send = null;
    PondyOtp.verify = null;
    PondyOtp.setHostPhone(null);
    PmHubLogin.clearCaches = () async {};
    _calls = 0;
    PmHubGate.home = () => const Text('PM HOME');
    PmHubGate.login = () => const Text('PM LOGIN');
    PmHubGate.register =
        (phone) => Scaffold(appBar: AppBar(), body: Text('REGISTER $phone'));
    // no profiles pop-up unless a test asks for it (it would call the server)
    PmHubGate.teaser = (context, wanted) async {};
    PmHubTeaser.reset();
  });

  tearDown(() {
    expect(
        _urls.every(
            (u) => u.endsWith('pondyHub/login') || u.endsWith('pondyHub/phone')),
        isTrue);
    // the pass / the number and nothing else leaves the phone
    expect(_sentKeys.difference({'ticket', 'mobile'}), isEmpty);
    _urls.clear();
    _sentKeys.clear();
  });

  setUpAll(() => SharedPreferences.setMockInitialValues({}));

  test('nobody logged in around it: the matrimony login page, no call',
      () async {
    _server(() => throw 'must not be called');
    expect((await PmHubLogin.decide()).step, PmHubStep.login);
    expect(_calls, 0);
  });

  test('a number with a profile: home, with the app\'s own login kept',
      () async {
    _server(() => _member(_a));
    await _pass(_a);
    expect((await PmHubLogin.decide()).step, PmHubStep.home);
    final p = await _pm();
    expect(p.getString('id'), '77');
    expect(p.getString('token'), 'tok-$_a');
    expect(p.getString('profile_id'), 'PM77');
    expect(p.getInt('age'), 31);
    expect(p.getInt('toAge'), 30);
    expect(p.getInt('profile_completed_percent'), 80);
    // next time: straight home, the server is not asked again
    expect((await PmHubLogin.decide()).step, PmHubStep.home);
    expect(_calls, 1);
  });

  test('no profile: register with that number', () async {
    _server(() => {'status': 3, 'mobile': _a});
    await _pass(_a);
    final s = await PmHubLogin.decide();
    expect(s.step, PmHubStep.register);
    expect(s.phone, _a);
    expect(await PmHubLogin.signedIn(), isFalse);
  });

  test('closed profile, refused pass, old server, no internet', () async {
    await _pass(_a);
    _server(() => {'status': 1, 'statusText': 'Closed'});
    final s = await PmHubLogin.decide();
    expect(s.step, PmHubStep.closed);
    expect(s.message, 'Closed');
    _server(() => {'status': 4});
    expect((await PmHubLogin.decide()).step, PmHubStep.login);
    _server(() => {}, code: 404);
    expect((await PmHubLogin.decide()).step, PmHubStep.login);
    _server(() => {}, code: 500);
    expect((await PmHubLogin.decide()).step, PmHubStep.offline);
    PmHubLogin.send = (_, _) async => throw Exception('no net');
    expect((await PmHubLogin.decide()).step, PmHubStep.offline);
    PmHubLogin.send = (_, _) async => http.Response('<html>', 200);
    expect((await PmHubLogin.decide()).step, PmHubStep.offline);
    expect(await PmHubLogin.signedIn(), isFalse);
  });

  test('another number: the first person\'s matrimony login is gone', () async {
    _server(() => _member(_a));
    await _pass(_a);
    await PmHubLogin.decide();
    var wiped = 0;
    PmHubLogin.clearCaches = () async => wiped++;
    _server(() => {'status': 3});
    await _pass(_b);
    final s = await PmHubLogin.decide();
    expect(s.step, PmHubStep.register);
    expect(s.phone, _b);
    expect((await _pm()).getString('token'), isNull);
    expect(wiped, 1);
  });

  test('logged out elsewhere while the phone was closed: wiped too', () async {
    _server(() => _member(_a));
    await _pass(_a);
    await PmHubLogin.decide();
    PmHubLogin.reset(); // the app was closed
    await PondyPass.clear();
    expect((await PmHubLogin.decide()).step, PmHubStep.login);
    expect((await _pm()).getString('token'), isNull);
  });

  test('a profile registered with the pass goes with the pass', () async {
    _server(() => {'status': 3});
    await _pass(_a);
    await PmHubLogin.decide();
    final p = await _pm(); // what the register page keeps
    await p.setString('id', '88');
    await p.setInt('login_time',
        DateTime.now().difference(DateTime(1971, 1, 1)).inMinutes);
    expect((await PmHubLogin.decide()).step, PmHubStep.home);
    await _pass(_b);
    expect((await PmHubLogin.decide()).step, PmHubStep.register);
    expect(p.getString('id'), isNull);
  });

  test('a login made on the matrimony login page itself is left alone',
      () async {
    await PmHubLogin.decide();
    final p = await _pm();
    await p.setString('id', '99');
    await p.setInt('login_time',
        DateTime.now().difference(DateTime(1971, 1, 1)).inMinutes);
    _server(() => _member(_a));
    await _pass(_a);
    expect((await PmHubLogin.decide()).step, PmHubStep.home);
    expect(p.getString('id'), '99');
    expect(_calls, 0);
  });

  test('matrimony Logout forgets the pass, so it does not sign back in',
      () async {
    _server(() => _member(_a));
    await _pass(_a);
    await PmHubLogin.decide();
    await PmHubLogin.loggedOut();
    for (final k in (await _pm()).getKeys()) {
      await (await _pm()).remove(k); // what the app's Logout does
    }
    expect(PondyPass.phone.value, isNull);
    expect((await PmHubLogin.decide()).step, PmHubStep.login);
    expect(_calls, 1);
  });

  test('a token refused again and again ends at the login page', () async {
    _server(() => _member(_a));
    await _pass(_a);
    await PmHubLogin.decide();
    for (final k in (await _pm()).getKeys()) {
      await (await _pm()).remove(k);
    }
    PmHubLogin.refusedByServer();
    expect((await PmHubLogin.decide()).step, PmHubStep.login);
    expect(_calls, 1);
  });

  test('logged out while the server was answering: nothing is kept', () async {
    await _pass(_a);
    PmHubLogin.send = (_, _) async {
      await PondyPass.clear();
      return http.Response(jsonEncode(_member(_a)), 200);
    };
    expect((await PmHubLogin.decide()).step, PmHubStep.login);
    expect((await _pm()).getString('token'), isNull);
  });

  test('the copy is always Pondicherry Matrimony', () {
    expect(kIsTm, isFalse);
    expect(Brand.logoAsset, 'assets/hub_pm/images/logo.png');
  });

  Widget gate() => MaterialApp(
        navigatorKey: appNavigatorKey,
        initialRoute: '/',
        routes: {'/': (_) => const PmHubGate()},
      );

  testWidgets('no profile opens Register; back offers it again',
      (tester) async {
    _server(() => {'status': 3});
    await _pass(_a);
    await tester.pumpWidget(gate());
    await tester.pumpAndSettle();
    expect(find.text('REGISTER $_a'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('No profile with $_a yet'), findsOneWidget);
    await tester.tap(find.text('Create my profile'));
    await tester.pumpAndSettle();
    expect(find.text('REGISTER $_a'), findsOneWidget);
  });

  testWidgets('logging in around it later moves the login page to Home',
      (tester) async {
    _server(() => _member(_a));
    await tester.pumpWidget(gate());
    await tester.pumpAndSettle();
    expect(find.text('PM LOGIN'), findsOneWidget);
    await _pass(_a);
    await tester.pumpAndSettle();
    expect(find.text('PM HOME'), findsOneWidget);
    // and logging out around it takes the profile off the screen
    await PondyPass.clear();
    await tester.pumpAndSettle();
    expect(find.text('PM HOME'), findsNothing);
    expect(find.text('PM LOGIN'), findsOneWidget);
  });

  // a real-looking pass, so its version and date can be read
  String pass(int v, {int days = 100}) {
    final exp = DateTime.now().add(Duration(days: days));
    final j = jsonEncode(
        {'v': v, 'p': _a, 'iss': 'pj', 'exp': exp.millisecondsSinceEpoch ~/ 1000});
    return '${base64Url.encode(utf8.encode(j)).replaceAll('=', '')}.sig';
  }

  test('an old or expired saved pass is dropped, the number stays as a hint',
      () async {
    Future<String?> reload(String ticket) async {
      await PondyPass.save(ticket, _a);
      PondyPass.hint = null;
      PondyPass.forgetLoaded();
      await PondyPass.load();
      return PondyPass.ticket();
    }

    expect(await reload(pass(2)), isNull);
    expect(PondyPass.phone.value, isNull);
    expect(PondyPass.hint, _a);
    expect(await reload(pass(3, days: -1)), isNull);
    expect(await reload(pass(3)), isNotNull);
    expect(PondyPass.phone.value, _a);
  });

  void otp({String? newPass = 't.new'}) {
    PondyOtp.send = (phone) async => _calls += 100;
    PondyOtp.verify = (phone, code) async {
      if (code != '123456') throw 'Invalid OTP';
      await PondyPass.save(newPass, phone);
    };
  }

  Future<void> enter(WidgetTester tester, String code) async {
    await tester.enterText(find.byKey(const ValueKey('pm-confirm-otp')), code);
    await tester.pumpAndSettle();
  }

  testWidgets('no good pass: number filled in, OTP once, then Register',
      (tester) async {
    otp();
    PondyPass.hint = _a;
    _server(() => {'status': 3});
    await tester.pumpWidget(gate());
    await tester.pumpAndSettle();
    expect(find.text('PM LOGIN'), findsNothing);
    expect(find.text(_a), findsOneWidget);
    await tester.tap(find.text('Send OTP'));
    await tester.pumpAndSettle();
    await enter(tester, '111111');
    expect(find.text('Invalid OTP'), findsOneWidget);
    await enter(tester, '123456');
    expect(find.text('REGISTER $_a'), findsOneWidget);
    expect(find.text('PM LOGIN'), findsNothing);
    expect(_calls, 101); // one code sent, the matrimony server asked once
    appNavigatorKey.currentState!.pop();
    await tester.pumpAndSettle();
    expect(find.text('No profile with $_a yet'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a pass the server refuses: OTP once, then Home', (tester) async {
    otp();
    await _pass(_a);
    _server(() => {'status': 4});
    await tester.pumpWidget(gate());
    await tester.pumpAndSettle();
    expect(find.text('Send OTP'), findsOneWidget);
    expect(find.text(_a), findsOneWidget);
    _server(() => _member(_a));
    await tester.tap(find.text('Send OTP'));
    await tester.pumpAndSettle();
    await enter(tester, '123456');
    expect(find.text('PM HOME'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('still refused right after the OTP: no endless asking',
      (tester) async {
    otp();
    _server(() => {'status': 4});
    await _pass(_a);
    await tester.pumpWidget(gate());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Send OTP'));
    await tester.pumpAndSettle();
    await enter(tester, '123456');
    expect(find.text('PM LOGIN'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a number that is not 10 digits is not sent', (tester) async {
    otp();
    _server(() => throw 'must not be called');
    PondyPass.hint = null;
    await tester.pumpWidget(gate());
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byKey(const ValueKey('pm-confirm-phone')), '12345');
    await tester.tap(find.text('Send OTP'));
    await tester.pumpAndSettle();
    expect(find.text('Enter your 10-digit mobile number.'), findsOneWidget);
    expect(_calls, 0);
  });

  testWidgets('after Logout, back does not show the old pages', (tester) async {
    _server(() => _member(_a));
    await _pass(_a);
    await tester.pumpWidget(gate());
    await tester.pumpAndSettle();
    expect(find.text('PM HOME'), findsOneWidget);
    await PmHubLogin.loggedOut();
    for (final k in (await _pm()).getKeys()) {
      await (await _pm()).remove(k);
    }
    appNavigatorKey.currentState!.pushNamed('/'); // as DashboardWidget does
    await tester.pumpAndSettle();
    expect(find.text('PM LOGIN'), findsOneWidget);
    expect(appNavigatorKey.currentState!.canPop(), isFalse);
  });

  testWidgets('no internet: try again', (tester) async {
    PmHubLogin.send = (_, _) async => throw Exception('no net');
    await _pass(_a);
    await tester.pumpWidget(gate());
    await tester.pumpAndSettle();
    expect(find.text('Could not connect'), findsOneWidget);
    _server(() => _member(_a));
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('PM HOME'), findsOneWidget);
  });

  testWidgets('four buttons fit a small phone', (tester) async {
    tester.view.physicalSize = const Size(320, 600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(
        body: Align(
          alignment: Alignment.topCenter,
          child: PondyAppStrip(current: PondyApp.rent),
        ),
      ),
    ));
    expect(tester.takeException(), isNull);
    for (final t in ['Rent', 'Property', 'Jobs', 'Matrimony']) {
      expect(find.text(t), findsOneWidget);
    }
    expect(tester.getSize(find.byType(PondyAppStrip)).height, lessThan(75));
  });

  testWidgets('the real matrimony app inside opens on its login page',
      (tester) async {
    await tester.pumpWidget(const PmGuest());
    await tester.pumpAndSettle();
    expect(find.text('PM LOGIN'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  // 9 Dec 2026 (owner): no OTP - the number the app around it is logged in
  // with opens the profile, or Register.
  group('no pass, logged in around it', () {
    void byRoute(Map<String, dynamic> Function(String route, Map body) r) {
      PmHubLogin.send = (url, body) async {
        _calls++;
        _urls.add('$url');
        _sentKeys.addAll(body.keys);
        return http.Response(
            jsonEncode(r('$url'.split('r=').last, body)), 200);
      };
    }

    test('a profile: Home straight away, no OTP', () async {
      PondyOtp.setHostPhone('+91 $_a');
      final sent = <Map>[];
      byRoute((route, body) {
        sent.add({'route': route, ...body});
        return _member(_a);
      });
      expect((await PmHubLogin.decide()).step, PmHubStep.home);
      expect(sent, [
        {'route': 'pondyHub/phone', 'mobile': _a}
      ]);
      expect((await _pm()).getString('token'), 'tok-$_a');
    });

    test('no profile: Register with that number', () async {
      PondyOtp.setHostPhone(_a);
      byRoute((_, _) => {'status': 3, 'mobile': _a});
      final s = await PmHubLogin.decide();
      expect(s.step, PmHubStep.register);
      expect(s.phone, _a);
    });

    test('a pass the server refuses: the number is tried next', () async {
      await _pass(_a);
      PondyOtp.setHostPhone(_a);
      final routes = <String>[];
      byRoute((route, _) {
        routes.add(route);
        return route == 'pondyHub/login' ? {'status': 4} : _member(_a);
      });
      expect((await PmHubLogin.decide()).step, PmHubStep.home);
      expect(routes, ['pondyHub/login', 'pondyHub/phone']);
    });

    test('a good pass is still used first, the number is not sent', () async {
      await _pass(_a);
      PondyOtp.setHostPhone(_a);
      final routes = <String>[];
      byRoute((route, _) {
        routes.add(route);
        return _member(_a);
      });
      expect((await PmHubLogin.decide()).step, PmHubStep.home);
      expect(routes, ['pondyHub/login']);
    });

    test('logged out around it: the matrimony login made this way goes',
        () async {
      PondyOtp.setHostPhone(_a);
      byRoute((_, _) => _member(_a));
      expect((await PmHubLogin.decide()).step, PmHubStep.home);
      PondyOtp.setHostPhone(null);
      expect((await PmHubLogin.decide()).step, PmHubStep.login);
      expect(await PmHubLogin.signedIn(), isFalse);
    });

    test('another number around it: the first one\'s login goes', () async {
      PondyOtp.setHostPhone(_a);
      byRoute((_, body) => _member('${body['mobile']}'));
      expect((await PmHubLogin.decide()).step, PmHubStep.home);
      PondyOtp.setHostPhone(_b);
      expect((await PmHubLogin.decide()).step, PmHubStep.home);
      expect((await _pm()).getString('token'), 'tok-$_b');
    });

    test('the server\'s phone door shut: the OTP card as before', () async {
      PondyOtp.send = (_) async {};
      PondyOtp.verify = (_, _) async {};
      PondyOtp.setHostPhone(_a);
      byRoute((_, _) => {'status': 4});
      expect((await PmHubLogin.decide()).step, PmHubStep.confirm);
    });
  });
  group('profiles pop-up over Register', () {
    Map<String, dynamic> card(String id, String gender, {Object height = 160}) =>
        {
          'profile_id': id,
          'gender': gender,
          'age': 26,
          'height': height,
          'religion': 'Hindu',
          'mother_tongue': 'Tamil',
          'education': 'B.E.',
          'occupation': 'Engineer',
          'city': 'Pondicherry',
          'state': 'Puducherry',
          'photo': 'up-$id.jpg',
        };

    Widget gate() => MaterialApp(
          navigatorKey: appNavigatorKey,
          initialRoute: '/',
          routes: {'/': (_) => const PmHubGate()},
        );

    test('a showcase card: Bride / Groom for a name, photo needed', () {
      final b = PmHubTeaser.cardFrom(card('PM1', 'Female'))!;
      expect(b.name, 'Bride');
      expect(b.age, 26);
      expect(b.height, 160);
      expect(b.prfl_img, 'up-PM1.jpg');
      expect(b.photoEveryone, 1);
      expect(PmHubTeaser.cardFrom(card('PM2', 'Male'))!.name, 'Groom');
      // a height typed in feet is left out
      expect(PmHubTeaser.cardFrom(card('PM3', 'Male', height: 5))!.height, 0);
      expect(PmHubTeaser.cardFrom({...card('PM4', 'Female'), 'photo': ''}),
          isNull);
      expect(
          PmHubTeaser.cardFrom(
              {...card('PM5', 'Female'), 'photo': 'default_female.png'}),
          isNull);
    });

    test('brides and grooms take turns, each with its own id', () {
      final b = [for (final i in [1, 2, 3]) PmHubTeaser.cardFrom(card('B$i', 'Female'))!];
      final g = [PmHubTeaser.cardFrom(card('G1', 'Male'))!];
      final m = PmHubTeaser.mix(b, g);
      expect([for (final r in m) r.profile_id], ['B1', 'G1', 'B2', 'B3']);
      expect({for (final r in m) r.id}.length, 4);
      expect(m.every((r) => r.id < 0), isTrue);
    });

    // animations move only on frames: step through time
    Future<void> run(WidgetTester tester, Duration d) async {
      for (var left = d; left > Duration.zero; left -= const Duration(milliseconds: 250)) {
        await tester.pump(const Duration(milliseconds: 250));
      }
    }

    void withCards() {
      PmHubTeaser.fetch = () async => PmHubTeaser.mix(
            [PmHubTeaser.cardFrom(card('PMB1', 'Female'))!],
            [PmHubTeaser.cardFrom(card('PMG1', 'Male'))!],
          );
      PmHubGate.teaser = PmHubTeaser.show;
    }

    testWidgets('no profile: Register, the pop-up over it, gone by itself',
        (tester) async {
      withCards();
      _server(() => {'status': 3});
      await _pass(_a);
      await tester.pumpWidget(gate());
      await run(tester, const Duration(seconds: 3));
      expect(find.byKey(const ValueKey('pm-teaser')), findsOneWidget);
      expect(find.textContaining('Bride, 26'), findsWidgets);
      await run(tester, PmHubTeaser.life - const Duration(seconds: 3));
      expect(find.byKey(const ValueKey('pm-teaser')), findsOneWidget);
      await run(tester, const Duration(seconds: 5));
      expect(find.byKey(const ValueKey('pm-teaser')), findsNothing);
      expect(find.text('REGISTER $_a'), findsOneWidget);
    });

    testWidgets('Register free closes it; Create my profile shows no pop-up',
        (tester) async {
      withCards();
      _server(() => {'status': 3});
      await _pass(_a);
      await tester.pumpWidget(gate());
      await run(tester, const Duration(seconds: 3));
      await tester.tap(find.byKey(const ValueKey('pm-teaser-register')));
      await run(tester, const Duration(seconds: 2));
      expect(find.byKey(const ValueKey('pm-teaser')), findsNothing);
      expect(find.text('REGISTER $_a'), findsOneWidget);
      // back, then Create my profile: straight to the page
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.tap(find.text('Create my profile'));
      await run(tester, const Duration(seconds: 2));
      expect(find.byKey(const ValueKey('pm-teaser')), findsNothing);
      expect(find.text('REGISTER $_a'), findsOneWidget);
    });

    testWidgets('no profiles to show: just Register', (tester) async {
      PmHubTeaser.fetch = () async => [];
      PmHubGate.teaser = PmHubTeaser.show;
      _server(() => {'status': 3});
      await _pass(_a);
      await tester.pumpWidget(gate());
      await run(tester, const Duration(seconds: 3));
      expect(find.byKey(const ValueKey('pm-teaser')), findsNothing);
      expect(find.text('REGISTER $_a'), findsOneWidget);
    });
  });
}
