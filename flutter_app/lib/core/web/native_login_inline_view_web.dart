import 'package:flutter/material.dart';

import 'native_login_web.dart';

/// Embeds the real HTML login `<form>` from `web/index.html` in the widget
/// tree so password-manager extensions can detect fields on page load.
class NativeLoginInlineView extends StatefulWidget {
  const NativeLoginInlineView({super.key});

  @override
  State<NativeLoginInlineView> createState() => _NativeLoginInlineViewState();
}

class _NativeLoginInlineViewState extends State<NativeLoginInlineView> {
  @override
  void initState() {
    super.initState();
    ensureNativeLoginInlineViewRegistered();
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<double>(
      valueListenable: nativeLoginFormHeight,
      builder: (context, height, _) => SizedBox(
        width: double.infinity,
        height: height,
        child: const HtmlElementView(viewType: nativeLoginInlineViewType),
      ),
    );
  }
}
