// The switch between the Pondy apps (see pondy_hub.dart): a slim bar of four
// buttons - Rent | Property | Jobs | Matrimony - on each app's home screen. The
// one of the app it sits in comes FIRST and is filled with its brand colour; a tap on another opens that app INSIDE
// this one. Logo above, name below: four names do not fit side by side.

import 'package:flutter/material.dart';

import 'pondy_apps_tour.dart';
import 'pondy_hub.dart';
import 'pondy_login.dart' show PondyLoginBrand;

class PondyAppStrip extends StatefulWidget {
  const PondyAppStrip({super.key, required this.current, this.base});

  /// The app whose screen this strip is on.
  final PondyApp current;

  /// City that screen shows ('PY' / 'CH'), handed to the app opened from here.
  final String? base;

  @override
  State<PondyAppStrip> createState() => _PondyAppStripState();
}

class _PondyAppStripState extends State<PondyAppStrip> {
  // the "Explore Our Other Products" pop-up (each app launch) points at this
  final _tourKey = GlobalKey();

  PondyApp get current => widget.current;
  String? get base => widget.base;

  @override
  Widget build(BuildContext context) {
    // the admin's "Show other apps inside the app" switch
    return ValueListenableBuilder<bool>(
      valueListenable: PondyHub.visible,
      builder: (context, on, _) {
        if (!on) return const SizedBox.shrink();
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) PondyAppsTour.maybeShow(context, _tourKey);
        });
        return KeyedSubtree(key: _tourKey, child: _strip(context));
      },
    );
  }

  Widget _strip(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(bottom: BorderSide(color: Color(0xFFE6E8EE))),
      ),
      padding: const EdgeInsets.fromLTRB(8, 6, 8, 6),
      child: Row(
        children: [
          for (final app in PondyHub.ordered) ...[
            Expanded(
              child: _Pill(
                app: app,
                active: app == current,
                onTap: () => PondyHub.open(context, app, base: base),
              ),
            ),
            if (app != PondyHub.ordered.last) const SizedBox(width: 6),
          ],
        ],
      ),
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({required this.app, required this.active, required this.onTap});

  final PondyApp app;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    // Same colours as the login page's switch: the app you are on is filled
    // with its brand colour (white logo ring + white name), the rest stay grey.
    final brand = app == PondyApp.matrimony ? null : PondyLoginBrand.of(app);
    final light = brand?.accent ?? app.color;
    final deep = brand?.dark ?? app.color;
    return Semantics(
      button: true,
      selected: active,
      label: active ? '${app.title}, you are here' : 'Open ${app.title}',
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOutCubic,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          color: active ? null : const Color(0xFFF5F6FA),
          gradient: active
              ? LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [light, deep],
                )
              : null,
          border: Border.all(
            color: active ? deep : const Color(0xFFE1E4EC),
            width: 1,
          ),
          boxShadow: active
              ? [
                  BoxShadow(
                    color: deep.withValues(alpha: 0.30),
                    blurRadius: 8,
                    offset: const Offset(0, 3),
                  ),
                ]
              : null,
        ),
        child: Material(
          type: MaterialType.transparency,
          borderRadius: BorderRadius.circular(12),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: active ? null : onTap,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(4, 5, 4, 5),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    padding: const EdgeInsets.all(1.5),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: active ? Colors.white : Colors.transparent,
                    ),
                    child: ClipOval(
                      child: Image.asset(
                        app.logo,
                        width: 26,
                        height: 26,
                        fit: BoxFit.cover,
                      ),
                    ),
                  ),
                  const SizedBox(height: 3),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      app.short,
                      maxLines: 1,
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.1,
                        fontWeight: active ? FontWeight.w800 : FontWeight.w600,
                        color: active ? Colors.white : const Color(0xFF3A3F4B),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// "Our apps" for a side menu: the other Pondy apps, each opening INSIDE this
/// one. [current] = the app whose menu this is; the drawer closes first.
class PondyAppsMenuSection extends StatelessWidget {
  const PondyAppsMenuSection({super.key, required this.current, this.base});

  final PondyApp current;
  final String? base;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<bool>(
      valueListenable: PondyHub.visible,
      builder: (context, on, _) =>
          on ? _menu(context) : const SizedBox.shrink(),
    );
  }

  Widget _menu(BuildContext context) {
    final others = PondyApp.values.where((a) => a != current).toList();
    return Container(
      margin: const EdgeInsets.fromLTRB(10, 10, 10, 4),
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 6),
      decoration: BoxDecoration(
        color: const Color(0xFFF5F6FA),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE1E4EC)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'OUR APPS - OPEN RIGHT HERE',
            style: TextStyle(
              fontSize: 11,
              letterSpacing: 0.6,
              fontWeight: FontWeight.w700,
              color: Color(0xFF6B7280),
            ),
          ),
          const SizedBox(height: 4),
          for (final app in others)
            Semantics(
              button: true,
              label: 'Open ${app.title}',
              excludeSemantics: true,
              child: InkWell(
                borderRadius: BorderRadius.circular(10),
                onTap: () {
                  // close the drawer, then switch (an app not built in yet
                  // shows its "coming soon" over the menu instead)
                  if (PondyHub.canOpen(app)) Navigator.of(context).maybePop();
                  PondyHub.open(context, app, base: base);
                },
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(9),
                        child: Image.asset(
                          app.logo,
                          width: 36,
                          height: 36,
                          fit: BoxFit.cover,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              app.title,
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: app.color,
                              ),
                            ),
                            Text(
                              app.tagline,
                              style: const TextStyle(
                                fontSize: 12,
                                color: Color(0xFF6B7280),
                              ),
                            ),
                          ],
                        ),
                      ),
                      Icon(Icons.chevron_right, color: app.color),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
