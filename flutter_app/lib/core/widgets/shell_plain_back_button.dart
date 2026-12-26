import 'package:flutter/material.dart';

import '../theme/app_color_tokens.dart';
import '../../l10n/app_localizations.dart';

/// Plain 20px back arrow for shell chrome and sub-screen app bars.
///
/// 48×48 tappable area; no fill at rest; plum-soft tint on hover/press; focus ring.
class ShellPlainBackButton extends StatelessWidget {
  const ShellPlainBackButton({
    super.key,
    required this.onPressed,
    this.buttonKey,
    this.accessibleLabel,
    this.titleAlignedLeadingSlot = false,
  });

  static const double iconSize = 20;
  static const double touchSize = 48;

  /// Matches [_RootMarkWell] / compact capsule leading width for title alignment.
  static const double capsuleLeadingSlotWidth = touchSize;

  final VoidCallback onPressed;
  final Key? buttonKey;
  final String? accessibleLabel;

  /// When true, uses [capsuleLeadingSlotWidth] so titles align with root tabs.
  final bool titleAlignedLeadingSlot;

  static ButtonStyle plainBackStyle() {
    return ButtonStyle(
      foregroundColor: const WidgetStatePropertyAll(AppColorTokens.heading),
      backgroundColor: const WidgetStatePropertyAll(Colors.transparent),
      minimumSize: const WidgetStatePropertyAll(Size(touchSize, touchSize)),
      fixedSize: const WidgetStatePropertyAll(Size(touchSize, touchSize)),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      shape: const WidgetStatePropertyAll(CircleBorder()),
      overlayColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.pressed)) {
          return AppColorTokens.petCareSoft;
        }
        if (states.contains(WidgetState.hovered)) {
          return AppColorTokens.petCareSoft.withValues(alpha: 0.55);
        }
        return null;
      }),
      side: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.focused)) {
          return const BorderSide(
            color: AppColorTokens.boundaryInputFocus,
            width: 2,
          );
        }
        return BorderSide.none;
      }),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final label = accessibleLabel ?? l.careContextAwayBack;

    final button = Semantics(
      identifier: 'experience_back_button',
      label: label,
      button: true,
      excludeSemantics: true,
      onTap: onPressed,
      child: IconButton(
        key: buttonKey ?? const Key('experience_back_button'),
        tooltip: label,
        onPressed: onPressed,
        icon: const Icon(Icons.arrow_back, size: iconSize),
        style: plainBackStyle(),
      ),
    );

    if (!titleAlignedLeadingSlot) {
      return button;
    }

    return SizedBox(
      width: capsuleLeadingSlotWidth,
      height: touchSize,
      child: button,
    );
  }
}
