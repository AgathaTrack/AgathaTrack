import 'package:flutter/material.dart';

import 'care_compact_filter_controls.dart';

/// Attention summary beside or above the list Filter control.
class CareCompactSummaryFilterRow extends StatelessWidget {
  const CareCompactSummaryFilterRow({
    super.key,
    required this.summary,
    required this.filterActiveCount,
    required this.onOpenFilter,
    this.showFilter = true,
  });

  final String summary;
  final int filterActiveCount;
  final VoidCallback onOpenFilter;

  /// False when only the summary is shown (list layout without a selector Filter).
  final bool showFilter;

  static const _stackViewportWidth = 360.0;
  static const _stackTextScaleAt14 = 18.0;

  /// Narrow screens and large text give Filter a line of its own.
  static bool stacksFilter(BuildContext context) =>
      MediaQuery.sizeOf(context).width < _stackViewportWidth ||
      MediaQuery.textScalerOf(context).scale(14) > _stackTextScaleAt14;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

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

    if (!showFilter) return summaryText;

    final filter = CareCompactFilterTrigger(
      activeCount: filterActiveCount,
      onOpen: onOpenFilter,
      alignment: Alignment.centerRight,
    );

    if (stacksFilter(context)) {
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
