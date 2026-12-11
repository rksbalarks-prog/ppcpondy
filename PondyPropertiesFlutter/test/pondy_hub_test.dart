// Pondy hub (lib/hub/): switching between the host app and a guest app, the
// Android back button, pop-ups inside a guest app, and the guest's own saved
// data. Same test in every Pondy app.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:pondy_properties/hub/pondy_app_strip.dart';
import 'package:pondy_properties/hub/pondy_hub.dart';
import 'package:pondy_properties/hub/pondy_pass.dart';
import 'package:pondy_properties/hub/pondy_prefs.dart';
import 'package:shared_preferences/shared_preferences.dart';

final _guestNav = GlobalKey<NavigatorState>();
PondyLaunch? _lastLaunch;

/// A stand-in guest app: its own provider, MaterialApp and navigator.
PondyEmbedded _guest(PondyLaunch launch) {
  _lastLaunch = launch;
  return PondyEmbedded(
    navigator: _guestNav,
    app: Provider<String>.value(
      value: 'guest-provider',
      child: MaterialApp(
        navigatorKey: _guestNav,
        home: Builder(
          builder: (context) => Scaffold(
            body: Column(
              children: [
                const Text('GUEST HOME'),
                const PondyAppStrip(current: PondyApp.property),
                TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => const Scaffold(body: Text('GUEST PAGE 2')),
                    ),
                  ),
                  child: const Text('next'),
                ),
                TextButton(
                  // showDialog uses the ROOT navigator: it must be the
                  // guest's own, so the guest's providers are still there.
                  onPressed: () => showDialog<void>(
                    context: context,
                    builder: (ctx) => AlertDialog(
                      content: Text('dialog sees ${ctx.read<String>()}'),
                    ),
                  ),
                  child: const Text('dialog'),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

int _counterStarts = 0;
int _guestStarts = 0;

/// Counts its own starts. It wraps a whole app (above its MaterialApp, like
/// the real apps' providers / boot code), so an app that the hub throws away
/// and starts again shows up here.
class _Counter extends StatefulWidget {
  const _Counter({required this.child, this.guest = false});

  final Widget child;
  final bool guest;

  @override
  State<_Counter> createState() => _CounterState();
}

class _CounterState extends State<_Counter> {
  @override
  void initState() {
    super.initState();
    if (widget.guest) {
      _guestStarts++;
    } else {
      _counterStarts++;
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

Widget _hostApp() => MaterialApp(
      home: Scaffold(
        body: Column(
          children: const [
            Text('HOST HOME'),
            PondyAppStrip(current: PondyApp.rent, base: 'CH'),
          ],
        ),
      ),
    );

Future<void> _pumpHub(WidgetTester tester) async {
  PondyHub.setup(host: PondyApp.rent, apps: {PondyApp.property: _guest});
  await tester.pumpWidget(PondyHubRoot(child: _hostApp()));
}

void main() {
  testWidgets('strip opens the guest app inside, with the city', (tester) async {
    await _pumpHub(tester);
    expect(find.text('HOST HOME'), findsOneWidget);

    await tester.tap(find.text('Property'));
    await tester.pumpAndSettle();
    expect(PondyHub.showing.value, PondyApp.property);
    expect(find.text('GUEST HOME'), findsOneWidget);
    expect(find.text('HOST HOME'), findsNothing); // offstage
    expect(_lastLaunch?.base, 'CH');
    expect(_lastLaunch?.host, PondyApp.rent);
    expect(find.bySemanticsLabel('Back to Rent Pondy'), findsOneWidget);

    // the guest's own strip: its "Rent" pill = back to the host
    await tester.tap(find.text('Rent'));
    await tester.pumpAndSettle();
    expect(PondyHub.showing.value, PondyApp.rent);
    expect(find.text('HOST HOME'), findsOneWidget);
  });

  testWidgets('back goes back inside the guest, then to the host',
      (tester) async {
    await _pumpHub(tester);
    await tester.tap(find.text('Property'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('next'));
    await tester.pumpAndSettle();
    expect(find.text('GUEST PAGE 2'), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('GUEST HOME'), findsOneWidget);
    expect(PondyHub.showing.value, PondyApp.property);

    // On the guest's home, back asks first: no silent jump to the host
    // (owner, 10 Dec 2026). Cancel stays; "Open Rent Pondy" goes to the host.
    var pop = tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Exit the app?'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    await pop;
    expect(PondyHub.showing.value, PondyApp.property);
    expect(find.text('GUEST HOME'), findsOneWidget);

    pop = tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Open Rent Pondy'));
    await tester.pumpAndSettle();
    await pop;
    expect(PondyHub.showing.value, PondyApp.rent);
    expect(find.text('HOST HOME'), findsOneWidget);

    // the guest kept its place: open again, no rebuild from scratch
    _lastLaunch = null;
    await tester.tap(find.text('Property'));
    await tester.pumpAndSettle();
    expect(_lastLaunch, isNull);
    expect(find.text('GUEST HOME'), findsOneWidget);
  });

  testWidgets('switching keeps both apps alive: no restart, no errors',
      (tester) async {
    _counterStarts = 0;
    _guestStarts = 0;
    PondyHub.setup(host: PondyApp.rent, apps: {
      PondyApp.property: (launch) {
        final g = _guest(launch);
        return PondyEmbedded(
            navigator: g.navigator, app: _Counter(guest: true, child: g.app));
      },
    });
    await tester.pumpWidget(PondyHubRoot(
      child: _Counter(
        child: MaterialApp(
          navigatorKey: GlobalKey<NavigatorState>(), // like the real apps
          home: const Scaffold(
            body: Column(children: [
              Text('HOST HOME'),
              PondyAppStrip(current: PondyApp.rent),
            ]),
          ),
        ),
      ),
    ));

    for (var i = 0; i < 3; i++) {
      await tester.tap(find.text('Property'));
      await tester.pumpAndSettle();
      expect(find.text('GUEST HOME'), findsOneWidget);
      await tester.tap(find.text('next'));
      await tester.pumpAndSettle();
      await tester.binding.handlePopRoute(); // guest page 2 -> guest home
      await tester.pumpAndSettle();
      expect(find.text('GUEST HOME'), findsOneWidget);
      await tester.binding.handlePopRoute(); // guest home -> host
      await tester.pumpAndSettle();
      expect(find.text('HOST HOME'), findsOneWidget);
    }
    expect(_counterStarts, 1, reason: 'host app restarted on a switch');
    expect(_guestStarts, 1, reason: 'guest app restarted on a switch');
    expect(tester.takeException(), isNull);
  });

  testWidgets('a guest pop-up stays in the guest app and sees its providers',
      (tester) async {
    await _pumpHub(tester);
    await tester.tap(find.text('Property'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('dialog'));
    await tester.pumpAndSettle();
    expect(find.text('dialog sees guest-provider'), findsOneWidget);

    // back closes the pop-up, not the guest app
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('dialog sees guest-provider'), findsNothing);
    expect(PondyHub.showing.value, PondyApp.property);
  });

  testWidgets('back button on the host is left to the host', (tester) async {
    await _pumpHub(tester);
    final handled = await tester.binding.handlePopRoute();
    // nothing to pop on the host's home -> the platform closes the app
    expect(handled, isFalse);
    expect(PondyHub.showing.value, PondyApp.rent);
  });

  testWidgets('an app not built in yet says coming soon', (tester) async {
    await _pumpHub(tester);
    await tester.tap(find.text('Jobs'));
    await tester.pumpAndSettle();
    expect(find.textContaining('coming inside Rent Pondy'), findsOneWidget);
    expect(PondyHub.showing.value, PondyApp.rent);
  });

  test('guest saved data is kept apart from the host', () async {
    SharedPreferences.setMockInitialValues({
      'phoneNumber': '+919000000001', // the host's login
    });
    final guest = await PondyPrefs.scoped('pp');
    expect(guest.getString('phoneNumber'), isNull);

    await guest.setString('phoneNumber', '+919000000002');
    final host = await SharedPreferences.getInstance();
    expect(host.getString('phoneNumber'), '+919000000001');
    expect(guest.getString('phoneNumber'), '+919000000002');
    expect(guest.getKeys(), {'phoneNumber'});

    // a guest log-out that clears everything leaves the host signed in
    await guest.clear();
    expect(guest.getString('phoneNumber'), isNull);
    expect(host.getString('phoneNumber'), '+919000000001');
  });

  testWidgets('admin switch off hides the switch and stops opening apps',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    await _pumpHub(tester);
    expect(find.text('Property'), findsOneWidget);
    await PondyHub.setVisible(false);
    await tester.pumpAndSettle();
    expect(find.text('Property'), findsNothing);
    expect(PondyHub.canOpen(PondyApp.property), isFalse);
    expect(PondyHub.canOpen(PondyApp.rent), isTrue); // its own app, always
    await PondyHub.setVisible(true);
    await tester.pumpAndSettle();
    expect(find.text('Property'), findsOneWidget);
    // remembered for the next start
    PondyHub.visible.value = false;
    await PondyHub.loadVisibility();
    expect(PondyHub.visible.value, isTrue);
  });

  test('Pondy Pass keeps one ticket per installed app and forgets on logout',
      () async {
    SharedPreferences.setMockInitialValues({});
    final seen = <String?>[];
    void listener() => seen.add(PondyPass.phone.value);
    PondyPass.phone.addListener(listener);
    addTearDown(() => PondyPass.phone.removeListener(listener));

    // an old server sends no ticket: nothing changes
    await PondyPass.save(null, '+91 90000 00001');
    await PondyPass.save('', '9000000001');
    expect(await PondyPass.ticket(), isNull);

    await PondyPass.save('abc.def', '+91 90000 00001');
    expect(await PondyPass.ticket(), 'abc.def');
    expect(PondyPass.phone.value, '9000000001');

    // stored outside any guest app's prefix, so every app inside sees it
    final raw = await SharedPreferences.getInstance();
    expect(raw.getString('pondy_pass.ticket'), 'abc.def');
    final guest = await PondyPrefs.scoped('pp');
    expect(guest.getString('pondy_pass.ticket'), isNull);

    await PondyPass.clear();
    expect(await PondyPass.ticket(), isNull);
    expect(PondyPass.phone.value, isNull);
    expect(seen, ['9000000001', null]);
    expect(PondyPass.last10('+919876543210'), '9876543210');
  });
}
