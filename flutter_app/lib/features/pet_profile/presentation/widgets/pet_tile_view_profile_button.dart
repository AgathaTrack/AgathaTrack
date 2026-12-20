import 'package:flutter/material.dart';

/// Small eye pill on a [UnifiedPetTile] photo; 48×48 hit target, compact visuals.
class PetTileViewProfileButton extends StatelessWidget {
  const PetTileViewProfileButton({
    super.key,
    required this.onPressed,
    required this.tooltip,
  });

  final VoidCallback onPressed;
  final String tooltip;

  static const double _visualSize = 28;
  static const double _iconSize = 16;
  static const double _hitSize = 48;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      identifier: 'pet_tile_view_profile',
      button: true,
      label: tooltip,
      child: Tooltip(
        message: tooltip,
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: onPressed,
            customBorder: const StadiumBorder(),
            child: const SizedBox(
              width: _hitSize,
              height: _hitSize,
              child: Center(child: _PillVisual()),
            ),
          ),
        ),
      ),
    );
  }
}

class _PillVisual extends StatelessWidget {
  const _PillVisual();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final surface = theme.colorScheme.surface;
    final border = theme.colorScheme.outlineVariant;

    return DecoratedBox(
      decoration: BoxDecoration(
        color: surface.withValues(alpha: 0.94),
        borderRadius: BorderRadius.circular(
          PetTileViewProfileButton._visualSize / 2,
        ),
        border: Border.all(color: border.withValues(alpha: 0.55)),
        boxShadow: [
          BoxShadow(
            color: theme.colorScheme.shadow.withValues(alpha: 0.12),
            blurRadius: 4,
            offset: const Offset(0, 1),
          ),
        ],
      ),
      child: SizedBox(
        width: PetTileViewProfileButton._visualSize,
        height: PetTileViewProfileButton._visualSize,
        child: Icon(
          Icons.visibility_outlined,
          size: PetTileViewProfileButton._iconSize,
          color: theme.colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }
}
