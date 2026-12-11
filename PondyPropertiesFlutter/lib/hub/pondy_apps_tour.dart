// "Explore Our Other Products" - an app-tour pop-up (9 Dec 2026) that points
// at the Rent | Property | Jobs | Matrimony switch. Every time the app is
// opened (owner, 9 Dec 2026) it shows ONCE on the login page and ONCE inside
// the app after login (owner: "it is not working inside the app"), and closes
// by itself after 5 seconds (a thin bar shows the time left; not while a
// screen reader is on). Same file in every Pondy app (lib/hub/ is identical
// in all three).
//
// Usage: give the switch a GlobalKey and call
//   PondyAppsTour.maybeShow(context, thatKey);
// after it is built. Nothing shows while the switch is hidden (admin "Show
// other apps" off) or while its app is not the one on screen (hub Offstage /
// TickerMode off). If another pop-up or page covers the switch (the Owner /
// Tenant question, an ad), it waits until the switch is in view again.

import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'pondy_otp.dart';

class PondyAppsTour {
  PondyAppsTour._();

  /// Where it has already been shown in this launch: 'login' / 'inside'.
  static final Set<String> _shown = {};

  /// How long the tip stays before it closes by itself.
  static const autoHide = Duration(seconds: 5);

  /// Login page or inside the app: the installed app's login decides
  /// (PondyOtp.hostPhone is null while it is logged out).
  static String get _spot =>
      PondyOtp.hostPhone.value == null ? 'login' : 'inside';

  /// true while the tip is on screen.
  static final ValueNotifier<bool> active = ValueNotifier(false);

  /// For other launch pop-ups (the AI assistant): completes once the tip has
  /// been closed - or after [grace] if it does not come up (switch hidden,
  /// already shown here in this launch), so nothing waits for ever.
  static Future<void> whenClear(
      {Duration grace = const Duration(milliseconds: 1800)}) async {
    final end = DateTime.now().add(grace);
    while (!active.value &&
        !_shown.contains(_spot) &&
        DateTime.now().isBefore(end)) {
      await Future<void>.delayed(const Duration(milliseconds: 100));
    }
    if (!active.value) return;
    final closed = Completer<void>();
    void listen() {
      if (active.value) return;
      active.removeListener(listen);
      if (!closed.isCompleted) closed.complete();
    }

    active.addListener(listen);
    return closed.future;
  }

  /// Shows the pop-up under [anchor] once per place (login page / inside the
  /// app) per app launch. Waits up to [wait] while the switch is covered.
  static Future<void> maybeShow(BuildContext context, GlobalKey anchor,
      {Duration wait = const Duration(seconds: 45)}) async {
    // Let the screen settle (first frame, page transition, images).
    await Future<void>.delayed(const Duration(milliseconds: 900));
    final end = DateTime.now().add(wait);
    while (true) {
      final ctx = anchor.currentContext;
      if (ctx == null || !ctx.mounted) return; // the screen has gone
      final spot = _spot;
      if (_shown.contains(spot)) return;
      final onScreen = TickerMode.valuesOf(ctx).enabled && // its app is showing
          ModalRoute.of(ctx)?.isCurrent != false && // not covered by a page
          !active.value &&
          _rectOf(anchor) != null;
      final overlay = Overlay.maybeOf(ctx, rootOverlay: true);
      if (onScreen && overlay != null) {
        late OverlayEntry entry;
        void close() {
          if (entry.mounted) entry.remove();
          active.value = false;
        }

        entry = OverlayEntry(
          builder: (_) => _TourLayer(anchor: anchor, onClose: close),
        );
        overlay.insert(entry);
        _shown.add(spot);
        active.value = true;
        return;
      }
      if (DateTime.now().isAfter(end)) return;
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
  }

  static Rect? _rectOf(GlobalKey key) {
    final box = key.currentContext?.findRenderObject();
    if (box is! RenderBox || !box.attached || !box.hasSize) return null;
    return box.localToGlobal(Offset.zero) & box.size;
  }
}

class _TourLayer extends StatefulWidget {
  const _TourLayer({required this.anchor, required this.onClose});

  final GlobalKey anchor;
  final VoidCallback onClose;

  @override
  State<_TourLayer> createState() => _TourLayerState();
}

class _TourLayerState extends State<_TourLayer> with TickerProviderStateMixin {
  late final AnimationController _enter = AnimationController(
      vsync: this, duration: const Duration(milliseconds: 320));
  late final AnimationController _bob = AnimationController(
      vsync: this, duration: const Duration(milliseconds: 1100));
  late final AnimationController _life =
      AnimationController(vsync: this, duration: PondyAppsTour.autoHide);
  Timer? _follow;
  Rect? _rect;
  bool _closing = false;

  @override
  void initState() {
    super.initState();
    _rect = PondyAppsTour._rectOf(widget.anchor);
    _enter.forward();
    // Closes by itself after 5 seconds (owner, 9 Dec 2026).
    _life.addStatusListener((st) {
      if (st == AnimationStatus.completed) _close();
    });
    // Keep pointing at the switch if the layout moves; close if it is gone
    // (e.g. the login page made way for the home screen).
    _follow = Timer.periodic(const Duration(milliseconds: 250), (_) {
      if (!mounted || _closing) return;
      final r = PondyAppsTour._rectOf(widget.anchor);
      if (r == null) {
        _close();
      } else if (r != _rect) {
        setState(() => _rect = r);
      }
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // A screen reader needs time to read it: then it waits for Got it / X.
    if (MediaQuery.of(context).accessibleNavigation) {
      _life.stop();
    } else if (!_life.isAnimating && !_life.isCompleted && !_closing) {
      _life.forward();
    }
    final still = MediaQuery.of(context).disableAnimations;
    if (still) {
      _bob.stop();
      _bob.value = 0.5;
    } else if (!_bob.isAnimating) {
      _bob.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _follow?.cancel();
    _life.dispose();
    _enter.dispose();
    _bob.dispose();
    super.dispose();
  }

  Future<void> _close() async {
    if (_closing) return;
    _closing = true;
    _follow?.cancel();
    _life.stop();
    await _enter.animateBack(0,
        duration: const Duration(milliseconds: 180), curve: Curves.easeIn);
    widget.onClose();
  }

  @override
  Widget build(BuildContext context) {
    final rect = _rect;
    if (rect == null) return const SizedBox.shrink();
    final media = MediaQuery.of(context);
    final screen = media.size;
    // the bright cut-out around the switch, kept inside the screen
    final raw = rect.inflate(6);
    final hole = Rect.fromLTRB(math.max(raw.left, 4), math.max(raw.top, 2),
        math.min(raw.right, screen.width - 4), raw.bottom);
    final cardWidth = math.min(screen.width - 32, 440.0);
    final cardLeft = (screen.width - cardWidth) / 2;
    final cardTop = hole.bottom + 64; // room for the arrow
    final fade = CurvedAnimation(parent: _enter, curve: Curves.easeOutCubic);

    return Material(
      type: MaterialType.transparency,
      child: FadeTransition(
        opacity: fade,
        child: Stack(
          children: [
            // Dim everything except the switch.
            Positioned.fill(
              child: IgnorePointer(
                child: CustomPaint(painter: _SpotlightPainter(hole)),
              ),
            ),
            // A tap on the dimmed part closes the tip ...
            for (final r in [
              Rect.fromLTRB(0, 0, screen.width, hole.top),
              Rect.fromLTRB(0, hole.bottom, screen.width, screen.height),
              Rect.fromLTRB(0, hole.top, hole.left, hole.bottom),
              Rect.fromLTRB(hole.right, hole.top, screen.width, hole.bottom),
            ])
              if (r.width > 0 && r.height > 0)
                Positioned.fromRect(
                  rect: r,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: _close,
                  ),
                ),
            // ... and a tap on the switch itself goes through to it (opens
            // that app) and closes the tip too.
            Positioned.fromRect(
              rect: hole,
              child: Listener(
                behavior: HitTestBehavior.translucent,
                onPointerUp: (_) => _close(),
              ),
            ),
            // Curved arrow from the card up to the switch.
            Positioned(
              left: cardLeft + cardWidth * 0.42,
              top: hole.bottom + 4,
              width: 90,
              height: 60,
              child: AnimatedBuilder(
                animation: _bob,
                builder: (_, child) => Transform.translate(
                  offset: Offset(0, -5 * Curves.easeInOut.transform(_bob.value)),
                  child: child,
                ),
                child: const IgnorePointer(
                    child: CustomPaint(painter: _ArrowPainter())),
              ),
            ),
            Positioned(
              left: cardLeft,
              top: cardTop,
              width: cardWidth,
              child: AnimatedBuilder(
                animation: fade,
                builder: (_, child) => Transform.translate(
                  offset: Offset(0, 16 * (1 - fade.value)),
                  child: Transform.scale(
                      scale: 0.96 + 0.04 * fade.value, child: child),
                ),
                child: _card(),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _card() {
    const green = Color(0xFF008443);
    const ink = Color(0xFF171923);
    const inkSoft = Color(0xFF5F6472);
    return Semantics(
      container: true,
      liveRegion: true,
      label: 'Tip',
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Container(
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(28),
              border: Border.all(color: Colors.white),
              boxShadow: const [
                BoxShadow(
                    color: Color(0x40000000),
                    blurRadius: 40,
                    offset: Offset(0, 18)),
              ],
            ),
            child: Stack(
              children: [
                // soft green wave, bottom-left
                const Positioned(
                  left: 0,
                  bottom: 0,
                  width: 170,
                  height: 46,
                  child: CustomPaint(painter: _WavePainter()),
                ),
                // time left before it closes by itself
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 3,
                  child: AnimatedBuilder(
                    animation: _life,
                    builder: (_, _) => FractionallySizedBox(
                      alignment: Alignment.centerLeft,
                      widthFactor: 1 - _life.value,
                      child: const ColoredBox(color: Color(0xFF22C55E)),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(18, 22, 18, 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const _TipIcon(),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Padding(
                              padding: const EdgeInsets.only(right: 24),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: const [
                                  Text(
                                    'Explore Our Other Products',
                                    style: TextStyle(
                                      color: ink,
                                      fontSize: 18,
                                      height: 1.25,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: -0.2,
                                    ),
                                  ),
                                  SizedBox(height: 6),
                                  Text(
                                    'Switch between Rent, Property, Jobs and '
                                    'Matrimony from here.',
                                    style: TextStyle(
                                      color: inkSoft,
                                      fontSize: 14.5,
                                      height: 1.4,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Align(
                        alignment: Alignment.centerRight,
                        child: SizedBox(
                          height: 44,
                          child: ElevatedButton(
                            onPressed: _close,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: green,
                              foregroundColor: Colors.white,
                              elevation: 0,
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 24),
                              shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14)),
                            ),
                            child: const Text('Got it',
                                style: TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700)),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          // close (x), top-right
          Positioned(
            right: -6,
            top: -14,
            child: Semantics(
              button: true,
              label: 'Close tip',
              excludeSemantics: true,
              child: Material(
                color: Colors.white,
                shape: const CircleBorder(),
                elevation: 4,
                shadowColor: Colors.black38,
                child: InkWell(
                  customBorder: const CircleBorder(),
                  onTap: _close,
                  child: const SizedBox(
                    width: 44,
                    height: 44,
                    child: Icon(Icons.close_rounded,
                        size: 24, color: Color(0xFF3A3F4B)),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Green rounded tile with a 2x2 grid and three little "spark" strokes.
class _TipIcon extends StatelessWidget {
  const _TipIcon();

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 60,
      height: 60,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned.fill(
            top: 4,
            right: 4,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: const Color(0xFFE6F5EC),
                borderRadius: BorderRadius.circular(16),
              ),
              child: const Icon(Icons.grid_view_rounded,
                  size: 30, color: Color(0xFF00A651)),
            ),
          ),
          const Positioned(
            right: -6,
            top: -8,
            width: 20,
            height: 20,
            child: CustomPaint(painter: _SparkPainter()),
          ),
        ],
      ),
    );
  }
}

class _SpotlightPainter extends CustomPainter {
  _SpotlightPainter(this.hole);

  final Rect hole;

  @override
  void paint(Canvas canvas, Size size) {
    final r = RRect.fromRectAndRadius(hole, const Radius.circular(18));
    final dim = Path.combine(
      PathOperation.difference,
      Path()..addRect(Offset.zero & size),
      Path()..addRRect(r),
    );
    canvas.drawPath(dim, Paint()..color = const Color(0x99000000));
    canvas.drawRRect(
      r,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..color = const Color(0xFF5ADF82),
    );
  }

  @override
  bool shouldRepaint(_SpotlightPainter old) => old.hole != hole;
}

/// Thick curved green arrow pointing up-right.
class _ArrowPainter extends CustomPainter {
  const _ArrowPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final start = Offset(w * 0.18, h);
    final tip = Offset(w * 0.78, h * 0.12);
    final ctrl = Offset(w * 0.2, h * 0.25);
    final paint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.bottomLeft,
        end: Alignment.topRight,
        colors: [Color(0xFF8BE3A6), Color(0xFF22C55E)],
      ).createShader(Offset.zero & size)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 7
      ..strokeCap = StrokeCap.round;
    // stop the line a little short so the head covers its end
    final path = Path()
      ..moveTo(start.dx, start.dy)
      ..quadraticBezierTo(ctrl.dx, ctrl.dy, tip.dx - 9, tip.dy + 4);
    canvas.drawPath(path, paint);
    // head, aimed along the curve's end direction
    final dir = (tip - ctrl);
    final a = math.atan2(dir.dy, dir.dx);
    const len = 20.0, spread = 0.55;
    final head = Path()
      ..moveTo(tip.dx, tip.dy)
      ..lineTo(tip.dx - len * math.cos(a - spread),
          tip.dy - len * math.sin(a - spread))
      ..lineTo(tip.dx - len * math.cos(a + spread),
          tip.dy - len * math.sin(a + spread))
      ..close();
    canvas.drawPath(
        head,
        Paint()
          ..color = const Color(0xFF22C55E)
          ..style = PaintingStyle.fill
          ..strokeJoin = StrokeJoin.round);
  }

  @override
  bool shouldRepaint(_ArrowPainter old) => false;
}

class _SparkPainter extends CustomPainter {
  const _SparkPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = const Color(0xFF00A651)
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round;
    final c = Offset(0, size.height);
    for (final deg in const [-80.0, -45.0, -10.0]) {
      final a = deg * math.pi / 180;
      final d = Offset(math.cos(a), math.sin(a));
      canvas.drawLine(c + d * 9, c + d * 17, p);
    }
  }

  @override
  bool shouldRepaint(_SparkPainter old) => false;
}

class _WavePainter extends CustomPainter {
  const _WavePainter();

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final path = Path()
      ..moveTo(0, h * 0.25)
      ..cubicTo(w * 0.3, h * 0.05, w * 0.55, h * 0.6, w, h)
      ..lineTo(0, h)
      ..close();
    canvas.drawPath(path, Paint()..color = const Color(0xFFE6F5EC));
  }

  @override
  bool shouldRepaint(_WavePainter old) => false;
}
