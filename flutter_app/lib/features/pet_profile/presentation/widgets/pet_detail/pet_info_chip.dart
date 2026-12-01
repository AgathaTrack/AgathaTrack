import 'package:flutter/material.dart';

import '../../../../../core/theme/app_color_tokens.dart';

/// A small rounded chip showing an [IconData] and a text [label].
class PetInfoChip extends StatelessWidget {
  const PetInfoChip({super.key, required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    final textStyle = Theme.of(context).textTheme.labelMedium?.copyWith(
      color: AppColorTokens.profileFactChipInk,
      fontWeight: FontWeight.w500,
    );
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: AppColorTokens.profileFactChipSurface,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 16, color: AppColorTokens.profileFactChipInk),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              maxLines: 1,
              style: textStyle,
            ),
          ),
        ],
      ),
    );
  }
}

/// A small rounded chip showing an arbitrary [iconWidget] and a text [label].
class PetInfoChipWidget extends StatelessWidget {
  const PetInfoChipWidget({
    super.key,
    required this.iconWidget,
    required this.label,
  });

  final Widget iconWidget;
  final String label;

  @override
  Widget build(BuildContext context) {
    final textStyle = Theme.of(context).textTheme.labelMedium?.copyWith(
      color: AppColorTokens.profileFactChipInk,
      fontWeight: FontWeight.w500,
    );
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: AppColorTokens.profileFactChipSurface,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          iconWidget,
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              maxLines: 1,
              style: textStyle,
            ),
          ),
        ],
      ),
    );
  }
}
