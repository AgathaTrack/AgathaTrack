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
///
/// It pops with `true` only when a Done succeeds; any other close returns
/// null, so the calendar can clear a failure snackbar whose retry the sheet
/// can no longer serve.
class CareCalendarDaySheet extends StatelessWidget {
  const CareCalendarDaySheet({
    super.key,
    required this.date,
    required this.rows,
    required this.returnContext,
    this.fallbackPetId,
    this.asOfByPetId = const {},
  });

  final String date;
  final List<({String petId, String petName, CareCalendarItem item})> rows;
  final String? fallbackPetId;

  /// The calendar's own context. It stays mounted while the sheet is open and
  /// after it closes, so a Done that redirects can still navigate.
  final BuildContext returnContext;

  /// Each pet's as-of calendar day (the calendar response's `as_of.date`), used
  /// for the same "omit the date when it is today" rule as the agenda. A pet
  /// without one shows the date.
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
                    today: asOfByPetId[row.petId],
                    returnContext: returnContext,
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
    required this.returnContext,
    this.fallbackPetId,
  });

  final ({String petId, String petName, CareCalendarItem item}) row;

  /// The pet's as-of day; the date is omitted from the status when it is
  /// today. Null when the pet has no as-of day, so the date is shown.
  final DateTime? today;

  /// See [CareCalendarDaySheet.returnContext].
  final BuildContext returnContext;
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
    // The API always sends a date; the parse fallback only guards bad input.
    final date = parseCalendarDate(item.scheduledDate) ?? _today();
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
    // An unknown cadence is left out rather than shown as "Does not repeat".
    final frequency = healthFrequencyFromWire(recurrence?.frequency);
    final subtitle = [
      if (row.petName.isNotEmpty) row.petName,
      careFamilyLabel(l, family),
      if (recurrence != null && frequency != null)
        formatRecurrenceSummaryFor(
          l,
          frequency: frequency,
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

  /// Done goes through the same completion flow as the agenda, with the same
  /// decision (`decideDone`). A decision that opens another screen closes the
  /// sheet first and runs from [returnContext]. Otherwise the sheet stays open
  /// until a Done succeeds, so a failed Done keeps its retry context.
  Future<void> _done(
    BuildContext context,
    WidgetRef ref,
    CareItemSchedule schedule,
    OpenOccurrence occurrence,
  ) async {
    final flow = ref.read(careCompletionFlowProvider);
    final decision = decideDone(schedule, occurrence: occurrence);
    final redirects =
        decision is DoneOpensCareItem || decision is DoneOpensOccurrence;
    if (redirects) Navigator.of(context).pop();
    await flow.done(
      redirects ? returnContext : context,
      schedule: schedule,
      occurrence: occurrence,
      source: CareCommandSource.careCalendar,
      // Reload runs for every outcome, so the calendar stays current.
      onChanged: () async {
        await ref.read(careDataChangedProvider)();
        ref.invalidate(careCalendarMultiPetProvider);
      },
      onSucceeded: () async {
        if (context.mounted) Navigator.of(context).pop(true);
      },
      ref: ref,
    );
  }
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
