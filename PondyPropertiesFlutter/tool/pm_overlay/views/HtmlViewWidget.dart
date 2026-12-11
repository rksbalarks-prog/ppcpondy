// The matrimony app's static-page viewer on webview_flutter (the Pondy apps do
// not carry flutter_inappwebview).

import 'package:flutter/material.dart' hide Text;
import 'package:pmpondy/l10n/tr_text.dart';
import 'package:webview_flutter/webview_flutter.dart';

class HtmlViewWidget extends StatefulWidget {
  final String title;
  final String url;

  const HtmlViewWidget({super.key, required this.title, required this.url});

  @override
  State<HtmlViewWidget> createState() => _HtmlViewWidgetState();
}

class _HtmlViewWidgetState extends State<HtmlViewWidget> {
  static const String _viewportJs =
      "if(!document.querySelector('meta[name=viewport]')){var m=document.createElement('meta');m.name='viewport';m.content='width=device-width, initial-scale=1';document.getElementsByTagName('head')[0].appendChild(m);}";

  bool _loading = true;
  late final WebViewController _c = WebViewController()
    ..setJavaScriptMode(JavaScriptMode.unrestricted)
    ..setNavigationDelegate(NavigationDelegate(
      onPageFinished: (_) async {
        try {
          await _c.runJavaScript(_viewportJs);
        } catch (_) {}
        if (mounted) setState(() => _loading = false);
      },
      onWebResourceError: (_) {
        if (mounted) setState(() => _loading = false);
      },
    ))
    ..loadRequest(Uri.parse(widget.url));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.title)),
    body: Stack(
      children: [
        WebViewWidget(controller: _c),
        if (_loading) const Center(child: CircularProgressIndicator()),
      ],
    ),
  );
}
