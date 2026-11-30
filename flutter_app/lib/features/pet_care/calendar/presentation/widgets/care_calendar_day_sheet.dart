import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/core/utils/calendar_date.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_agenda/care_agenda_row_tile.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_surface/care_action_row.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_surface/care_collection_inset_list.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import '../../domain/entities/care_calendar.dart';
import '../care_calendar_multi_pet_loader.dart';

/// Day sheet for a multi-item calendar day (D-CAL-011). Rows are the agenda's
/// own row skin ([CareActionRow] + the shared status text and treatment), so
/// a change to the agenda row changes the day sheet too.
class CareCalendarDaySheet extends StatelessWidget {
  const CareCalendarDaySheet({
    super.key,
    required this.date,
    required this.rows,
    this.fallbackPetId,
    this.asOfByPetId = const {},
  });

  final String date;
  final List<({String petId, String petName, CareCalendarItem item})> rows;
  final String? fallbackPetId;

  /// Each pet's as-of calendar day (the calendar response's `as_of.date`), used
  /// for the same "omit the date when it is today" rule as the agenda.
  final Map<String, DateTime> asOfByPetId;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return SafeArea(
      child: ListView(
        shrinkWrap: true,
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: Text(l.careCalendarDaySheetTitle(date)),
          ),
          CareCollectionInsetList(
            children: [
              for (final row in rows)
                CareCollectionInsetItem(
                  child: CareCalendarDayRow(
                    row: row,
                    fallbackPetId: fallbackPetId,
                    today: asOfByPetId[row.petId] ?? _today(),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// One day-sheet row: the agenda row skin, fed from the calendar item.
class CareCalendarDayRow extends ConsumerWidget {
  const CareCalendarDayRow({
    super.key,
    required this.row,
    required this.today,
    this.fallbackPetId,
  });

  final ({String petId, String petName, CareCalendarItem item}) row;

  /// The pet's as-of day; the date is omitted from the status when it is today.
  final DateTime today;
  final String? fallbackPetId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final colorScheme = Theme.of(context).colorScheme;
    final item = row.item;
    final entry = _entryFor(
      ref.watch(healthEntriesNotifierProvider).valueOrNull,
      item.healthEntryId,
    );
    final family =
        CareFamilyWire.fromWire(item.careFamily) ??
        (entry == null ? CareFamily.other : inferCareFamily(entry));
    final date = parseCalendarDate(item.scheduledDate) ?? today;
    final status = careOccurrenceStatusFromApi(item.displayStatus);
    final statusLabel = careOccurrenceStatusText(
      l,
      status: status,
      date: date,
      time: item.scheduledTime,
      today: today,
      formatDate: formatHealthEntryStatusDate,
    );
    final recurrence = item.recurrence;
    final subtitle = [
      if (row.petName.isNotEmpty) row.petName,
      careFamilyLabel(l, family),
      if (recurrence != null)
        formatRecurrenceSummaryFor(
          l,
          frequency: _frequencyFromWire(recurrence.frequency),
          interval: recurrence.interval,
          repeatEndDate: recurrence.repeatEndDate,
        ),
    ].join(' · ');
    final label = [
      if (row.petName.isNotEmpty) row.petName,
      item.name,
      statusLabel,
    ].join(', ');

    final occurrenceId = item.occurrenceId;
    // Projected rows have no tap target, so they must not claim to open.
    final semanticLabel = occurrenceId == null
        ? label
        : '$label. ${l.careRowOpensItem}';
    final occurrence = occurrenceId == null
        ? null
        : OpenOccurrence(
            id: occurrenceId,
            date: date,
            time: item.scheduledTime,
            status: status,
            origin: CareOccurrenceOrigin.schedule,
          );
    final schedule = entry?.schedule;
    final onDone = occurrence != null && schedule != null
        ? () => _done(context, ref, schedule, occurrence)
        : null;

    return CareActionRow(
      key: Key('care_calendar_day_row_${item.healthEntryId}'),
      rowSemanticsIdentifier: 'care_calendar_day_row_${item.healthEntryId}',
      inset: true,
      title: item.name,
      subtitle: subtitle,
      statusLabel: statusLabel,
      statusTreatment: careOccurrenceStatusTreatment(status, colorScheme),
      semanticLabel: semanticLabel,
      leading: CareFamilyIcon(family: family),
      onPressed: onDone,
      markDoneKey: Key('care_calendar_day_done_${item.healthEntryId}'),
      markDoneSemanticLabel: l.careMarkDoneLabel(item.name),
      markDoneSemanticsIdentifier:
          'care_calendar_day_done_${item.healthEntryId}',
      onTap: occurrenceId == null ? null : () => _open(context, occurrenceId),
    );
  }

  /// Opens the Care date, closing the sheet first (existing behaviour).
  void _open(BuildContext context, String occurrenceId) {
    Navigator.of(context).pop();
    openOccurrenceScreen(
      context,
      petId: fallbackPetId ?? row.petId,
      entryId: row.item.healthEntryId,
      occurrenceId: occurrenceId,
      source: 'care_calendar',
    );
  }

  /// Done goes through the same completion flow as the agenda. The calendar
  /// reloads after any outcome; the sheet closes on success only, since its
  /// rows are a snapshot that is stale once the occurrence is done.
  Future<void> _done(
    BuildContext context,
    WidgetRef ref,
    CareItemSchedule schedule,
    OpenOccurrence occurrence,
  ) {
    return ref
        .read(careCompletionFlowProvider)
        .done(
          context,
          schedule: schedule,
          occurrence: occurrence,
          source: CareCommandSource.careCalendar,
          // Reload runs for every outcome; the sheet closes only on success,
          // so a failed Done keeps the sheet and its retry context.
          onChanged: () async {
            await ref.read(careDataChangedProvider)();
            ref.invalidate(careCalendarMultiPetProvider);
          },
          onSucceeded: () async {
            if (context.mounted) Navigator.of(context).maybePop();
          },
          ref: ref,
        );
  }
}

HealthFrequency _frequencyFromWire(String wire) {
  return HealthFrequency.values.firstWhere(
    (f) => f.name == wire,
    orElse: () => HealthFrequency.once,
  );
}

HealthEntry? _entryFor(List<HealthEntry>? entries, String healthEntryId) {
  if (entries == null) return null;
  for (final entry in entries) {
    if (entry.id == healthEntryId) return entry;
  }
  return null;
}

DateTime _today() {
  final now = DateTime.now();
  return DateTime(now.year, now.month, now.day);
}
