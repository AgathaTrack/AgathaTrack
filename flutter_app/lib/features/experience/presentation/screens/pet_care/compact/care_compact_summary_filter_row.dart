import 'package:flutter/material.dart';

import 'care_compact_filter_controls.dart';

/// Attention summary beside or above the list Filter control.
class CareCompactSummaryFilterRow extends StatelessWidget {
  const CareCompactSummaryFilterRow({
    super.key,
    required this.summary,
    required this.filterActiveCount,
    required this.onOpenFilter,
  });

  final String summary;
  final int filterActiveCount;
  final VoidCallback onOpenFilter;

  static const _stackViewportWidth = 360.0;
  static const _stackTextScaleAt14 = 18.0;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final textScale = MediaQuery.textScalerOf(context).scale(14);
    final stackVertically =
        viewportWidth < _stackViewportWidth || textScale > _stackTextScaleAt14;

    final summaryText = Semantics(
      container: true,
      label: summary,
      child: Text(
        summary,
        style: theme.textTheme.bodyLarge?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
        ),
      ),
    );

    final filter = CareCompactFilterTrigger(
      activeCount: filterActiveCount,
      onOpen: onOpenFilter,
      alignment: Alignment.centerRight,
    );

    if (stackVertically) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [summaryText, const SizedBox(height: 8), filter],
      );
    }

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(child: summaryText),
        const SizedBox(width: 8),
        filter,
      ],
    );
  }
}
