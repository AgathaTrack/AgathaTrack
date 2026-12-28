import 'package:flutter/material.dart';

import '../../../../core/theme/app_color_tokens.dart';

/// Prune peek on the right quarter of a selected [UnifiedPetTile]; opens profile.
class PetTileViewProfileButton extends StatelessWidget {
  const PetTileViewProfileButton({
    super.key,
    required this.onPressed,
    required this.tooltip,
  });

  final VoidCallback onPressed;
  final String tooltip;

  /// Sheet fill: 70% transparent prune (`petCarePrimary` at 30% opacity).
  static const double _sheetAlpha = 0.3;

  @override
  Widget build(BuildContext context) {
    final prune = AppColorTokens.petCarePrimary;
    return Semantics(
      identifier: 'pet_tile_view_profile',
      button: true,
      label: tooltip,
      child: Tooltip(
        message: tooltip,
        child: Material(
          color: prune.withValues(alpha: _sheetAlpha),
          child: InkWell(
            onTap: onPressed,
            child: Center(
              child: Icon(
                Icons.visibility_outlined,
                color: prune,
                semanticLabel: tooltip,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
