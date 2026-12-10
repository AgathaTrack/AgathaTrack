import 'package:flutter/material.dart';

import 'native_login_web.dart';

/// Embeds the real HTML login `<form>` from `web/index.html` in the widget
/// tree so password-manager extensions can detect fields on page load.
///
/// The slot height follows the rendered height of the form so enlarged text
/// and validation errors are never clipped.
class NativeLoginInlineView extends StatefulWidget {
  const NativeLoginInlineView({super.key});

  @override
  State<NativeLoginInlineView> createState() => _NativeLoginInlineViewState();
}

class _NativeLoginInlineViewState extends State<NativeLoginInlineView> {
  final NativeLoginHeightObserver _observer = NativeLoginHeightObserver();
  double _height = nativeLoginInitialHeight;

  @override
  void initState() {
    super.initState();
    ensureNativeLoginInlineViewRegistered();
    // The factory moves the form into the view during the first build; start
    // observing once it is mounted.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _observer.start((h) {
        if (!mounted || (h - _height).abs() < 0.5) return;
        setState(() => _height = h);
      });
    });
  }

  @override
  void dispose() {
    _observer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      height: _height,
      child: const HtmlElementView(viewType: nativeLoginInlineViewType),
    );
  }
}
