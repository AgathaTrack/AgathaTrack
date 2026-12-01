import 'package:flutter/material.dart';

import '../../theme/app_boundary_borders.dart';

/// Wraps a single focusable form control with the documented focus halo.
///
/// Pass the same [focusNode] wired to the inner `TextField` / `DropdownMenu`.
class AppFormFieldShell extends StatelessWidget {
  const AppFormFieldShell({
    super.key,
    required this.focusNode,
    required this.child,
  });

  final FocusNode focusNode;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: focusNode,
      builder: (context, _) {
        final focused = focusNode.hasFocus;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 120),
          decoration: focused
              ? BoxDecoration(
                  borderRadius: AppBoundaryBorders.inputBorderRadius,
                  boxShadow: AppBoundaryBorders.focusHalo(),
                )
              : null,
          child: child,
        );
      },
    );
  }
}
