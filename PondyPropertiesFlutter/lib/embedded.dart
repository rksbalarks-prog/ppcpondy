// Pondy Property as a guest app INSIDE Rent Pondy / Pondy Job (lib/hub/).
//
// The other apps carry a generated copy of this lib/ folder
// (tool/pondy_hub_sync.py) and open Pondy Property through
// PondyPropertyEmbedded.create. It is main.dart's app without the parts that
// belong to the installed app only: no Firebase push (the device token is the
// host app's), no Clarity session of its own (the host's covers it).
// Same server and database as the Pondy Property app; its login and saved
// data are kept apart from the host's (hub/pondy_prefs.dart).

import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:pondy_properties/hub/pondy_hub.dart';
import 'package:provider/provider.dart';

import 'assistant/assistant_client.dart';
import 'assistant/assistant_controller.dart';
import 'assistant/assistant_fab_slot.dart';
import 'assistant/assistant_strings.dart';
import 'assistant/assistant_widget.dart';
import 'core/city_base.dart';
import 'core/theme.dart';
import 'hub_login.dart';
import 'routes.dart';
import 'state/session_provider.dart';
import 'widgets/common.dart';

class PondyPropertyEmbedded {
  PondyPropertyEmbedded._();

  static PondyEmbedded create(PondyLaunch launch) => PondyEmbedded(
    // The key the assistant overlay already uses to reach the Navigator.
    navigator: AssistantNav.navigatorKey,
    app: _PondyPropertyGuest(launch: launch),
  );
}

class _PondyPropertyGuest extends StatefulWidget {
  const _PondyPropertyGuest({required this.launch});

  final PondyLaunch launch;

  @override
  State<_PondyPropertyGuest> createState() => _PondyPropertyGuestState();
}

class _PondyPropertyGuestState extends State<_PondyPropertyGuest> {
  final SessionProvider _session = SessionProvider();
  late final AssistantController _assistant = AssistantController(
    client: AssistantClient(),
    phoneProvider: () => _session.phoneNumber ?? '',
    loginFirstMessage: AssistantT.en.loginFirst,
  );
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    _boot();
  }

  Future<void> _boot() async {
    await initializeDateFormatting('en_IN');
    await _session.bootstrap();
    // Open on the city the person was looking at in the other app.
    final base = widget.launch.base;
    if (base == 'PY' || base == 'CH') {
      await CityBase.setActive(base!);
      await _session.switchCity(base);
    }
    // The app around this one is logged out: no login here either (OTP).
    await HubLogin.guardGuest(_session);
    // Pondy Pass: logged in to the app around this one? Log in here with the
    // same number (hub_login.dart) before the splash decides login or home.
    await HubLogin.attach(_session).timeout(
      const Duration(seconds: 12),
      onTimeout: () {},
    );
    if (mounted) setState(() => _ready = true);
  }

  @override
  Widget build(BuildContext context) {
    if (!_ready) {
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: buildAppTheme(),
        home: const Scaffold(
          backgroundColor: AppColors.teal,
          body: Center(child: CircularProgressIndicator(color: Colors.white)),
        ),
      );
    }
    return MultiProvider(
      providers: [
        ChangeNotifierProvider<SessionProvider>.value(value: _session),
        ChangeNotifierProvider<AssistantController>.value(value: _assistant),
      ],
      child: MaterialApp(
        title: 'Pondy Property',
        debugShowCheckedModeBanner: false,
        theme: buildAppTheme(),
        navigatorKey: AssistantNav.navigatorKey,
        initialRoute: AppRoutes.splash,
        onGenerateRoute: AppRoutes.onGenerateRoute,
        builder: (context, child) => PhoneFrame(
          child: Stack(
            textDirection: TextDirection.ltr,
            children: [
              child ?? const SizedBox.shrink(),
              const Positioned.fill(child: AssistantWidget()),
            ],
          ),
        ),
      ),
    );
  }
}
