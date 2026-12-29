import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/theme/app_color_tokens.dart';

/// Prune panel on the right of a selected [UnifiedPetTile] photo; opens profile.
///
/// The whole panel is the target. The eye sits on a light disc because a prune
/// icon on a translucent sheet disappears on mid-tone and dark photos.
class PetTileViewProfileButton extends StatelessWidget {
  const PetTileViewProfileButton({
    super.key,
    required this.onPressed,
    required this.tooltip,
    this.semanticsLabel,
  });

  final VoidCallback onPressed;
  final String tooltip;

  /// Names the pet when several panels are on screen; defaults to [tooltip].
  final String? semanticsLabel;

  /// Sheet fill: 70% transparent prune (`petCarePrimary` at 30% opacity).
  static const double _sheetAlpha = 0.3;
  static const double _focusAlpha = 0.5;
  static const double _discAlpha = 0.92;
  static const double _discSize = 32;
  static const double _iconSize = 20;

  @override
  Widget build(BuildContext context) {
    const prune = AppColorTokens.petCarePrimary;
    // Handled here so an ancestor's Enter/Space shortcut (the compact Care
    // rail toggles the pet) does not win while the panel has focus.
    return CallbackShortcuts(
      bindings: <ShortcutActivator, VoidCallback>{
        const SingleActivator(LogicalKeyboardKey.enter): onPressed,
        const SingleActivator(LogicalKeyboardKey.space): onPressed,
      },
      child: Semantics(
        identifier: 'pet_tile_view_profile',
        button: true,
        label: semanticsLabel ?? tooltip,
        child: Tooltip(
          message: tooltip,
          excludeFromSemantics: true,
          child: Material(
            color: prune.withValues(alpha: _sheetAlpha),
            child: InkWell(
              onTap: onPressed,
              focusColor: prune.withValues(alpha: _focusAlpha),
              child: Align(
                alignment: Alignment.bottomCenter,
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: AppColorTokens.surface.withValues(
                        alpha: _discAlpha,
                      ),
                      shape: BoxShape.circle,
                    ),
                    child: const SizedBox.square(
                      dimension: _discSize,
                      child: Icon(
                        Icons.visibility_outlined,
                        size: _iconSize,
                        color: prune,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
