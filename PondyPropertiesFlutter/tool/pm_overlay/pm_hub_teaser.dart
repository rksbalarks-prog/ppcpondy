// Matrimony profiles before Register (owner, 16 Dec 2026): when a number with no
// matrimony profile switches to Matrimony inside Rent Pondy / Pondy Property /
// Pondy Job, the register page opens and, straight over it, a profiles
// pop-up like the matrimony app's All Profiles pop-up over Home
// (components/home_intro.dart): frosted glass rising from the bottom, swipeable
// profile cards going up and down. Card drawn after the owner's mockup (16 Dec
// 2026): photo with Verified + share, "Groom, 36" + PM ID, Education |
// Occupation, then Height / Religion / Mother tongue / Location tiles (the
// owner swapped the Interest / Porutham / View buttons for these), swipe
// hint; Register free under
// the cards; a plain round X, no title bar. It closes by itself after [life],
// or on the X / Back / a tap on the glass, and the register page is there.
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

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import 'package:pmpondy/Common.dart';
import 'package:pmpondy/api_http.dart' as http;
import 'package:pmpondy/models/ProfileRecord.dart';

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
  static Future<List<ProfileRecord>> load() => _pending ??= fetch().then(
    (list) {
      if (list.isEmpty) _pending = null;
      return list;
    },
    onError: (Object _) {
      _pending = null;
      return <ProfileRecord>[];
    },
  );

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
      transitionDuration: still
          ? Duration.zero
          : const Duration(milliseconds: 1300),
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
          .get(
            Uri.parse('${Common.apiUrl}newApi/publicShowcase&gender=$gender'),
          )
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
    List<ProfileRecord> brides,
    List<ProfileRecord> grooms,
  ) {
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

// ---------------------------------------------------------------------------
//  The pop-up
// ---------------------------------------------------------------------------

/// Brand greens of the mockup (buttons) and the card's soft colours.
class _K {
  static const green1 = Color(0xFF22A863);
  static const green2 = Color(0xFF0E7A43);
  static const ink = Color(0xFF0F172A);
  static const muted = Color(0xFF64748B);
  static const line = Color(0xFFE2E8F0);
}

/// The sheet: frosted glass rising over the register page, a round X at the
/// top right, the cards, and Register free under them.
class PmTeaserSheet extends StatefulWidget {
  const PmTeaserSheet({
    super.key,
    required this.animation,
    required this.profiles,
  });

  final Animation<double> animation;
  final List<ProfileRecord> profiles;

  @override
  State<PmTeaserSheet> createState() => _PmTeaserSheetState();
}

class _PmTeaserSheetState extends State<PmTeaserSheet>
    with SingleTickerProviderStateMixin {
  static const double _maxWidth = 460;

  static final _rise = CurveTween(
    curve: const Interval(0, 0.5, curve: Curves.easeOutCubic),
  );
  static final _cards = CurveTween(
    curve: const Interval(0.6, 1, curve: Curves.easeOutCubic),
  );

  /// 0 -> 1 over [PmHubTeaser.life], from the moment the sheet has settled.
  late final AnimationController _left = AnimationController(
    vsync: this,
    duration: PmHubTeaser.life,
  );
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
    Widget rising(Widget child) => SlideTransition(
      position: rise.drive(Tween(begin: const Offset(0, 1), end: Offset.zero)),
      child: child,
    );

    // see-through Material: text gets the app's style
    return Material(
      key: const ValueKey('pm-teaser'),
      type: MaterialType.transparency,
      child: Stack(
        children: [
          // the glass, from the bottom edge up; a tap on it closes
          Positioned.fill(
            child: rising(
              GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: _close,
                child: _Glass(rise),
              ),
            ),
          ),
          Positioned.fill(
            child: rising(
              SafeArea(
                child: LayoutBuilder(
                  builder: (context, box) {
                    final width = math.min(box.maxWidth - 24, _maxWidth);
                    return Center(
                      child: SizedBox(
                        width: width,
                        height: box.maxHeight,
                        child: Column(
                          children: [
                            const SizedBox(height: 8),
                            Align(
                              alignment: Alignment.centerRight,
                              child: _CloseButton(
                                left: _left,
                                onPressed: _close,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Expanded(
                              child: FadeTransition(
                                opacity: cards,
                                child: SlideTransition(
                                  position: cards.drive(
                                    Tween(
                                      begin: const Offset(0, 0.04),
                                      end: Offset.zero,
                                    ),
                                  ),
                                  child: ScaleTransition(
                                    scale: cards.drive(
                                      Tween(begin: 0.95, end: 1.0),
                                    ),
                                    child: _TeaserCards(
                                      profiles: widget.profiles,
                                      onOpen: _close,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 12),
                            FadeTransition(
                              opacity: cards,
                              child: _GreenButton(
                                key: const ValueKey('pm-teaser-register'),
                                icon: Icons.person_add_alt_1_rounded,
                                label: 'Register free to see full profiles',
                                height: 58,
                                radius: 29,
                                onTap: _close,
                              ),
                            ),
                            const SizedBox(height: 14),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The cards one under the next, swiped up and down; the next card's top
/// shows under the one in front. Moves on by itself every few seconds
/// (not under reduced motion, not while a finger is on it).
class _TeaserCards extends StatefulWidget {
  const _TeaserCards({required this.profiles, required this.onOpen});

  final List<ProfileRecord> profiles;
  final VoidCallback onOpen;

  @override
  State<_TeaserCards> createState() => _TeaserCardsState();
}

class _TeaserCardsState extends State<_TeaserCards> {
  static const Duration _every = Duration(seconds: 4);

  final PageController _pages = PageController(viewportFraction: 0.9);
  Timer? _auto;
  bool _touching = false;

  @override
  void initState() {
    super.initState();
    _auto = Timer.periodic(_every, (_) => _next());
  }

  @override
  void dispose() {
    _auto?.cancel();
    _pages.dispose();
    super.dispose();
  }

  void _next() {
    if (!mounted || _touching || !_pages.hasClients) return;
    if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) return;
    final page = (_pages.page ?? 0).round();
    if (page >= widget.profiles.length - 1) {
      _pages.animateToPage(
        0,
        duration: const Duration(milliseconds: 700),
        curve: Curves.easeInOutCubic,
      );
    } else {
      _pages.nextPage(
        duration: const Duration(milliseconds: 450),
        curve: Curves.easeOutCubic,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Listener(
      onPointerDown: (_) => _touching = true,
      onPointerUp: (_) => _touching = false,
      onPointerCancel: (_) => _touching = false,
      child: PageView.builder(
        controller: _pages,
        scrollDirection: Axis.vertical,
        padEnds: false,
        itemCount: widget.profiles.length,
        itemBuilder: (context, i) => Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: _TeaserCard(rec: widget.profiles[i], onOpen: widget.onOpen),
        ),
      ),
    );
  }
}

/// One profile, as the owner's mockup.
class _TeaserCard extends StatelessWidget {
  const _TeaserCard({required this.rec, required this.onOpen});

  final ProfileRecord rec;
  final VoidCallback onOpen;

  static String _show(String s) {
    final t = s.trim();
    final l = t.toLowerCase();
    if (t.isEmpty || l == 'nil' || l == 'null' || l == 'none' || l == 'na') {
      return 'Not Specified';
    }
    return t;
  }

  /// 5 ft 6 in, from the centimetres the profile keeps.
  String _height() {
    if (rec.height < 100) return 'Not Specified';
    final inches = (rec.height / 2.54).round();
    return '${inches ~/ 12} ft ${inches % 12} in';
  }

  /// City, state - whichever are there.
  String _location() {
    final parts = [rec.city, rec.state]
        .map((s) => s.trim())
        .where((s) => s.isNotEmpty && !RegExp(r'^\d+$').hasMatch(s))
        .toList();
    return parts.isEmpty ? 'Not Specified' : parts.join(', ');
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onOpen,
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: const Color(0xFFEEF2F6)),
          boxShadow: const [
            BoxShadow(
              color: Color(0x14101828),
              blurRadius: 3,
              offset: Offset(0, 1),
            ),
            BoxShadow(
              color: Color(0x29101828),
              blurRadius: 30,
              spreadRadius: -12,
              offset: Offset(0, 14),
            ),
          ],
        ),
        padding: const EdgeInsets.all(12),
        child: LayoutBuilder(
          builder: (context, box) {
            // a short screen drops the swipe hint before the photo gets small
            final roomy = box.maxHeight >= 470;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(child: _photo()),
                const SizedBox(height: 14),
                IntrinsicHeight(
                  child: Row(
                    children: [
                      Expanded(
                        child: _Info(
                          icon: Icons.school_rounded,
                          tint: const Color(0xFF2563EB),
                          wash: const Color(0xFFE8F0FE),
                          label: 'Education',
                          value: _show(rec.education),
                        ),
                      ),
                      Container(
                        width: 1,
                        margin: const EdgeInsets.symmetric(horizontal: 10),
                        color: _K.line,
                      ),
                      Expanded(
                        child: _Info(
                          icon: Icons.work_rounded,
                          tint: const Color(0xFF7C3AED),
                          wash: const Color(0xFFF1EAFE),
                          label: 'Occupation',
                          value: _show(rec.occupation),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: _Fact(
                        icon: Icons.height_rounded,
                        tint: const Color(0xFF0D9488),
                        wash: const Color(0xFFE6F6F4),
                        label: 'Height',
                        value: _height(),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _Fact(
                        icon: Icons.spa_rounded,
                        tint: const Color(0xFFEA580C),
                        wash: const Color(0xFFFFEFE5),
                        label: 'Religion',
                        value: _show(rec.religion),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: _Fact(
                        icon: Icons.translate_rounded,
                        tint: const Color(0xFFDB2777),
                        wash: const Color(0xFFFDECF4),
                        label: 'Mother tongue',
                        value: _show(rec.tounge),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _Fact(
                        icon: Icons.location_on_rounded,
                        tint: const Color(0xFF16A34A),
                        wash: const Color(0xFFE8F7EE),
                        label: 'Location',
                        value: _location(),
                      ),
                    ),
                  ],
                ),
                if (roomy) ...[
                  const SizedBox(height: 12),
                  Container(
                    height: 40,
                    decoration: BoxDecoration(
                      color: const Color(0xFFEFF5FF),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          Icons.keyboard_double_arrow_up_rounded,
                          size: 20,
                          color: Color(0xFF3B82F6),
                        ),
                        SizedBox(width: 8),
                        Flexible(
                          child: FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(
                              'Swipe up for the next profile',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w500,
                                color: Color(0xFF475569),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _photo() {
    final age = rec.age > 0 ? ', ${rec.age}' : '';
    final initial = rec.name.isEmpty ? '?' : rec.name[0];
    final fallback = ColoredBox(
      color: const Color(0xFFE2E8F0),
      child: Center(
        child: Text(
          initial,
          style: const TextStyle(
            fontSize: 56,
            fontWeight: FontWeight.w700,
            color: Color(0xFF94A3B8),
          ),
        ),
      ),
    );
    return ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: Stack(
        fit: StackFit.expand,
        children: [
          CachedNetworkImage(
            imageUrl: Common.imageUrl + rec.prfl_img,
            fit: BoxFit.cover,
            // faces, not the middle of a dress (as the matrimony cards)
            alignment: const Alignment(0, -0.56),
            fadeInDuration: const Duration(milliseconds: 150),
            placeholder: (context, url) =>
                const ColoredBox(color: Color(0xFFF1F5F9)),
            errorWidget: (context, url, error) => fallback,
          ),
          // shade under the name
          const Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            height: 120,
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0x00000000), Color(0x99000000)],
                ),
              ),
            ),
          ),
          if (rec.verified == 1)
            Positioned(
              top: 12,
              left: 12,
              child: Container(
                padding: const EdgeInsets.fromLTRB(8, 6, 12, 6),
                decoration: BoxDecoration(
                  color: const Color(0xEBFFFFFF),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.verified_rounded,
                      size: 20,
                      color: Color(0xFF2563EB),
                    ),
                    SizedBox(width: 6),
                    Text(
                      'Verified',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF1D4ED8),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          Positioned(
            top: 10,
            right: 10,
            child: Semantics(
              button: true,
              label: 'Share',
              child: GestureDetector(
                onTap: _share,
                child: Container(
                  width: 42,
                  height: 42,
                  decoration: const BoxDecoration(
                    color: Color(0xF2FFFFFF),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.share_rounded,
                    size: 22,
                    color: Color(0xFF334155),
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            left: 16,
            right: 16,
            bottom: 14,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  '${rec.name}$age',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 26,
                    fontWeight: FontWeight.w700,
                    shadows: [Shadow(color: Color(0x66000000), blurRadius: 4)],
                  ),
                ),
                const SizedBox(height: 6),
                if (rec.profile_id.trim().isNotEmpty)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0x4D000000),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      rec.profile_id.trim().toUpperCase(),
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// No member page to link to (no names before signing in): share the
  /// matrimony site itself.
  void _share() {
    SharePlus.instance.share(
      ShareParams(
        text:
            'Find your life partner on Pondicherry Matrimony - verified '
            'profiles like ${rec.profile_id.trim().toUpperCase()}:\n'
            'https://pondicherrymatrimony.com',
        subject: 'Pondicherry Matrimony',
      ),
    );
  }
}

/// Education / Occupation: an icon on a tinted disc, the label, the value.
class _Info extends StatelessWidget {
  const _Info({
    required this.icon,
    required this.tint,
    required this.wash,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final Color tint;
  final Color wash;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(color: wash, shape: BoxShape.circle),
          child: Icon(icon, size: 22, color: tint),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: _K.ink,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                value,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 13,
                  height: 1.3,
                  color: _K.muted,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// One detail on a soft tile: a small icon disc, the label, the value.
class _Fact extends StatelessWidget {
  const _Fact({
    required this.icon,
    required this.tint,
    required this.wash,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final Color tint;
  final Color wash;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 9, 10, 9),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFEEF2F6)),
      ),
      child: Row(
        children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(color: wash, shape: BoxShape.circle),
            child: Icon(icon, size: 18, color: tint),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12, color: _K.muted),
                ),
                const SizedBox(height: 1),
                Text(
                  value,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: _K.ink,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The green Register free button: icon, words, an arrow at the end.
class _GreenButton extends StatelessWidget {
  const _GreenButton({
    super.key,
    required this.icon,
    required this.label,
    required this.height,
    required this.radius,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final double height;
  final double radius;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      child: Material(
        borderRadius: BorderRadius.circular(radius),
        clipBehavior: Clip.antiAlias,
        elevation: 0,
        child: Ink(
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [_K.green1, _K.green2],
            ),
            boxShadow: const [
              BoxShadow(
                color: Color(0x330E7A43),
                blurRadius: 14,
                offset: Offset(0, 6),
              ),
            ],
            borderRadius: BorderRadius.circular(radius),
          ),
          child: InkWell(
            onTap: onTap,
            child: SizedBox(
              height: height,
              child: Row(
                children: [
                  const SizedBox(width: 20),
                  Expanded(
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(icon, color: Colors.white, size: 24),
                        const SizedBox(width: 10),
                        Flexible(
                          child: Text(
                            label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const Icon(
                    Icons.chevron_right_rounded,
                    color: Colors.white,
                    size: 26,
                  ),
                  const SizedBox(width: 14),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Frosted glass over the register page (home_intro.dart's _Glass), a little
/// whiter, with two faint green shapes as in the mockup.
class _Glass extends StatelessWidget {
  const _Glass(this.rise);

  final Animation<double> rise;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: rise,
      builder: (context, _) {
        final t = rise.value;
        final sigma = 18 * t;
        return ClipRRect(
          borderRadius: BorderRadius.vertical(
            top: Radius.circular(28 * (1 - t)),
          ),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: sigma, sigmaY: sigma),
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Color.fromRGBO(255, 255, 255, 0.30 + 0.50 * t),
                    Color.fromRGBO(248, 250, 252, 0.25 + 0.55 * t),
                  ],
                ),
              ),
              child: Stack(
                children: [
                  Positioned(top: -60, right: -40, child: _blob(200, 0.10 * t)),
                  Positioned(
                    bottom: 40,
                    left: -70,
                    child: _blob(180, 0.08 * t),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _blob(double size, double alpha) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: _K.green1.withValues(alpha: alpha),
    ),
  );
}

/// A plain white round X (the mockup); a thin green ring round it empties
/// as the pop-up's time runs out.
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
        child: InkResponse(
          onTap: onPressed,
          radius: 26,
          child: SizedBox(
            width: 48,
            height: 48,
            child: Stack(
              alignment: Alignment.center,
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: const BoxDecoration(
                    color: Colors.white,
                    shape: BoxShape.circle,
                    boxShadow: [
                      BoxShadow(
                        color: Color(0x1F101828),
                        blurRadius: 10,
                        offset: Offset(0, 3),
                      ),
                    ],
                  ),
                ),
                AnimatedBuilder(
                  animation: left,
                  builder: (ctx, child) => SizedBox(
                    width: 44,
                    height: 44,
                    child: CircularProgressIndicator(
                      value: 1 - left.value,
                      strokeWidth: 2,
                      color: _K.green1.withValues(alpha: 0.55),
                      backgroundColor: Colors.transparent,
                    ),
                  ),
                ),
                const Icon(
                  Icons.close_rounded,
                  size: 24,
                  color: Color(0xFF1E293B),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
