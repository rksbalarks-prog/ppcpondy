// "Profiles waiting for you" (owner, 16 Dec 2026): when a number with no
// matrimony profile switches to Matrimony inside Rent Pondy / Pondy Property /
// Pondy Job, the register page opens and, straight over it, the same All
// Profiles pop-up the matrimony app shows over Home after a sign-in
// (components/home_intro.dart): frosted glass rising from the bottom, the
// glossy red X, and the matrimony app's own swipeable profile cards
// (views/ProfileCarouselWidget.dart). It closes by itself after [life], or on
// the X / Back / a tap on the glass, and the register page is there.
//
// The person is not signed in, so the cards come from the public showcase
// (newApi/publicShowcase - an open route: approved, verified members whose
// photo is shared with everyone; no names, no contact details). A card says
// "Bride, 26" / "Groom, 29" in place of a name. Every button on a card (and
// Register free) just closes the pop-up: the register page is the way in.
// No profiles (no internet, an old server) = no pop-up, the register page as
// before.

import 'dart:async';
import 'dart:convert' as convert;
import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';

import 'package:pmpondy/Common.dart';
import 'package:pmpondy/api_http.dart' as http;
import 'package:pmpondy/models/ProfileRecord.dart';
import 'package:pmpondy/views/ProfileCarouselWidget.dart';
import 'package:pondy_host/hub/pondy_hub.dart';

class PmHubTeaser {
  PmHubTeaser._();

  /// How long the pop-up stays before it closes by itself.
  static const Duration life = Duration(seconds: 12);

  /// The register page waits at most this long for the cards.
  static const Duration maxWait = Duration(seconds: 8);

  /// Cards in the pop-up.
  static const int count = 16;

  /// Where the cards come from. Swapped out in tests.
  @visibleForTesting
  static Future<List<ProfileRecord>> Function() fetch = _fetch;

  static Future<List<ProfileRecord>>? _pending;

  /// The cards, fetched once per app run (an empty answer is tried again
  /// next time).
  static Future<List<ProfileRecord>> load() =>
      _pending ??= fetch().then((list) {
        if (list.isEmpty) _pending = null;
        return list;
      }, onError: (Object _) {
        _pending = null;
        return <ProfileRecord>[];
      });

  @visibleForTesting
  static void reset() => _pending = null;

  /// Opens the pop-up over the page in front once the cards are there, if
  /// [wanted] still says so then; completes when it has closed (at once
  /// when there are no cards).
  static Future<void> show(BuildContext context, bool Function() wanted) async {
    List<ProfileRecord> list;
    try {
      list = await load().timeout(maxWait);
    } catch (_) {
      return;
    }
    if (list.isEmpty || !context.mounted || !wanted()) return;
    final still = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    await showGeneralDialog<void>(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Close',
      // the glass below is the backdrop; no flat wash
      barrierColor: Colors.transparent,
      transitionDuration:
          still ? Duration.zero : const Duration(milliseconds: 1300),
      pageBuilder: (ctx, animation, secondary) =>
          PmTeaserSheet(animation: animation, profiles: list),
      transitionBuilder: (ctx, animation, secondary, child) => child,
    );
  }

  // ---- the cards -----------------------------------------------------------

  static Future<List<ProfileRecord>> _fetch() async {
    final lists = await Future.wait([_one('Female'), _one('Male')]);
    final mixed = mix(lists[0], lists[1]);
    // Some photo files are missing on the server: try a few more than needed
    // (a HEAD each, nothing downloaded) and keep the ones that are there.
    final tries = mixed.take(count + 8).toList();
    final there = await Future.wait([
      for (final r in tries) _there(Common.imageUrl + r.prfl_img),
    ]);
    return [
      for (var i = 0; i < tries.length; i++)
        if (there[i]) tries[i],
    ].take(count).toList();
  }

  static Future<List<ProfileRecord>> _one(String gender) async {
    try {
      final r = await http
          .get(Uri.parse('${Common.apiUrl}newApi/publicShowcase&gender=$gender'))
          .timeout(const Duration(seconds: 15));
      final data = convert.jsonDecode(r.body);
      if (data is! Map || data['status'] != 0 || data['data'] is! List) {
        return const [];
      }
      final out = <ProfileRecord>[];
      for (final c in data['data'] as List) {
        if (c is! Map) continue;
        final rec = cardFrom(c);
        if (rec != null) out.add(rec);
      }
      return out..shuffle();
    } catch (_) {
      return const [];
    }
  }

  static Future<bool> _there(String url) async {
    try {
      final r = await http
          .head(Uri.parse(url))
          .timeout(const Duration(seconds: 10));
      return r.statusCode == 200 &&
          (r.headers['content-type'] ?? '').toLowerCase().startsWith('image/');
    } catch (_) {
      return false;
    }
  }

  /// A bride, then a groom: the person's own gender is not known yet.
  @visibleForTesting
  static List<ProfileRecord> mix(
      List<ProfileRecord> brides, List<ProfileRecord> grooms) {
    final out = <ProfileRecord>[];
    for (var i = 0; i < math.max(brides.length, grooms.length); i++) {
      if (i < brides.length) out.add(brides[i]);
      if (i < grooms.length) out.add(grooms[i]);
    }
    for (var i = 0; i < out.length; i++) {
      out[i].id = -(i + 1); // unique for the carousel; nothing to share
    }
    return out;
  }

  /// One showcase card as the carousel's record, or null without a photo.
  @visibleForTesting
  static ProfileRecord? cardFrom(Map c) {
    String s(String k) => '${c[k] ?? ''}'.trim();
    final photo = s('photo');
    if (photo.isEmpty || photo.toLowerCase().startsWith('default')) return null;
    final female = s('gender').toLowerCase() == 'female';
    // a few heights were typed in feet ("5"): leave those out
    final cm = int.tryParse(s('height')) ?? 0;
    final rec = ProfileRecord()
      ..mapFrom(<String, String>{
        'id': '',
        'profile_id': s('profile_id'),
        'profile_for': '',
        'name': female ? 'Bride' : 'Groom',
        'gender': female ? 'Female' : 'Male',
        'plan_type': '',
        'bp_religion': s('religion'),
        'bp_mother_tongue': s('mother_tongue'),
        'caste_name': '',
        'bp_subcaste': '',
        'phy_height': cm >= 100 ? '$cm' : '',
        'bp_profile_image': photo,
        'age': s('age'),
        'education': s('education'),
        'employed': '',
        'marital_status': '',
        'annual_income': '',
        'si_partner_id': '',
        'contact_viewed': '',
        'bp_nationality': '',
        'bp_state': s('state'),
        'bp_city': s('city'),
        'bp_photo_everyone': '1',
        'pr_request_to': '',
        'pr_photo_show': '',
        'pr_user_flag': '',
        'pr_ph_request': '',
        'a_star': '',
        'a_raasi': '',
        'a_dosham': '',
        'a_dosham_name': '',
        'occupation': s('occupation'),
        'sl_partner_id': '',
        'rp_partner_id': '',
        'profile_me': '0',
        'profile_vip': '0',
        // the showcase lists OTP-verified members only: the blue tick
        'verified': '1',
        'contact_alloted': '',
        'plan_name': '',
        'chat_flag': '',
        'ls_food_habits': '',
        'ls_smoke': '',
        'ls_drink': '',
        'viewed_profile': '',
        'a_astrology_file': '',
        'created_at': '',
        'updated_at': '',
      });
    return rec;
  }
}

/// The pop-up: home_intro.dart's All Profiles sheet, with the showcase cards,
/// a Register free button and the time left round the X.
class PmTeaserSheet extends StatefulWidget {
  const PmTeaserSheet(
      {super.key, required this.animation, required this.profiles});

  final Animation<double> animation;
  final List<ProfileRecord> profiles;

  @override
  State<PmTeaserSheet> createState() => _PmTeaserSheetState();
}

class _PmTeaserSheetState extends State<PmTeaserSheet>
    with SingleTickerProviderStateMixin {
  static const double _widthShare = 0.96;
  static const double _heightShare = 0.94;
  static const double _maxWidth = 640;

  static final _rise =
      CurveTween(curve: const Interval(0, 0.5, curve: Curves.easeOutCubic));
  static final _cards =
      CurveTween(curve: const Interval(0.6, 1, curve: Curves.easeOutCubic));

  /// 0 -> 1 over [PmHubTeaser.life], from the moment the sheet has settled.
  late final AnimationController _left =
      AnimationController(vsync: this, duration: PmHubTeaser.life);
  bool _closing = false;

  @override
  void initState() {
    super.initState();
    if (widget.animation.isCompleted) {
      _startClock();
    } else {
      widget.animation.addStatusListener(_settled);
    }
    _left.addStatusListener((s) {
      if (s == AnimationStatus.completed) _close();
    });
  }

  void _settled(AnimationStatus s) {
    if (s != AnimationStatus.completed) return;
    widget.animation.removeStatusListener(_settled);
    _startClock();
  }

  void _startClock() {
    if (mounted && !_closing) _left.forward();
  }

  @override
  void dispose() {
    widget.animation.removeStatusListener(_settled);
    _left.dispose();
    super.dispose();
  }

  void _close() {
    if (_closing || !mounted) return;
    final route = ModalRoute.of(context);
    if (route != null && !route.isCurrent) return;
    _closing = true;
    _left.stop();
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final rise = widget.animation.drive(_rise);
    final cards = widget.animation.drive(_cards);
    final green = PondyApp.matrimony.color;

    return Stack(children: [
      // the glass, from the bottom edge up; a tap on it closes
      Positioned.fill(
        child: SlideTransition(
          position:
              rise.drive(Tween(begin: const Offset(0, 1), end: Offset.zero)),
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: _close,
            child: _Glass(rise),
          ),
        ),
      ),
      Positioned.fill(
        child: SlideTransition(
          position:
              rise.drive(Tween(begin: const Offset(0, 1), end: Offset.zero)),
          child: SafeArea(
            child: LayoutBuilder(builder: (context, box) {
              final width = math.min(box.maxWidth * _widthShare, _maxWidth);
              return Center(
                child: SizedBox(
                  width: width,
                  height: box.maxHeight * _heightShare,
                  child: Column(children: [
                    Row(children: [
                      const SizedBox(width: 4),
                      const Expanded(child: _TitlePill()),
                      const SizedBox(width: 8),
                      _CloseButton(left: _left, onPressed: _close),
                    ]),
                    const SizedBox(height: 10),
                    Expanded(
                      child: FadeTransition(
                        opacity: cards,
                        child: SlideTransition(
                          position: cards.drive(Tween(
                              begin: const Offset(0, 0.04),
                              end: Offset.zero)),
                          child: ScaleTransition(
                            scale: cards.drive(Tween(begin: 0.95, end: 1.0)),
                            child: Material(
                              color: const Color(0xF2F8FAFC),
                              borderRadius: BorderRadius.circular(22),
                              clipBehavior: Clip.antiAlias,
                              child: MediaQuery.removePadding(
                                context: context,
                                removeTop: true,
                                removeBottom: true,
                                child: ProfileCarousel(
                                  profiles: widget.profiles,
                                  loadingMore: false,
                                  onNeedMore: () {},
                                  isVip: '0',
                                  checks: false,
                                  actions: ProfileCardActions(
                                    view: (_) => _close(),
                                    porutham: (_) => _close(),
                                  ),
                                  buttons: (_) => [
                                    ProfileCardButton(
                                      icon: Icons.favorite_border_rounded,
                                      label: 'Interest',
                                      tone: ProfileTone.declined,
                                      onTap: _close,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    FadeTransition(
                      opacity: cards,
                      child: SizedBox(
                        width: double.infinity,
                        child: FilledButton.icon(
                          key: const ValueKey('pm-teaser-register'),
                          onPressed: _close,
                          icon: const Icon(Icons.how_to_reg_rounded),
                          label: const Text('Register free to see full profiles'),
                          style: FilledButton.styleFrom(
                            backgroundColor: green,
                            foregroundColor: Colors.white,
                            minimumSize: const Size.fromHeight(50),
                            textStyle: const TextStyle(
                                fontSize: 16, fontWeight: FontWeight.w700),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(16)),
                          ),
                        ),
                      ),
                    ),
                  ]),
                ),
              );
            }),
          ),
        ),
      ),
    ]);
  }
}

/// "Profiles waiting for you" on a white glass pill, left of the X.
class _TitlePill extends StatelessWidget {
  const _TitlePill();

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: const Color(0xE6FFFFFF),
          borderRadius: BorderRadius.circular(40),
          border: Border.all(color: const Color(0xBFFFFFFF)),
          boxShadow: const [
            BoxShadow(
                color: Color(0x22101828), blurRadius: 12, offset: Offset(0, 4)),
          ],
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.favorite_rounded,
              size: 18, color: PondyApp.matrimony.color),
          const SizedBox(width: 8),
          const Flexible(
            child: Text(
              'Profiles waiting for you',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFF1E293B)),
            ),
          ),
        ]),
      ),
    );
  }
}

/// Frosted glass over the register page (home_intro.dart's _Glass).
class _Glass extends StatelessWidget {
  const _Glass(this.rise);

  final Animation<double> rise;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: rise,
      builder: (context, _) {
        final t = rise.value;
        final sigma = 16 * t;
        return ClipRRect(
          borderRadius:
              BorderRadius.vertical(top: Radius.circular(28 * (1 - t))),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: sigma, sigmaY: sigma),
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Color.fromRGBO(255, 255, 255, 0.10 + 0.22 * t),
                    Color.fromRGBO(255, 255, 255, 0.04 + 0.10 * t),
                  ],
                ),
                border: const Border(
                    top: BorderSide(color: Color(0xB3FFFFFF), width: 1.5)),
              ),
            ),
          ),
        );
      },
    );
  }
}

/// The glossy red X (home_intro.dart), with a ring round it that empties as
/// the pop-up's time runs out.
class _CloseButton extends StatelessWidget {
  const _CloseButton({required this.left, required this.onPressed});

  final Animation<double> left;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: 'Close',
      child: Semantics(
        button: true,
        label: 'Close',
        excludeSemantics: true,
        child: Material(
          type: MaterialType.transparency,
          child: InkResponse(
            onTap: onPressed,
            radius: 26,
            splashColor: const Color(0x33E11D2E),
            highlightColor: Colors.transparent,
            child: SizedBox(
              width: 48,
              height: 48,
              child: Stack(alignment: Alignment.center, children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: const BoxDecoration(
                    color: Color(0xE6FFFFFF),
                    shape: BoxShape.circle,
                  ),
                ),
                AnimatedBuilder(
                  animation: left,
                  builder: (ctx, child) => SizedBox(
                    width: 44,
                    height: 44,
                    child: CircularProgressIndicator(
                      value: 1 - left.value,
                      strokeWidth: 3,
                      color: const Color(0xFFE11D2E),
                      backgroundColor: const Color(0x22E11D2E),
                    ),
                  ),
                ),
                const SizedBox(
                  width: 26,
                  height: 26,
                  child: CustomPaint(painter: _GlossyX()),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _GlossyX extends CustomPainter {
  const _GlossyX();

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final stroke = w * 0.27;
    final a = Offset(w * 0.2, w * 0.2), b = Offset(w * 0.8, w * 0.8);
    final c = Offset(w * 0.8, w * 0.2), d = Offset(w * 0.2, w * 0.8);
    Path bars() => Path()
      ..moveTo(a.dx, a.dy)
      ..lineTo(b.dx, b.dy)
      ..moveTo(c.dx, c.dy)
      ..lineTo(d.dx, d.dy);
    Paint line(double width) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = width;

    canvas.drawPath(
        bars().shift(Offset(0, w * 0.06)),
        line(stroke)
          ..color = const Color(0x55B3121F)
          ..maskFilter = MaskFilter.blur(BlurStyle.normal, w * 0.06));
    canvas.drawPath(
        bars(),
        line(stroke)
          ..shader = const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xFFFF6B78), Color(0xFFF2263A), Color(0xFFD3142A)],
          ).createShader(Offset.zero & size));
    canvas.drawPath(
        bars().shift(Offset(0, -w * 0.03)),
        line(stroke * 0.32)..color = const Color(0x8CFFFFFF));
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
