// The ONE login page of the Pondy apps (owner, 11 Dec 2026: "make the same
// design as Rent Pondy ... just the phone number card changes with logo and
// theme, with some animation").
//
// Every app (Rent Pondy, Pondy Property, Pondy Job) draws its login with
// [PondyLoginView]: the promenade photo, "Welcome Back", the app grid and a
// white card. Only the card's logo, name and colours change per app
// ([PondyLoginBrand.of]). The card flies in, its logo flips and a light sweeps
// across it every time that app comes to the front, so switching apps on the
// login page looks like the card changing.
//
// The view only draws. Each app keeps its own login logic (its OTP server,
// Firebase for other countries, Pondy Pass ...) and passes the state in.
//
// Identical in every app's lib/hub/ (like the rest of the hub).

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';

import 'pondy_apps_tour.dart';
import 'pondy_hub.dart';

// ---------------------------------------------------------------------------
//  Countries (India first; any other country logs in with a Firebase SMS code)
// ---------------------------------------------------------------------------

class PondyCountry {
  const PondyCountry(this.name, this.iso, this.dial, this.min, this.max);

  final String name;

  /// ISO 3166 code, for the flag.
  final String iso;

  /// "+971"
  final String dial;

  /// Mobile number digits without the country code (no leading 0).
  final int min;
  final int max;

  bool get isIndia => dial == '+91';

  /// The flag emoji from the ISO code (regional indicator letters).
  String get flag => String.fromCharCodes(
      iso.toUpperCase().codeUnits.map((c) => 0x1F1E6 + c - 65));

  /// "the 9-digit" / "8-10"
  String get digits => min == max ? '$min' : '$min-$max';
}

const PondyCountry kPondyIndia = PondyCountry('India', 'IN', '+91', 10, 10);

/// India first, then where Pondicherry people most often live or work, then
/// the rest alphabetically.
const List<PondyCountry> kPondyCountries = [
  kPondyIndia,
  PondyCountry('United Arab Emirates', 'AE', '+971', 9, 9),
  PondyCountry('Saudi Arabia', 'SA', '+966', 9, 9),
  PondyCountry('Qatar', 'QA', '+974', 8, 8),
  PondyCountry('Kuwait', 'KW', '+965', 8, 8),
  PondyCountry('Oman', 'OM', '+968', 8, 8),
  PondyCountry('Bahrain', 'BH', '+973', 8, 8),
  PondyCountry('Singapore', 'SG', '+65', 8, 8),
  PondyCountry('Malaysia', 'MY', '+60', 9, 10),
  PondyCountry('France', 'FR', '+33', 9, 9),
  PondyCountry('United States', 'US', '+1', 10, 10),
  PondyCountry('Canada', 'CA', '+1', 10, 10),
  PondyCountry('United Kingdom', 'GB', '+44', 10, 10),
  PondyCountry('Australia', 'AU', '+61', 9, 9),
  PondyCountry('Sri Lanka', 'LK', '+94', 9, 9),
  PondyCountry('Austria', 'AT', '+43', 10, 13),
  PondyCountry('Bangladesh', 'BD', '+880', 10, 10),
  PondyCountry('Belgium', 'BE', '+32', 9, 9),
  PondyCountry('Brazil', 'BR', '+55', 10, 11),
  PondyCountry('China', 'CN', '+86', 11, 11),
  PondyCountry('Denmark', 'DK', '+45', 8, 8),
  PondyCountry('Germany', 'DE', '+49', 10, 11),
  PondyCountry('Hong Kong', 'HK', '+852', 8, 8),
  PondyCountry('Indonesia', 'ID', '+62', 9, 12),
  PondyCountry('Ireland', 'IE', '+353', 9, 9),
  PondyCountry('Italy', 'IT', '+39', 9, 10),
  PondyCountry('Japan', 'JP', '+81', 10, 10),
  PondyCountry('Maldives', 'MV', '+960', 7, 7),
  PondyCountry('Mauritius', 'MU', '+230', 8, 8),
  PondyCountry('Nepal', 'NP', '+977', 10, 10),
  PondyCountry('Netherlands', 'NL', '+31', 9, 9),
  PondyCountry('New Zealand', 'NZ', '+64', 8, 10),
  PondyCountry('Norway', 'NO', '+47', 8, 8),
  PondyCountry('Philippines', 'PH', '+63', 10, 10),
  PondyCountry('Reunion (France)', 'RE', '+262', 9, 9),
  PondyCountry('Russia', 'RU', '+7', 10, 10),
  PondyCountry('South Africa', 'ZA', '+27', 9, 9),
  PondyCountry('South Korea', 'KR', '+82', 9, 10),
  PondyCountry('Spain', 'ES', '+34', 9, 9),
  PondyCountry('Sweden', 'SE', '+46', 7, 9),
  PondyCountry('Switzerland', 'CH', '+41', 9, 9),
  PondyCountry('Thailand', 'TH', '+66', 9, 9),
  PondyCountry('Vietnam', 'VN', '+84', 9, 10),
];

/// The country for a dial code, India when unknown.
PondyCountry pondyCountryOf(String? dial) => kPondyCountries
    .firstWhere((c) => c.dial == dial, orElse: () => kPondyIndia);

// ---------------------------------------------------------------------------
//  Each app's card: logo, name and colours
// ---------------------------------------------------------------------------

class PondyLoginBrand {
  const PondyLoginBrand({
    required this.app,
    required this.first,
    required this.second,
    required this.tagline,
    required this.footerLead,
    required this.accent,
    required this.dark,
    required this.soft,
    required this.ink,
    required this.bright,
    required this.prefixBg,
    required this.fieldBg,
  });

  final PondyApp app;

  /// The name in two parts, the second in the app colour: "Rent " + "Pondy".
  final String first;
  final String second;
  final String tagline;

  /// The white pill at the bottom: footer words, then the app name.
  final String footerLead;

  /// Field ring, OTP box ring, the app tile's border.
  final Color accent;

  /// Buttons, the safe icon, the footer name.
  final Color dark;

  /// The card's brand band.
  final Color soft;

  /// Text on the brand band.
  final Color ink;

  /// Light accent on the dark photo (the Edit chip).
  final Color bright;
  final Color prefixBg;
  final Color fieldBg;

  String get name => '$first$second';

  static PondyLoginBrand of(PondyApp app) => switch (app) {
        PondyApp.rent => rent,
        PondyApp.property => property,
        PondyApp.job => job,
        PondyApp.matrimony => rent, // PM shows its own login page
      };

  static const rent = PondyLoginBrand(
    app: PondyApp.rent,
    first: 'Rent ',
    second: 'Pondy',
    tagline: 'Connecting Tenants and Owners Seamlessly',
    footerLead: 'Edit or Add Your Property',
    accent: Color(0xFF00A651),
    dark: Color(0xFF008443),
    soft: Color(0xFFE6F5EC),
    ink: Color(0xFF003917),
    bright: Color(0xFF5ADF82),
    prefixBg: Color(0xFFEFF3F0),
    fieldBg: Color(0xFFF7F9F8),
  );

  static const property = PondyLoginBrand(
    app: PondyApp.property,
    first: 'Pondy ',
    second: 'Property',
    tagline: 'Buy, Sell & Rent Property in Pondicherry',
    footerLead: 'Buy, Sell & Rent with',
    accent: Color(0xFF30747F),
    dark: Color(0xFF24606A),
    soft: Color(0xFFE4F1F2),
    ink: Color(0xFF0F3A41),
    bright: Color(0xFF8FDCD6),
    prefixBg: Color(0xFFEDF3F4),
    fieldBg: Color(0xFFF6F9F9),
  );

  static const job = PondyLoginBrand(
    app: PondyApp.job,
    first: 'Pondy ',
    second: 'Job',
    tagline: "Pondicherry's #1 Job Platform",
    footerLead: 'Find a Job or Hire Staff on',
    accent: Color(0xFFE91E63),
    dark: Color(0xFFC2185B),
    soft: Color(0xFFFCE7EF),
    ink: Color(0xFF5A0B2C),
    bright: Color(0xFFFF8AB4),
    prefixBg: Color(0xFFF8EEF2),
    fieldBg: Color(0xFFFBF7F9),
  );
}

/// Same for every app.
class _Look {
  static const scrim = Color(0xFF0B1117);
  static const error = Color(0xFFBA1A1A);
  static const ink = Color(0xFF171923);
  static const inkSoft = Color(0xFF727684);
  static const outline = Color(0xFFD5DCE0);
  static const photo = 'assets/hub/login_promenade.jpg';
}

/// English words of the page. An app with its own languages passes [PondyLoginView.tr].
const Map<String, String> _en = {
  'login.welcomeBack': 'Welcome Back',
  'login.loginToContinue': 'Login to continue',
  'login.cardTitle': 'Login to Your Account',
  'login.cardSub': 'Enter your mobile number to get started.',
  'login.mobileLabel': 'Mobile Number',
  'login.mobileHint': 'Enter 10-digit number',
  'login.mobileHintIntl': 'Enter mobile number',
  'login.loginBtn': 'LOGIN',
  'login.loggingIn': 'LOGGING IN...',
  'login.safe': 'Safe • Secure • Fast',
  'login.backToLogin': 'Back to login',
  'login.verifyTitle': 'Verify Your Number',
  'login.codeSentTo': '6-digit code sent to',
  'login.edit': 'Edit',
  'login.otpCardTitle': 'Enter Verification Code',
  'login.otpCardSub': 'Enter the 6-digit OTP sent via SMS to continue.',
  'login.noCode': "Didn't receive the code?",
  'login.resendInShort': 'Resend in {t}',
  'login.resendShort': 'Resend OTP',
  'login.verifyContinue': 'VERIFY & CONTINUE',
  'login.verifying': 'VERIFYING...',
  'login.searchCountry': 'Search country or code',
};

// ---------------------------------------------------------------------------
//  The page
// ---------------------------------------------------------------------------

class PondyLoginView extends StatefulWidget {
  const PondyLoginView({
    super.key,
    required this.app,
    this.base,
    this.tr,
    this.headerTrailing,
    this.tagline,
    this.footerLead,
    required this.phoneCtrl,
    required this.otpCtrl,
    this.country = kPondyIndia,
    this.onCountry,
    required this.otpSent,
    required this.loading,
    this.otpError,
    this.resendIn = 0,
    this.otpLength = 6,
    required this.onSend,
    required this.onVerify,
    required this.onResend,
    required this.onBack,
    this.onOtpChanged,
    this.legal,
  });

  /// Whose card this is.
  final PondyApp app;

  /// City for the app grid ('PY' / 'CH').
  final String? base;

  /// The app's own words for a key (null / the key itself = English).
  final String Function(String key)? tr;

  /// Top right of the page (Rent Pondy's EN | த switch).
  final Widget? headerTrailing;

  /// Overrides the brand's tagline / footer words (translated ones).
  final String? tagline;
  final String? footerLead;

  final TextEditingController phoneCtrl;
  final TextEditingController otpCtrl;

  final PondyCountry country;

  /// Null = India only (the +91 box cannot be tapped).
  final ValueChanged<PondyCountry>? onCountry;

  /// false = number page, true = code page.
  final bool otpSent;
  final bool loading;

  /// Shown under the code boxes.
  final String? otpError;

  /// Seconds until Resend works (0 = now).
  final int resendIn;
  final int otpLength;

  final VoidCallback onSend;
  final VoidCallback onVerify;
  final VoidCallback onResend;

  /// Back to the number page (back arrow, Edit chip, the phone's Back).
  final VoidCallback onBack;
  final ValueChanged<String>? onOtpChanged;

  /// Small print under the card's button (terms).
  final Widget? legal;

  @override
  State<PondyLoginView> createState() => _PondyLoginViewState();
}

class _PondyLoginViewState extends State<PondyLoginView>
    with SingleTickerProviderStateMixin {
  final _phoneFocus = FocusNode();
  final _otpFocus = FocusNode();

  // The card's entrance: fly in, logo flip, light sweep, fields one by one.
  late final AnimationController _in = AnimationController(
      vsync: this, duration: const Duration(milliseconds: 1100));

  PondyLoginBrand get b => PondyLoginBrand.of(widget.app);

  String t(String key) {
    final v = widget.tr?.call(key);
    if (v == null || v == key) return _en[key] ?? key;
    return v;
  }

  void _repaint() {
    if (mounted) setState(() {});
  }

  @override
  void initState() {
    super.initState();
    _phoneFocus.addListener(_repaint);
    _otpFocus.addListener(_repaint);
    widget.otpCtrl.addListener(_repaint);
    PondyHub.showing.addListener(_onShowing);
    _in.forward();
  }

  @override
  void didUpdateWidget(PondyLoginView old) {
    super.didUpdateWidget(old);
    if (old.otpCtrl != widget.otpCtrl) {
      old.otpCtrl.removeListener(_repaint);
      widget.otpCtrl.addListener(_repaint);
    }
    // A wrong code: back into the boxes.
    if (widget.otpError != null && old.otpError == null && widget.otpSent) {
      _otpFocus.requestFocus();
    }
    // Number page <-> code page: the card comes in again.
    if (old.otpSent != widget.otpSent) _replay();
  }

  /// This app came to the front (switched to from another Pondy app).
  void _onShowing() {
    if (PondyHub.showing.value == widget.app) _replay();
  }

  void _replay() {
    if (!mounted) return;
    if (MediaQuery.maybeOf(context)?.disableAnimations ?? false) {
      _in.value = 1;
      return;
    }
    _in.forward(from: 0);
  }

  @override
  void dispose() {
    PondyHub.showing.removeListener(_onShowing);
    widget.otpCtrl.removeListener(_repaint);
    _in.dispose();
    _phoneFocus.dispose();
    _otpFocus.dispose();
    super.dispose();
  }

  Animation<double> _iv(double a, double z, [Curve c = Curves.easeOutCubic]) =>
      CurvedAnimation(parent: _in, curve: Interval(a, z, curve: c));

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !widget.otpSent,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && widget.otpSent) _back();
      },
      child: Scaffold(
        backgroundColor: _Look.scrim,
        body: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 470),
            child: widget.otpSent ? _otpView() : _phoneView(),
          ),
        ),
      ),
    );
  }

  void _back() {
    _otpFocus.unfocus();
    widget.onBack();
  }

  // ---- layout ----

  /// The photo + readability scrim (dark top and bottom, lighter middle).
  Widget _onPhoto(List<double> scrim, List<Widget> children) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Image.asset(_Look.photo,
              fit: BoxFit.cover,
              alignment: Alignment.center,
              errorBuilder: (context, error, stack) =>
                  const ColoredBox(color: Color(0xFF26414A))),
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  for (final a in scrim) _Look.scrim.withValues(alpha: a),
                ],
              ),
            ),
          ),
          SafeArea(
            child: LayoutBuilder(
              builder: (context, box) => SingleChildScrollView(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: box.maxHeight),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: children,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// The card flies up, fades in and settles.
  Widget _flyIn(Widget child) {
    final a = _iv(0, 0.55);
    return AnimatedBuilder(
      animation: a,
      builder: (context, c) => Opacity(
        opacity: a.value,
        child: Transform.translate(
          offset: Offset(0, 48 * (1 - a.value)),
          child: Transform.scale(scale: 0.94 + 0.06 * a.value, child: c),
        ),
      ),
      child: child,
    );
  }

  /// One line of the card coming in after the one before.
  Widget _stagger(int i, Widget child) {
    final a = _iv((0.30 + i * 0.07).clamp(0, 0.8), (0.62 + i * 0.07).clamp(0.3, 1));
    return AnimatedBuilder(
      animation: a,
      builder: (context, c) => Opacity(
        opacity: a.value,
        child: Transform.translate(offset: Offset(0, 14 * (1 - a.value)), child: c),
      ),
      child: child,
    );
  }

  /// The logo turns round to face you.
  Widget _flipLogo(Widget child) {
    final a = _iv(0.18, 0.75, Curves.easeOutBack);
    return AnimatedBuilder(
      animation: a,
      builder: (context, c) => Transform(
        alignment: Alignment.center,
        transform: Matrix4.identity()
          ..setEntry(3, 2, 0.0015)
          ..rotateY((1 - a.value.clamp(0.0, 1.2)) * math.pi / 2),
        child: c,
      ),
      child: child,
    );
  }

  /// A light sweeping once across the brand band.
  Widget _sweep() {
    final a = _iv(0.45, 1, Curves.easeInOut);
    return IgnorePointer(
      child: AnimatedBuilder(
        animation: a,
        builder: (context, _) {
          if (a.value <= 0 || a.value >= 1) return const SizedBox.shrink();
          return FractionalTranslation(
            translation: Offset(-1.2 + 2.4 * a.value, 0),
            child: Transform(
              transform: Matrix4.skewX(-0.35),
              child: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(colors: [
                    Colors.white.withValues(alpha: 0),
                    Colors.white.withValues(alpha: 0.55),
                    Colors.white.withValues(alpha: 0),
                  ]),
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  // ---- number page ----

  Widget _phoneView() {
    return _onPhoto(const [0.75, 0.30, 0.80], [
      _header(),
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: _flyIn(_loginCard()),
      ),
      _footer(),
    ]);
  }

  Widget _header() {
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(t('login.welcomeBack'),
                        style: GoogleFonts.instrumentSans(
                            color: Colors.white,
                            fontSize: 28,
                            height: 34 / 28,
                            letterSpacing: -0.4,
                            fontWeight: FontWeight.w700)),
                    const SizedBox(height: 2),
                    Text(t('login.loginToContinue'),
                        style: GoogleFonts.alata(
                            color: Colors.white.withValues(alpha: 0.95),
                            fontSize: 14,
                            height: 20 / 14)),
                  ],
                ),
              ),
              if (widget.headerTrailing != null) ...[
                const SizedBox(width: 16),
                _frosted(widget.headerTrailing!),
              ],
            ],
          ),
          const SizedBox(height: 16),
          // Rent | Property | Jobs | Matrimony - they open inside this app
          PondyLoginAppGrid(current: widget.app, base: widget.base),
        ],
      ),
    );
  }

  Widget _frosted(Widget child) => Container(
        padding: const EdgeInsets.all(3),
        decoration: BoxDecoration(
          color: _Look.scrim.withValues(alpha: 0.6),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: Colors.white.withValues(alpha: 0.25)),
        ),
        child: child,
      );

  Widget _logoBox(double size, double pad, double radius) => Container(
        width: size,
        height: size,
        padding: EdgeInsets.all(pad),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(radius + pad),
          boxShadow: const [
            BoxShadow(color: Color(0x14000000), blurRadius: 2, offset: Offset(0, 1)),
          ],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(radius),
          child: Image.asset(widget.app.logo, fit: BoxFit.contain),
        ),
      );

  Widget _loginCard() {
    final label = GoogleFonts.instrumentSans(
        color: _Look.ink,
        fontSize: 12,
        height: 16 / 12,
        letterSpacing: 0.1,
        fontWeight: FontWeight.w600);
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: Colors.white.withValues(alpha: 0.8)),
        boxShadow: const [
          BoxShadow(color: Color(0x59000000), blurRadius: 50, offset: Offset(0, 25)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Brand band: this app's logo, name and colour
          Stack(
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 350),
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
                decoration: BoxDecoration(
                  color: b.soft,
                  border: Border(
                      bottom: BorderSide(color: b.accent.withValues(alpha: 0.2))),
                ),
                child: Row(
                  children: [
                    _flipLogo(_logoBox(48, 4, 10)),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _stagger(
                        0,
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(b.name,
                                style: GoogleFonts.instrumentSans(
                                    color: b.ink,
                                    fontSize: 20,
                                    height: 26 / 20,
                                    letterSpacing: -0.2,
                                    fontWeight: FontWeight.w700)),
                            Text(widget.tagline ?? b.tagline,
                                style: GoogleFonts.alata(
                                    color: b.ink.withValues(alpha: 0.9),
                                    fontSize: 14,
                                    height: 20 / 14)),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              Positioned.fill(child: ClipRect(child: _sweep())),
            ],
          ),
          // Form
          Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _stagger(
                  1,
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(t('login.cardTitle'),
                          style: GoogleFonts.instrumentSans(
                              color: _Look.ink,
                              fontSize: 20,
                              height: 26 / 20,
                              letterSpacing: -0.2,
                              fontWeight: FontWeight.w700)),
                      const SizedBox(height: 4),
                      Text(t('login.cardSub'),
                          style: GoogleFonts.alata(
                              color: _Look.inkSoft, fontSize: 14, height: 20 / 14)),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                _stagger(
                  2,
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(t('login.mobileLabel'), style: label),
                      const SizedBox(height: 6),
                      _phoneField(),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                _stagger(3, _button(
                  text: widget.loading ? t('login.loggingIn') : t('login.loginBtn'),
                  icon: widget.loading ? null : Icons.arrow_forward,
                  onTap: widget.loading ? null : widget.onSend,
                )),
                const SizedBox(height: 16),
                _stagger(4, _safe(label)),
                if (widget.legal != null) ...[
                  const SizedBox(height: 10),
                  _stagger(4, widget.legal!),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _safe(TextStyle label) => Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.verified_user, size: 16, color: b.dark),
          const SizedBox(width: 6),
          Flexible(
            child: Text(t('login.safe'), style: label.copyWith(color: _Look.inkSoft)),
          ),
        ],
      );

  Future<void> _pickCountry() async {
    final onCountry = widget.onCountry;
    if (onCountry == null) return;
    FocusScope.of(context).unfocus();
    final picked = await showModalBottomSheet<PondyCountry>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => _CountrySheet(
          current: widget.country, brand: b, hint: t('login.searchCountry')),
    );
    if (picked == null || !mounted || picked.dial == widget.country.dial) return;
    if (widget.phoneCtrl.text.length > picked.max) widget.phoneCtrl.clear();
    onCountry(picked);
    _phoneFocus.requestFocus();
  }

  Widget _phoneField() {
    final focused = _phoneFocus.hasFocus;
    final c = widget.country;
    final canPick = widget.onCountry != null;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 120),
      curve: Curves.easeOut,
      constraints: const BoxConstraints(minHeight: 56),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: focused ? Colors.white : b.fieldBg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: focused ? b.accent : _Look.outline),
        boxShadow: focused
            ? [BoxShadow(color: b.accent.withValues(alpha: 0.2), spreadRadius: 2)]
            : const [],
      ),
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Material(
              color: b.prefixBg,
              child: InkWell(
                onTap: widget.loading || !canPick ? null : _pickCountry,
                child: Container(
                  padding: EdgeInsets.only(left: 12, right: canPick ? 6 : 14),
                  decoration: const BoxDecoration(
                    border: Border(right: BorderSide(color: _Look.outline)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (c.isIndia)
                        const PondyIndiaFlag()
                      else
                        Text(c.flag, style: const TextStyle(fontSize: 18)),
                      const SizedBox(width: 8),
                      Text(c.dial,
                          style: GoogleFonts.splineSansMono(
                              color: _Look.ink,
                              fontSize: 16,
                              letterSpacing: 0.5,
                              fontWeight: FontWeight.w500)),
                      if (canPick)
                        const Icon(Icons.arrow_drop_down,
                            color: _Look.inkSoft, size: 20),
                    ],
                  ),
                ),
              ),
            ),
            Expanded(
              child: Center(
                child: TextField(
                  controller: widget.phoneCtrl,
                  focusNode: _phoneFocus,
                  keyboardType: TextInputType.phone,
                  textInputAction: TextInputAction.done,
                  onSubmitted: (_) {
                    if (!widget.loading) widget.onSend();
                  },
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(c.max),
                  ],
                  style: GoogleFonts.splineSansMono(
                      color: _Look.ink,
                      fontSize: 16,
                      letterSpacing: 0.5,
                      fontWeight: FontWeight.w500),
                  decoration: InputDecoration(
                    isDense: true,
                    filled: false,
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    contentPadding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    hintText: c.isIndia
                        ? t('login.mobileHint')
                        : t('login.mobileHintIntl'),
                    hintStyle: GoogleFonts.alata(color: _Look.inkSoft, fontSize: 14),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _button({required String text, IconData? icon, VoidCallback? onTap, bool spinner = false}) {
    return SizedBox(
      height: 52,
      child: ElevatedButton(
        onPressed: onTap,
        style: ElevatedButton.styleFrom(
          backgroundColor: b.dark,
          foregroundColor: Colors.white,
          disabledBackgroundColor: b.dark.withValues(alpha: 0.6),
          disabledForegroundColor: Colors.white,
          elevation: 6,
          shadowColor: b.dark.withValues(alpha: 0.5),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          padding: const EdgeInsets.symmetric(horizontal: 24),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Flexible(
              child: Text(
                text,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: GoogleFonts.instrumentSans(
                    fontSize: 15, letterSpacing: 1.5, fontWeight: FontWeight.w600),
              ),
            ),
            if (spinner) ...[
              const SizedBox(width: 8),
              const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)),
            ] else if (icon != null) ...[
              const SizedBox(width: 8),
              Icon(icon, size: 20),
            ],
          ],
        ),
      ),
    );
  }

  Widget _footer() {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: _stagger(
        5,
        Container(
          constraints: const BoxConstraints(minHeight: 44),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: Colors.white.withValues(alpha: 0.8)),
            boxShadow: const [
              BoxShadow(color: Color(0x33000000), blurRadius: 15, offset: Offset(0, 8)),
            ],
          ),
          child: Text.rich(
            TextSpan(
              text: '${(widget.footerLead ?? b.footerLead).trim()}  ',
              style: GoogleFonts.alata(
                  color: _Look.inkSoft, fontSize: 14, height: 20 / 14),
              children: [
                TextSpan(
                  text: b.name,
                  style: GoogleFonts.instrumentSans(
                      color: b.dark, fontSize: 16, fontWeight: FontWeight.w600),
                ),
              ],
            ),
            textAlign: TextAlign.center,
          ),
        ),
      ),
    );
  }

  // ---- code page ----

  Widget _otpView() {
    return _onPhoto(const [0.80, 0.45, 0.85], [
      _otpHeader(),
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: _flyIn(_otpCard()),
      ),
      const SizedBox(height: 12),
    ]);
  }

  Widget _otpHeader() {
    final phone = widget.phoneCtrl.text.trim();
    final shown = widget.country.isIndia && phone.length == 10
        ? '${phone.substring(0, 5)} ${phone.substring(5)}'
        : phone;
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Semantics(
                button: true,
                label: t('login.backToLogin'),
                child: Material(
                  color: _Look.scrim.withValues(alpha: 0.6),
                  shape: CircleBorder(
                      side: BorderSide(color: Colors.white.withValues(alpha: 0.25))),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: widget.loading ? null : _back,
                    child: const SizedBox(
                      width: 44,
                      height: 44,
                      child: Icon(Icons.arrow_back, color: Colors.white, size: 20),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              // Compact brand pill
              Expanded(
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.8)),
                      boxShadow: const [
                        BoxShadow(
                            color: Color(0x26000000), blurRadius: 6, offset: Offset(0, 3)),
                      ],
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _flipLogo(ClipRRect(
                          borderRadius: BorderRadius.circular(5),
                          child: Image.asset(widget.app.logo,
                              width: 20, height: 20, fit: BoxFit.contain),
                        )),
                        const SizedBox(width: 8),
                        Text.rich(
                          TextSpan(
                            text: b.first,
                            style: GoogleFonts.instrumentSans(
                                color: _Look.ink,
                                fontSize: 15,
                                height: 20 / 15,
                                letterSpacing: 0.2,
                                fontWeight: FontWeight.w600),
                            children: [
                              TextSpan(text: b.second, style: TextStyle(color: b.dark)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              if (widget.headerTrailing != null) ...[
                const SizedBox(width: 8),
                _frosted(widget.headerTrailing!),
              ] else
                const SizedBox(width: 52),
            ],
          ),
          const SizedBox(height: 24),
          Text(t('login.verifyTitle'),
              style: GoogleFonts.instrumentSans(
                  color: Colors.white,
                  fontSize: 28,
                  height: 34 / 28,
                  letterSpacing: -0.4,
                  fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 6,
            runSpacing: 4,
            children: [
              Text.rich(
                TextSpan(
                  text: '${t('login.codeSentTo')} ',
                  style: GoogleFonts.alata(
                      color: Colors.white.withValues(alpha: 0.95),
                      fontSize: 14,
                      height: 20 / 14),
                  children: [
                    TextSpan(
                      text: '${widget.country.dial} $shown',
                      style: GoogleFonts.splineSansMono(
                          color: Colors.white, fontSize: 14, fontWeight: FontWeight.w500),
                    ),
                  ],
                ),
              ),
              Material(
                color: _Look.scrim.withValues(alpha: 0.65),
                shape: StadiumBorder(
                    side: BorderSide(color: Colors.white.withValues(alpha: 0.25))),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: widget.loading ? null : _back,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                    child: Text(t('login.edit'),
                        style: GoogleFonts.instrumentSans(
                            color: b.bright,
                            fontSize: 12,
                            height: 16 / 12,
                            letterSpacing: 0.2,
                            fontWeight: FontWeight.w600)),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _otpCard() {
    final label = GoogleFonts.instrumentSans(
        fontSize: 12, height: 16 / 12, letterSpacing: 0.1, fontWeight: FontWeight.w600);
    final wait = widget.resendIn;
    final resendLabel = wait > 0
        ? t('login.resendInShort')
            .replaceFirst('{t}', '${wait ~/ 60}:${(wait % 60).toString().padLeft(2, '0')}')
        : t('login.resendShort');
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: Colors.white.withValues(alpha: 0.8)),
        boxShadow: const [
          BoxShadow(color: Color(0x59000000), blurRadius: 50, offset: Offset(0, 25)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _stagger(
            0,
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(t('login.otpCardTitle'),
                    style: GoogleFonts.instrumentSans(
                        color: _Look.ink,
                        fontSize: 20,
                        height: 26 / 20,
                        letterSpacing: -0.2,
                        fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                Text(t('login.otpCardSub'),
                    style: GoogleFonts.alata(
                        color: _Look.inkSoft, fontSize: 14, height: 20 / 14)),
              ],
            ),
          ),
          const SizedBox(height: 24),
          _stagger(1, _otpBoxes()),
          if (widget.otpError != null) ...[
            const SizedBox(height: 8),
            Text(widget.otpError!,
                style: GoogleFonts.alata(color: _Look.error, fontSize: 14, height: 20 / 14)),
          ],
          const SizedBox(height: 8),
          _stagger(
            2,
            Row(
              children: [
                Expanded(
                  child: Text(t('login.noCode'),
                      style: GoogleFonts.alata(
                          color: _Look.inkSoft, fontSize: 14, height: 20 / 14)),
                ),
                TextButton(
                  onPressed: wait > 0 || widget.loading ? null : widget.onResend,
                  style: TextButton.styleFrom(
                    foregroundColor: b.dark,
                    disabledForegroundColor: b.dark,
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                    minimumSize: const Size(0, 36),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  child: Text(resendLabel,
                      style: label.copyWith(
                          fontFeatures: const [FontFeature.tabularFigures()])),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          _stagger(3, _button(
            text: widget.loading ? t('login.verifying') : t('login.verifyContinue'),
            icon: Icons.check_circle,
            spinner: widget.loading,
            onTap: widget.loading ? null : widget.onVerify,
          )),
          const SizedBox(height: 24),
          _stagger(4, _safe(label.copyWith(color: _Look.ink))),
        ],
      ),
    );
  }

  /// The code boxes over one invisible field: typing, paste, Backspace and
  /// the SMS auto read all go through [PondyLoginView.otpCtrl].
  Widget _otpBoxes() {
    final n = widget.otpLength;
    final code = widget.otpCtrl.text;
    final focused = _otpFocus.hasFocus;
    final active = code.length.clamp(0, n - 1);
    return Semantics(
      label: t('login.otpCardTitle'),
      child: SizedBox(
        height: 56,
        child: Stack(
          children: [
            Row(
              children: [
                for (var i = 0; i < n; i++) ...[
                  if (i > 0) const SizedBox(width: 8),
                  Expanded(
                    child: _otpBox(i < code.length ? code[i] : null, focused && i == active),
                  ),
                ],
              ],
            ),
            Positioned.fill(
              child: Opacity(
                opacity: 0,
                child: TextField(
                  controller: widget.otpCtrl,
                  focusNode: _otpFocus,
                  autofocus: true,
                  showCursor: false,
                  keyboardType: TextInputType.number,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(n),
                  ],
                  decoration: const InputDecoration.collapsed(hintText: ''),
                  onChanged: (v) {
                    widget.onOtpChanged?.call(v);
                    // All digits typed: check it straight away.
                    if (v.length == n && !widget.loading) widget.onVerify();
                  },
                  onSubmitted: (_) {
                    if (!widget.loading) widget.onVerify();
                  },
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _otpBox(String? digit, bool active) {
    final err = widget.otpError != null && !active;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 120),
      curve: Curves.easeOut,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: active ? Colors.white : b.fieldBg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
            color: active
                ? b.accent
                : err
                    ? _Look.error.withValues(alpha: 0.5)
                    : _Look.outline),
        boxShadow: active
            ? [BoxShadow(color: b.accent.withValues(alpha: 0.22), spreadRadius: 2)]
            : const [],
      ),
      child: AnimatedSwitcher(
        duration: const Duration(milliseconds: 160),
        transitionBuilder: (c, a) => ScaleTransition(scale: a, child: c),
        child: Text(
          digit ?? '•',
          key: ValueKey(digit),
          style: GoogleFonts.splineSansMono(
              color: digit == null ? _Look.inkSoft : _Look.ink,
              fontSize: 20,
              height: 26 / 20,
              fontWeight: FontWeight.w500),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
//  Rent | Property | Jobs | Matrimony on the login page (2 x 2)
// ---------------------------------------------------------------------------

/// Same behaviour as PondyAppStrip: hidden when the admin's "Show other apps"
/// switch is off; this app's tile is marked and not tappable; a tap on another
/// opens that app INSIDE this one.
class PondyLoginAppGrid extends StatefulWidget {
  const PondyLoginAppGrid({super.key, required this.current, this.base});

  final PondyApp current;
  final String? base;

  @override
  State<PondyLoginAppGrid> createState() => _PondyLoginAppGridState();
}

class _PondyLoginAppGridState extends State<PondyLoginAppGrid> {
  // the "Explore Our Other Products" pop-up (each app launch) points at this
  final _tourKey = GlobalKey();

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<bool>(
      valueListenable: PondyHub.visible,
      builder: (context, on, _) {
        if (!on) return const SizedBox.shrink();
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) PondyAppsTour.maybeShow(context, _tourKey);
        });
        return KeyedSubtree(key: _tourKey, child: _grid(context));
      },
    );
  }

  Widget _grid(BuildContext context) {
    final apps = PondyHub.ordered; // the installed app first
    Widget tile(PondyApp app) => Expanded(
          child: _Tile(
            app: app,
            active: app == widget.current,
            color: PondyLoginBrand.of(widget.current),
            onTap: () => PondyHub.open(context, app, base: widget.base),
          ),
        );
    final rows = <Widget>[];
    for (var i = 0; i < apps.length; i += 2) {
      if (rows.isNotEmpty) rows.add(const SizedBox(height: 8));
      rows.add(Row(children: [
        tile(apps[i]),
        const SizedBox(width: 8),
        if (i + 1 < apps.length) tile(apps[i + 1]) else const Spacer(),
      ]));
    }
    return Column(mainAxisSize: MainAxisSize.min, children: rows);
  }
}

class _Tile extends StatelessWidget {
  const _Tile({
    required this.app,
    required this.active,
    required this.color,
    required this.onTap,
  });

  final PondyApp app;
  final bool active;
  final PondyLoginBrand color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    // The app you are on is filled with its brand colour (white words, tick);
    // the others stay white so the selected one stands out.
    final text = active ? Colors.white : _Look.ink;
    return Semantics(
      button: true,
      selected: active,
      label: active ? '${app.title}, you are here' : 'Open ${app.title}',
      excludeSemantics: true,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOutCubic,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(18),
          color: active ? null : Colors.white,
          gradient: active
              ? LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [color.accent, color.dark],
                )
              : null,
          border: Border.all(
            color: active ? color.dark : _Look.outline.withValues(alpha: 0.7),
            width: 1,
          ),
          boxShadow: active
              ? [
                  BoxShadow(
                    color: color.dark.withValues(alpha: 0.35),
                    blurRadius: 12,
                    offset: const Offset(0, 4),
                  ),
                ]
              : null,
        ),
        child: Material(
          type: MaterialType.transparency,
          borderRadius: BorderRadius.circular(18),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: active ? null : onTap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 56),
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(2),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: active ? Colors.white : Colors.transparent,
                      ),
                      child: ClipOval(
                        child: Image.asset(app.logo, width: 32, height: 32, fit: BoxFit.cover),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        app.short,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GoogleFonts.instrumentSans(
                          fontSize: 15,
                          height: 20 / 15,
                          letterSpacing: 0.2,
                          fontWeight: active ? FontWeight.w700 : FontWeight.w600,
                          color: text,
                        ),
                      ),
                    ),
                    if (active)
                      const Icon(Icons.check_circle_rounded, size: 20, color: Colors.white),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
//  Country sheet + the Indian flag
// ---------------------------------------------------------------------------

class _CountrySheet extends StatefulWidget {
  const _CountrySheet({required this.current, required this.brand, required this.hint});
  final PondyCountry current;
  final PondyLoginBrand brand;
  final String hint;

  @override
  State<_CountrySheet> createState() => _CountrySheetState();
}

class _CountrySheetState extends State<_CountrySheet> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final q = _q.trim().toLowerCase();
    final list = q.isEmpty
        ? kPondyCountries
        : kPondyCountries
            .where((c) =>
                c.name.toLowerCase().contains(q) ||
                c.dial.contains(q) ||
                c.iso.toLowerCase() == q)
            .toList();
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: SizedBox(
          height: MediaQuery.of(context).size.height * 0.75,
          child: Column(
            children: [
              const SizedBox(height: 10),
              Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                    color: _Look.outline, borderRadius: BorderRadius.circular(2)),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
                child: TextField(
                  onChanged: (v) => setState(() => _q = v),
                  decoration: InputDecoration(
                    hintText: widget.hint,
                    prefixIcon: const Icon(Icons.search),
                    isDense: true,
                    filled: true,
                    fillColor: widget.brand.fieldBg,
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: const BorderSide(color: _Look.outline)),
                  ),
                ),
              ),
              Expanded(
                child: ListView.builder(
                  itemCount: list.length,
                  itemBuilder: (_, i) {
                    final c = list[i];
                    final sel = c.dial == widget.current.dial && c.iso == widget.current.iso;
                    return ListTile(
                      leading: c.isIndia
                          ? const PondyIndiaFlag()
                          : Text(c.flag, style: const TextStyle(fontSize: 22)),
                      title: Text(c.name,
                          style: GoogleFonts.alata(color: _Look.ink, fontSize: 15)),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(c.dial,
                              style: GoogleFonts.splineSansMono(
                                  color: _Look.inkSoft, fontSize: 14)),
                          if (sel) ...[
                            const SizedBox(width: 8),
                            Icon(Icons.check_circle, color: widget.brand.accent, size: 20),
                          ],
                        ],
                      ),
                      onTap: () => Navigator.of(context).pop(c),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Small Indian flag for the +91 box.
class PondyIndiaFlag extends StatelessWidget {
  const PondyIndiaFlag({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 24,
      height: 16,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(2),
        boxShadow: const [
          BoxShadow(color: Color(0x22000000), blurRadius: 1, offset: Offset(0, 1)),
        ],
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Column(children: const [
            Expanded(child: ColoredBox(color: Color(0xFFFF9933), child: SizedBox.expand())),
            Expanded(child: ColoredBox(color: Colors.white, child: SizedBox.expand())),
            Expanded(child: ColoredBox(color: Color(0xFF138808), child: SizedBox.expand())),
          ]),
          Container(
            width: 4,
            height: 4,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: const Color(0xFF000080), width: 0.6),
            ),
          ),
        ],
      ),
    );
  }
}
