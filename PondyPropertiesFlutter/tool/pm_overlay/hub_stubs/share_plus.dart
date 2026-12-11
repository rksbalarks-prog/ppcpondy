// The matrimony app is on share_plus 13, the Pondy apps on 10: the newer calls
// it makes, done with the older package.

import 'dart:ui' show Rect;

import 'package:share_plus/share_plus.dart' as sp;

export 'package:share_plus/share_plus.dart' show ShareResult, ShareResultStatus;

class ShareParams {
  ShareParams({required this.text, this.subject, this.sharePositionOrigin});
  final String text;
  final String? subject;
  final Rect? sharePositionOrigin;
}

class SharePlus {
  SharePlus._();
  static final SharePlus instance = SharePlus._();

  Future<sp.ShareResult> share(ShareParams p) => sp.Share.share(
    p.text,
    subject: p.subject,
    sharePositionOrigin: p.sharePositionOrigin,
  );
}
