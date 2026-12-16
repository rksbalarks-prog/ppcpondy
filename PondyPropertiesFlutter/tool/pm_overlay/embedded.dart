// Pondicherry Matrimony as a guest app INSIDE Rent Pondy / Pondy Property /
// Pondy Job (lib/hub/). It is the matrimony app's main.dart without the parts
// that belong to the installed app only: no push, no ads, no update pop-up, no
// Clarity. Same server and database as the matrimony app.
//
// First screen (PmHubGate): the person's Home when their number has a profile,
// the register page when it has none. Without a good Pondy Pass the number is
// proved once with an OTP first (PmConfirmCard), then the same two pages.
// The register page opens with the "Profiles waiting for you" pop-up over it
// (pm_hub_teaser.dart, owner 16 Dec 2026), which closes by itself.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:pmpondy/AppTheme.dart';
import 'package:pmpondy/Common.dart';
import 'package:pmpondy/LoginHomeWidget.dart';
import 'package:pmpondy/OtpWidget.dart';
import 'package:pmpondy/ads/popup_ads.dart';
import 'package:pmpondy/api_http.dart' show appNavigatorKey;
import 'package:pmpondy/design/app_design.dart';
import 'package:pmpondy/design/app_font_scale.dart';
import 'package:pmpondy/l10n/app_lang.dart';
import 'package:pmpondy/pm_hub_login.dart';
import 'package:pmpondy/pm_hub_teaser.dart';
import 'package:pmpondy/views/DashboardWidget.dart';
import 'package:pmpondy/views/register/full_register_page.dart';
import 'package:pondy_host/hub/pondy_hub.dart';
import 'package:pondy_host/hub/pondy_otp.dart';

class PondyMatrimonyEmbedded {
  PondyMatrimonyEmbedded._();

  static PondyEmbedded create(PondyLaunch launch) => PondyEmbedded(
    navigator: appNavigatorKey,
    app: const PmGuest(),
  );
}

class PmGuest extends StatefulWidget {
  const PmGuest({super.key});

  @override
  State<PmGuest> createState() => _PmGuestState();
}

class _PmGuestState extends State<PmGuest> {
  final PaymentReturnWatcher _payments = PaymentReturnWatcher();
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    // the matrimony office's pop-up ads stay in the matrimony app
    PopupAds.fetch = (_) async => const [];
    WidgetsBinding.instance.addObserver(_payments);
    Future.wait([AppDesign.load(), AppLang.load()]).whenComplete(() {
      if (mounted) setState(() => _ready = true);
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(_payments);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_ready) return const ColoredBox(color: Colors.white);
    return ValueListenableBuilder<bool>(
      valueListenable: AppDesign.isNew,
      builder: (context, isNew, _) => MaterialApp(
        navigatorKey: appNavigatorKey,
        color: Colors.white,
        title: 'Pondicherry Matrimony',
        debugShowCheckedModeBanner: false,
        theme: isNew ? AppTheme.buildNew(context) : AppTheme.build(context),
        builder: (context, child) => AppFontScale(child: child!),
        navigatorObservers: [PopupAds.routeObserver],
        initialRoute: '/',
        routes: {
          '/': (context) => const PmHubGate(),
          '/otp': (context) => OtpWidget.withOTP(''),
        },
      ),
    );
  }
}

/// '/' of the app inside (main.dart's RootWidget).
class PmHubGate extends StatefulWidget {
  const PmHubGate({super.key});

  /// Tests swap the screens it opens.
  static Widget Function() home = () => DashboardWidget();
  static Widget Function() login = () => LoginHomeWidget();
  static Widget Function(String phone) register = (phone) =>
      FullRegisterPage(mobile: phone, countryCode: '+91');

  /// The profiles pop-up over the register page. Tests swap it out.
  static Future<void> Function(BuildContext context, bool Function() wanted)
      teaser = PmHubTeaser.show;

  @override
  State<PmHubGate> createState() => _PmHubGateState();
}

class _PmHubGateState extends State<PmHubGate> {
  PmHubState? _state;
  Widget? _page;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      // The app's Logout puts '/' on top of the signed-in pages: drop them, so
      // Back cannot show them again.
      final nav = Navigator.of(context);
      if (nav.canPop()) {
        nav.pushNamedAndRemoveUntil('/', (_) => false);
        return;
      }
      _start();
    });
  }

  Future<void> _start() async {
    if (_state != null) {
      setState(() {
        _state = null;
        _page = null;
      });
    }
    final s = await PmHubLogin.decide();
    if (!mounted) return;
    setState(() {
      _state = s;
      _page = switch (s.step) {
        PmHubStep.home => PmHubGate.home(),
        PmHubStep.login => PmHubGate.login(),
        _ => null,
      };
    });
    if (s.step == PmHubStep.register) {
      PmHubTeaser.load(); // the cards load while the page slides in
      _register(s.phone, teaser: true);
    }
  }

  void _register(String phone, {bool teaser = false}) {
    final nav = Navigator.of(context);
    final page = MaterialPageRoute<void>(
      builder: (_) => PmHubGate.register(phone),
    );
    nav.push(page);
    if (!teaser) return;
    // over the register page once it is in place, and only while it is the
    // page in front (the navigator's context: on top of it, not this gate)
    final navContext = nav.context;
    bool wanted() => mounted && navContext.mounted && page.isCurrent;
    Future<void>.delayed(const Duration(milliseconds: 450), () {
      if (wanted() && navContext.mounted) {
        PmHubGate.teaser(navContext, wanted);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = _state;
    final page = _page;
    if (s != null && page != null) {
      // as RootWidget: the page in the safe area, a tap puts the keyboard away
      return Scaffold(
        backgroundColor: page is LoginHomeWidget && AppDesign.isNew.value
            ? Colors.white
            : AppDesign.brand,
        body: SafeArea(
          child: GestureDetector(
            onTap: () => FocusManager.instance.primaryFocus?.unfocus(),
            child: page,
          ),
        ),
      );
    }
    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Align(
          // clear of the floating "back to ..." button
          alignment: Alignment(0, s?.step == PmHubStep.confirm ? -0.75 : 0),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(28),
            child: s == null
                ? _waiting()
                : s.step == PmHubStep.confirm
                    ? PmConfirmCard(phone: s.phone, onDone: _start)
                    : _card(s),
          ),
        ),
      ),
    );
  }

  Widget _logo() => ClipRRect(
    borderRadius: BorderRadius.circular(18),
    child: Image.asset(PondyApp.matrimony.logo, width: 84, height: 84),
  );

  Widget _waiting() => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      _logo(),
      const SizedBox(height: 18),
      const Text(
        'Pondicherry Matrimony',
        style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
      ),
      const SizedBox(height: 18),
      CircularProgressIndicator(color: PondyApp.matrimony.color),
    ],
  );

  Widget _card(PmHubState s) {
    final (title, text) = switch (s.step) {
      PmHubStep.register => (
        'No profile with ${s.phone} yet',
        'Create your matrimony profile to see matches. It is free.',
      ),
      PmHubStep.closed => (
        'This profile cannot be opened',
        s.message.isEmpty ? 'Please contact our office.' : s.message,
      ),
      _ => (
        'Could not connect',
        'Please check your internet connection and try again.',
      ),
    };
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _logo(),
        const SizedBox(height: 18),
        Text(
          title,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        Text(
          text,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 15, color: Colors.black87),
        ),
        const SizedBox(height: 22),
        if (s.step == PmHubStep.register)
          _button('Create my profile', () => _register(s.phone))
        else
          _button('Try again', _start),
        const SizedBox(height: 10),
        TextButton(
          onPressed: PondyHub.backToHost,
          child: Text('Back to ${PondyHub.host.title}'),
        ),
      ],
    );
  }

  Widget _button(String label, VoidCallback onTap) => SizedBox(
    width: double.infinity,
    child: FilledButton(
      onPressed: onTap,
      style: FilledButton.styleFrom(
        backgroundColor: PondyApp.matrimony.color,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(48),
      ),
      child: Text(label),
    ),
  );
}

/// Proves the number once, with the installed app's own OTP. The number is
/// already filled in when that app knows it.
class PmConfirmCard extends StatefulWidget {
  const PmConfirmCard({super.key, required this.phone, required this.onDone});

  final String phone;
  final VoidCallback onDone;

  @override
  State<PmConfirmCard> createState() => _PmConfirmCardState();
}

class _PmConfirmCardState extends State<PmConfirmCard> {
  late final _phone = TextEditingController(text: widget.phone);
  final _otp = TextEditingController();
  bool _sent = false;
  bool _busy = false;
  String _error = '';
  int _wait = 0;
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    _phone.dispose();
    _otp.dispose();
    super.dispose();
  }

  /// The servers' own words when there are some.
  String _say(Object e, String other) {
    final t = '$e';
    return t.length > 120 || t.contains('Exception') || t.contains('Error')
        ? other
        : t;
  }

  Future<void> _run(Future<void> Function() job, String other) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      await job();
    } catch (e) {
      if (mounted) setState(() => _error = _say(e, other));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() async {
    if (!RegExp(r'^[6-9][0-9]{9}$').hasMatch(_phone.text)) {
      setState(() => _error = 'Enter your 10-digit mobile number.');
      return;
    }
    await _run(() async {
      await PondyOtp.send!(_phone.text);
      if (!mounted) return;
      _timer?.cancel();
      setState(() {
        _sent = true;
        _otp.clear();
        _wait = 30;
      });
      _timer = Timer.periodic(const Duration(seconds: 1), (t) {
        if (!mounted) return t.cancel();
        setState(() => _wait--);
        if (_wait <= 0) t.cancel();
      });
    }, 'Could not send the OTP. Please try again.');
  }

  Future<void> _verify() async {
    if (_otp.text.length != 6) {
      setState(() => _error = 'Enter the 6-digit OTP.');
      return;
    }
    await _run(() async {
      FocusManager.instance.primaryFocus?.unfocus();
      await PmHubLogin.confirm(_phone.text, _otp.text);
      if (mounted) widget.onDone();
    }, 'Could not check the OTP. Please try again.');
  }

  InputDecoration _box(String label, IconData icon) => InputDecoration(
    labelText: label,
    prefixIcon: Icon(icon),
    counterText: '',
    border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
  );

  @override
  Widget build(BuildContext context) {
    final green = PondyApp.matrimony.color;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(18),
          child: Image.asset(PondyApp.matrimony.logo, width: 76, height: 76),
        ),
        const SizedBox(height: 14),
        const Text(
          'Pondicherry Matrimony',
          style: TextStyle(fontSize: 19, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        Text(
          _sent
              ? 'Enter the OTP sent to ${_phone.text}.'
              : 'Confirm your mobile number. You only do this once.',
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 15, color: Colors.black87),
        ),
        const SizedBox(height: 18),
        if (!_sent)
          TextField(
            key: const ValueKey('pm-confirm-phone'),
            controller: _phone,
            enabled: !_busy,
            keyboardType: TextInputType.phone,
            maxLength: 10,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            decoration: _box('Mobile number', Icons.phone_android),
            onSubmitted: (_) => _send(),
          )
        else
          TextField(
            key: const ValueKey('pm-confirm-otp'),
            controller: _otp,
            enabled: !_busy,
            autofocus: true,
            keyboardType: TextInputType.number,
            autofillHints: const [AutofillHints.oneTimeCode],
            maxLength: 6,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            decoration: _box('6-digit OTP', Icons.lock_outline),
            onChanged: (v) {
              if (v.length == 6) _verify();
            },
          ),
        if (_error.isNotEmpty) ...[
          const SizedBox(height: 10),
          Text(
            _error,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 14, color: Color(0xFFB3261E)),
          ),
        ],
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            onPressed: _busy ? null : (_sent ? _verify : _send),
            style: FilledButton.styleFrom(
              backgroundColor: green,
              foregroundColor: Colors.white,
              minimumSize: const Size.fromHeight(48),
            ),
            child: _busy
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5),
                  )
                : Text(_sent ? 'Continue' : 'Send OTP'),
          ),
        ),
        if (_sent)
          Wrap(
            alignment: WrapAlignment.center,
            children: [
              TextButton(
                onPressed: _busy || _wait > 0 ? null : _send,
                child: Text(_wait > 0 ? 'Resend in $_wait s' : 'Resend OTP'),
              ),
              TextButton(
                onPressed: _busy
                    ? null
                    : () => setState(() {
                        _sent = false;
                        _error = '';
                      }),
                child: const Text('Change number'),
              ),
            ],
          ),
      ],
    );
  }
}
