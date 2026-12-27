import 'package:flutter/material.dart';

import '../../../../../core/utils/calendar_date.dart';
import '../../../../../l10n/app_localizations.dart';
import '../../../../care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import '../care_agenda/care_coordination_banner.dart';
import '../care_surface/care_collection_inset_list.dart';
import '../care_surface/care_surface_tokens.dart';

typedef CareListCardBuilder =
    Widget Function(HealthEntry entry, {required bool todaySection});

/// Content rows for Today and Upcoming, without their section headings: the
/// headings sit on the canvas above each group (D-CIE-068). [upcoming] is empty
/// while collapsed.
typedef CareListInsetSections = ({
  List<CareCollectionInsetItem> today,
  List<CareCollectionInsetItem> upcoming,
});

/// Builds the Today and Upcoming inset items for [CareListCollection].
CareListInsetSections buildCareListInsetSections({
  required BuildContext context,
  required CareListPartition<HealthEntry> partition,
  required CareListCardBuilder cardBuilder,
  required bool upcomingExpanded,
  Map<String, String>? petNames,
  void Function(String petId)? onOpenPet,
  Duration elapsed = Duration.zero,
}) => (
  today: _todayItems(context, partition.today, cardBuilder),
  upcoming: upcomingExpanded
      ? _upcomingItems(
          entries: partition.upcoming,
          cardBuilder: cardBuilder,
          petNames: petNames,
          onOpenPet: onOpenPet,
          elapsed: elapsed,
        )
      : const [],
);

List<CareCollectionInsetItem> _todayItems(
  BuildContext context,
  List<HealthEntry> entries,
  CareListCardBuilder cardBuilder,
) {
  if (entries.isEmpty) {
    return [
      CareCollectionInsetItem(
        child: _CareListLine(
          key: const Key('care_list_nothing_today'),
          text: AppLocalizations.of(context)!.careAgendaNothingDueToday,
        ),
      ),
    ];
  }
  return [
    for (final (index, entry) in entries.indexed)
      CareCollectionInsetItem(
        showDividerBefore: index > 0,
        child: cardBuilder(entry, todaySection: true),
      ),
  ];
}

List<CareCollectionInsetItem> _upcomingItems({
  required List<HealthEntry> entries,
  required CareListCardBuilder cardBuilder,
  required Map<String, String>? petNames,
  required void Function(String petId)? onOpenPet,
  required Duration elapsed,
}) {
  final items = <CareCollectionInsetItem>[];

  void add(Widget child) => items.add(
    CareCollectionInsetItem(showDividerBefore: items.isNotEmpty, child: child),
  );

  final multiPet = petNames != null && petNames.length > 1 && onOpenPet != null;
  final rows = <CareAgendaRow<HealthEntry>>[];
  for (final entry in entries) {
    final row = careListUpcomingRow(entry, entry.schedule!, elapsed: elapsed);
    if (row != null) rows.add(row);
  }
  for (final group in groupAgendaRowsByDueDate(rows)) {
    if (showSameDayDateHeader(group)) {
      add(
        _CareListDateHeader(
          key: Key('care_list_date_${group.dateKey}'),
          text: formatCalendarDateDisplay(group.date),
          semanticsIdentifier: 'care_list_date_${group.dateKey}',
        ),
      );
    }
    if (multiPet && showCoordinationBanner(group, (entry) => entry.petId)) {
      final ids = coordinationPetIds(group, (entry) => entry.petId);
      final names = {
        for (final id in ids)
          if (petNames.containsKey(id)) id: petNames[id]!,
      };
      if (names.length >= 2) {
        add(
          CareCoordinationBanner(
            date: group.date,
            dateKey: group.dateKey,
            petNames: names,
            onOpenPet: onOpenPet,
          ),
        );
      }
    }
    for (final row in group.rows) {
      add(cardBuilder(row.item, todaySection: false));
    }
  }
  return items;
}

class _CareListDateHeader extends StatelessWidget {
  const _CareListDateHeader({
    super.key,
    required this.text,
    required this.semanticsIdentifier,
  });

  final String text;
  final String semanticsIdentifier;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      header: true,
      identifier: semanticsIdentifier,
      child: Padding(
        padding: CareSurfaceTokens.collectionHeaderPadding,
        child: Text(
          text,
          style: theme.textTheme.labelLarge?.copyWith(
            fontWeight: FontWeight.w600,
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
      ),
    );
  }
}

class _CareListLine extends StatelessWidget {
  const _CareListLine({super.key, required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: CareSurfaceTokens.collectionInsetRowPadding,
      child: Text(
        text,
        style: theme.textTheme.bodyMedium?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }
}
