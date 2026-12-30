import 'package:flutter/material.dart';
import 'package:pet_profile_app/core/widgets/collection_filter/collection_filter.dart';

import '../../../../../../l10n/app_localizations.dart';
import 'care_compact_filters.dart';

/// Opens the compact Care filter options. The sheet keeps its own copy of the
/// selections, so each toggle shows at once, and reports every change.
Future<void> showCareCompactFilterSheet({
  required BuildContext context,
  required List<CollectionFilterDimension> dimensions,
  required CollectionFilterSelections selections,
  required ValueChanged<CollectionFilterSelections> onSelectionsChanged,
  required VoidCallback onClearAll,
}) {
  var current = selections;
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (sheetContext) => StatefulBuilder(
      builder: (context, setSheetState) => CollectionFilterSheet(
        key: const Key('care_compact_filter_sheet'),
        dimensions: dimensions,
        selections: current,
        onSelectionsChanged: (next) {
          setSheetState(() => current = next);
          onSelectionsChanged(next);
        },
        showClearAll: careCompactRemovableChips(
          dimensions: dimensions,
          selections: current,
        ).isNotEmpty,
        onClearAll: () {
          final next = careCompactClearNonPetSelections(current);
          setSheetState(() => current = next);
          onSelectionsChanged(next);
          onClearAll();
        },
      ),
    ),
  );
}

/// The compact list's own Filter trigger. Rendered only when no selector is
/// mounted, so compact Care always has exactly one Filter control.
class CareCompactFilterTrigger extends StatelessWidget {
  const CareCompactFilterTrigger({
    super.key,
    required this.activeCount,
    required this.onOpen,
    this.alignment = Alignment.centerLeft,
  });

  final int activeCount;
  final VoidCallback onOpen;
  final AlignmentGeometry alignment;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final label = activeCount > 0
        ? l.collectionFiltersWithCount(activeCount)
        : l.orgPetsFiltersLabel;
    return Align(
      alignment: alignment,
      child: OutlinedButton.icon(
        key: const Key('care_compact_filter_trigger'),
        onPressed: onOpen,
        style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
        icon: const Icon(Icons.filter_list, size: 20),
        label: Text(label),
      ),
    );
  }
}

/// Visible, removable active selections with a clear action.
class CareCompactActiveFilters extends StatelessWidget {
  const CareCompactActiveFilters({
    super.key,
    required this.chips,
    required this.onRemove,
    required this.onClear,
  });

  final List<ActiveFilterChipSpec> chips;
  final ValueChanged<ActiveFilterChipSpec> onRemove;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    if (chips.isEmpty) return const SizedBox.shrink();
    final l = AppLocalizations.of(context)!;
    return Column(
      key: const Key('care_compact_active_filters'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ActiveFilterChipsRow(
          chips: chips,
          onRemove: onRemove,
          padding: const EdgeInsets.only(top: 8),
        ),
        TextButton(
          key: const Key('care_compact_clear_filters'),
          onPressed: onClear,
          style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
          child: Text(l.collectionFilterClearAll),
        ),
      ],
    );
  }
}
