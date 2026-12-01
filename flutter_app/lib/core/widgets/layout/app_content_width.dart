import 'package:flutter/material.dart';

import 'app_content_breakpoints.dart';

export 'app_content_breakpoints.dart'
    show AppContentBreakpoints, AppContentWidthRole, maxWidthForAppContentRole;

/// Centers and caps content width for a layout task (forms, hubs, list/detail).
class AppContentWidth extends StatelessWidget {
  const AppContentWidth({
    super.key,
    required this.role,
    required this.child,
    this.alignment = AlignmentDirectional.topCenter,
    this.padding,
  });

  final AppContentWidthRole role;
  final Widget child;
  final AlignmentGeometry alignment;
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) {
    final maxWidth = maxWidthForAppContentRole(role);
    Widget content = ConstrainedBox(
      constraints: BoxConstraints(maxWidth: maxWidth),
      child: child,
    );
    if (padding != null) {
      content = Padding(padding: padding!, child: content);
    }
    return Align(alignment: alignment, child: content);
  }
}
