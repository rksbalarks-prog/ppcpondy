// Pondy hub (1 Dec 2026): Rent Pondy, Pondy Property and Pondy Job each carry
// the other two INSIDE the app - no browser, no hand-off to another app. Each
// one keeps its own server, its own database, its own login and its own saved
// data; the hub only decides which app is on screen.
//
// THIS FOLDER (lib/hub/) IS THE SAME IN EVERY PONDY APP - change it in one,
// copy it to the others (tool/pondy_hub_sync.py warns when they differ).
//
// How it fits together
//  * main.dart: PondyHub.setup(host: <this app>, apps: {<guest>: <builder>})
//    and runApp(PondyHubRoot(child: <the app>)).
//  * A guest app is a GENERATED copy of the other app's lib/ in
//    lib/hub_apps/<key>/ (tool/pondy_hub_sync.py). Its entry is that app's
//    own lib/embedded.dart. Its saved data lives under its own prefix
//    (pondy_prefs.dart), so two logins never mix.
//  * PondyHubRoot keeps the host app and every opened guest app side by side
//    (only one on screen). They are siblings, NOT nested: each MaterialApp
//    keeps its own Navigator, so pop-ups, Provider lookups and "root
//    navigator" calls stay inside their own app.
//  * The Android back button reaches the hub first: inside a guest app it
//    goes back a screen and runs the guest's own back rules (e.g. Jobs goes
//    to its Home tab first). On the guest's home screen it asks "Exit the
//    app?" like the apps do on their own, with a button back to the host
//    (owner, 10 Dec 2026: back must not silently drop into the host app).
//  * PondyAppStrip (pondy_app_strip.dart) is the switch the users see.

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The Pondy apps. [matrimony] (Pondicherry Matrimony, 3 Dec 2026) only opens
/// INSIDE the other three: its own app carries none of them. Its copy is made
/// by tool/pm_hub_sync.py, which only reads that app.
enum PondyApp { rent, property, job, matrimony }

extension PondyAppInfo on PondyApp {
  String get title => switch (this) {
    PondyApp.rent => 'Rent Pondy',
    PondyApp.property => 'Pondy Property',
    PondyApp.job => 'Pondy Job',
    PondyApp.matrimony => 'Pondicherry Matrimony',
  };

  /// One word for the switch pills.
  String get short => switch (this) {
    PondyApp.rent => 'Rent',
    PondyApp.property => 'Property',
    PondyApp.job => 'Jobs',
    PondyApp.matrimony => 'Matrimony',
  };

  String get tagline => switch (this) {
    PondyApp.rent => 'Rent a home',
    PondyApp.property => 'Buy & sell',
    PondyApp.job => 'Find a job',
    PondyApp.matrimony => 'Find your life partner',
  };

  /// Bundled in every Pondy app under assets/hub/.
  String get logo => switch (this) {
    PondyApp.rent => 'assets/hub/rent_pondy.png',
    PondyApp.property => 'assets/hub/pondy_property.jpg',
    PondyApp.job => 'assets/hub/pondy_job.png',
    PondyApp.matrimony => 'assets/hub/pondy_matrimony.png',
  };

  Color get color => switch (this) {
    PondyApp.rent => const Color(0xFF14A44D),
    PondyApp.property => const Color(0xFF1E40E6),
    PondyApp.job => const Color(0xFF262262),
    PondyApp.matrimony => const Color(0xFF0C7A3E),
  };
}

/// What the host hands a guest app when it opens it.
class PondyLaunch {
  const PondyLaunch({required this.host, this.base});

  /// The app the person is really in (for "back to ..." and tagging).
  final PondyApp host;

  /// City the host was showing: 'PY' (Pondicherry) or 'CH' (Chennai).
  final String? base;
}

/// A guest app, ready to mount: its MaterialApp and that app's navigator key.
class PondyEmbedded {
  const PondyEmbedded({required this.app, required this.navigator});

  final Widget app;
  final GlobalKey<NavigatorState> navigator;
}

typedef PondyAppBuilder = PondyEmbedded Function(PondyLaunch launch);

class PondyHub {
  PondyHub._();

  static PondyApp _host = PondyApp.rent;
  static final Map<PondyApp, PondyAppBuilder> _apps = {};
  static _PondyHubRootState? _root;

  /// The app on screen right now (the host while no guest is open).
  static final ValueNotifier<PondyApp> showing = ValueNotifier(PondyApp.rent);

  /// The app the person installed.
  static PondyApp get host => _host;

  /// Every app, the installed one FIRST, then the rest in their usual order
  /// (login switch grid + switch strip; owner, 15 Dec 2026).
  static List<PondyApp> get ordered =>
      [_host, ...PondyApp.values.where((a) => a != _host)];

  /// The admin's "Show other apps inside the app" switch (the installed app's
  /// own server, read by its lib/hub_login.dart). Off = no switch strip, no
  /// "Our apps" menu, nothing opens inside. Remembered for the next start.
  static final ValueNotifier<bool> visible = ValueNotifier(true);
  static const _kVisible = 'pondy_hub.visible';

  /// The last known switch value, before the server answers (main()).
  static Future<void> loadVisibility() async {
    final p = await SharedPreferences.getInstance();
    visible.value = p.getBool(_kVisible) ?? true;
  }

  static Future<void> setVisible(bool on) async {
    visible.value = on;
    final p = await SharedPreferences.getInstance();
    await p.setBool(_kVisible, on);
  }

  /// Call once from main(), before runApp.
  static void setup({
    required PondyApp host,
    Map<PondyApp, PondyAppBuilder> apps = const {},
  }) {
    _host = host;
    _apps
      ..clear()
      ..addAll(apps);
    showing.value = host;
  }

  /// True when [app] can be opened inside this app.
  static bool canOpen(PondyApp app) =>
      app == _host || (visible.value && _apps.containsKey(app));

  /// Show [app]. Its own app -> back to the host; a guest app -> open it
  /// (it keeps its place if it was opened before). [base] = the city the
  /// caller is showing, used the first time the guest opens.
  static void open(BuildContext context, PondyApp app, {String? base}) {
    if (app == showing.value) return;
    final root = _root;
    if (app == _host) {
      root?._showHost();
      return;
    }
    final builder = _apps[app];
    if (root == null || builder == null) {
      _comingSoon(context, app);
      return;
    }
    root._showGuest(app, builder, PondyLaunch(host: _host, base: base));
  }

  /// Back to the app the person installed.
  static void backToHost() => _root?._showHost();

  static void _comingSoon(BuildContext context, PondyApp app) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        contentPadding: const EdgeInsets.fromLTRB(24, 22, 24, 8),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: Image.asset(
                app.logo,
                width: 64,
                height: 64,
                fit: BoxFit.cover,
              ),
            ),
            const SizedBox(height: 14),
            Text(
              app.title,
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 6),
            Text(
              '${app.title} is coming inside ${_host.title} very soon.',
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 14, color: Colors.black54),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }
}

/// Wrap the whole app with this in main(): runApp(PondyHubRoot(child: app)).
class PondyHubRoot extends StatefulWidget {
  const PondyHubRoot({super.key, required this.child});

  /// The host app (its MaterialApp, with its providers above it).
  final Widget child;

  @override
  State<PondyHubRoot> createState() => _PondyHubRootState();
}

class _PondyHubRootState extends State<PondyHubRoot>
    with WidgetsBindingObserver {
  /// Guest apps opened so far, kept alive so switching back is instant.
  final Map<PondyApp, PondyEmbedded> _guests = {};

  /// Bumped on every switch, so the incoming app fades in.
  int _switches = 0;

  @override
  void initState() {
    super.initState();
    PondyHub._root = this;
    // Added before the apps below mount, so the back button reaches the hub
    // before any app's Navigator.
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (identical(PondyHub._root, this)) PondyHub._root = null;
    super.dispose();
  }

  void _showGuest(PondyApp app, PondyAppBuilder builder, PondyLaunch launch) {
    _guests.putIfAbsent(app, () => builder(launch));
    _switchTo(app);
  }

  void _showHost() => _switchTo(PondyHub._host);

  void _switchTo(PondyApp app) {
    if (PondyHub.showing.value == app) return;
    // A text field in the app being hidden must not keep the keyboard up.
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      PondyHub.showing.value = app;
      _switches++;
    });
  }

  /// True while the "Exit the app?" box is up (a second back press closes it).
  bool _askingExit = false;

  @override
  Future<bool> didPopRoute() async {
    final current = PondyHub.showing.value;
    if (current == PondyHub._host) return false; // the host handles its own
    final nav = _guests[current]?.navigator.currentState;
    if (nav == null) {
      _showHost();
      return true;
    }
    // A page or pop-up is open, or the guest's home has its own back rule
    // (PopScope: e.g. another tab goes back to Home first): let it run.
    if (await nav.maybePop()) return true;
    // The guest's home screen with nothing left to go back to.
    if (_askingExit) return true;
    _askingExit = true;
    try {
      final choice = await _askExit(nav, current);
      if (!mounted) return true;
      if (choice == 'host') {
        _showHost();
      } else if (choice == 'exit') {
        await SystemNavigator.pop();
      }
    } finally {
      _askingExit = false;
    }
    return true;
  }

  Future<String?> _askExit(NavigatorState nav, PondyApp current) {
    final ctx = nav.overlay?.context ?? nav.context;
    final host = PondyHub._host;
    return showDialog<String>(
      context: ctx,
      builder: (c) => AlertDialog(
        title: const Text('Exit the app?'),
        content: Text('You are in ${current.title}. Exit, or go back to ${host.title}?'),
        actionsAlignment: MainAxisAlignment.spaceBetween,
        actions: [
          TextButton(
            onPressed: () => Navigator.of(c).pop('host'),
            child: Text('Open ${host.title}'),
          ),
          Row(mainAxisSize: MainAxisSize.min, children: [
            TextButton(
              onPressed: () => Navigator.of(c).pop(),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () => Navigator.of(c).pop('exit'),
              child: const Text('Exit'),
            ),
          ]),
        ],
      ),
    );
  }

  // The app's widget must sit at the SAME place in the tree whether it is
  // showing or hidden: moving it (e.g. wrapping it in an animation only while
  // visible) makes Flutter throw the whole app away and start it again on every
  // switch, and its navigator key then briefly exists twice. So the fade is a
  // widget that is always there and only replays its animation.
  Widget _layer(PondyApp app, Widget child) {
    final visible = PondyHub.showing.value == app;
    return Offstage(
      key: ValueKey('pondy-hub-${app.name}'),
      offstage: !visible,
      child: TickerMode(
        enabled: visible,
        child: _FadeIn(
          play: visible ? _switches : -1,
          child: child,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final host = PondyHub._host;
    final current = PondyHub.showing.value;
    return Directionality(
      textDirection: TextDirection.ltr,
      child: Stack(
        fit: StackFit.expand,
        children: [
          _layer(host, widget.child),
          for (final entry in _guests.entries)
            _layer(entry.key, entry.value.app),
          if (current != host) _BackToHostButton(host: host, onTap: _showHost),
        ],
      ),
    );
  }
}

/// Fades its child in whenever [play] changes to a new non-negative value,
/// without ever moving the child in the tree (so the app inside keeps all its
/// state). -1 = hidden, nothing to play.
class _FadeIn extends StatefulWidget {
  const _FadeIn({required this.play, required this.child});

  final int play;
  final Widget child;

  @override
  State<_FadeIn> createState() => _FadeInState();
}

class _FadeInState extends State<_FadeIn> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 260),
    value: 1,
  );
  late final Animation<double> _t =
      CurvedAnimation(parent: _c, curve: Curves.easeOutCubic);

  @override
  void didUpdateWidget(covariant _FadeIn old) {
    super.didUpdateWidget(old);
    if (widget.play >= 0 && widget.play != old.play && widget.play > 0) {
      _c.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _t,
      child: widget.child,
      builder: (context, child) => Opacity(
        opacity: _t.value,
        child: Transform.scale(scale: 0.98 + 0.02 * _t.value, child: child),
      ),
    );
  }
}

/// The round "back to the host app" button floating on the left edge of a guest app.
class _BackToHostButton extends StatelessWidget {
  const _BackToHostButton({required this.host, required this.onTap});

  final PondyApp host;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    // Above every MaterialApp, so read the screen straight from the view.
    // The inner Stack only takes taps on the button itself.
    return Positioned.fill(
      child: MediaQuery.fromView(
        view: View.of(context),
        child: Builder(
          builder: (context) {
            final size = MediaQuery.sizeOf(context);
            return Stack(
              children: [
                Positioned(
                  left: 0,
                  top: size.height * 0.58,
                  child: Semantics(
                    button: true,
                    label: 'Back to ${host.title}',
                    child: GestureDetector(
                      onTap: onTap,
                      child: Container(
                        padding: const EdgeInsets.fromLTRB(6, 6, 10, 6),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: const BorderRadius.horizontal(
                            right: Radius.circular(30),
                          ),
                          border: Border.all(color: host.color, width: 1.5),
                          boxShadow: const [
                            BoxShadow(
                              color: Color(0x33000000),
                              blurRadius: 10,
                              offset: Offset(0, 3),
                            ),
                          ],
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.arrow_back_ios_new_rounded,
                              size: 13,
                              color: host.color,
                            ),
                            const SizedBox(width: 3),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: Image.asset(
                                host.logo,
                                width: 30,
                                height: 30,
                                fit: BoxFit.cover,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}
