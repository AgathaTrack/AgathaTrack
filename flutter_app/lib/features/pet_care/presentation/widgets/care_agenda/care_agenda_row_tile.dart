import 'package:flutter/material.dart';

import '../../../../../l10n/app_localizations.dart';
import '../../../../care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import '../../../../pet_profile/pet_profile.dart';
import '../care_surface/care_action_row.dart';

/// Status words and chips for one agenda row (D-CIE-024, §18.6.3).
String careAgendaStatusText(
  CareAgendaRow<HealthEntry> row,
  AppLocalizations l, {
  required String Function(DateTime date) formatDate,
}) {
  if (row.section == CareAgendaSection.doneToday) {
    return l.careDoneAt(row.schedule.lastDone?.time ?? '');
  }
  if (row.isStack) return l.careStackCount(row.stackCount);
  final occ = row.occurrence;
  if (occ == null) return '';
  return careOccurrenceStatusText(
    l,
    status: row.status,
    date: occ.date,
    time: occ.time,
    today: row.schedule.asOf.date,
    formatDate: formatDate,
  );
}

/// Status words for one occurrence: "Overdue · 29 Nov 26 · 09:00". Shared by
/// the agenda rows and the calendar day sheet so both read the same.
String careOccurrenceStatusText(
  AppLocalizations l, {
  required CareOccurrenceStatus? status,
  required DateTime? date,
  String? time,
  required DateTime? today,
  required String Function(DateTime date) formatDate,
}) {
  final word = switch (status) {
    CareOccurrenceStatus.overdue ||
    CareOccurrenceStatus.notRecorded => l.urgencyOverdue,
    CareOccurrenceStatus.due => l.careStatusDue,
    _ => l.careStatusComingUp,
  };
  // Without a known as-of day the date is always shown, never guessed.
  final isToday = date != null && today != null && date == today;
  // An unknown date is left out, never guessed.
  final when = [
    if (date != null && !isToday) formatDate(date),
    ?time,
  ].join(' · ');
  return when.isEmpty ? word : '$word · $when';
}

/// The subtitle line on every care row, e.g. "Buddy · Medication · Every Day".
/// The agenda row and the calendar day sheet both build it here.
String careRowSubtitle(
  AppLocalizations l, {
  required CareFamily family,
  String? petName,
  String? cadence,
}) => [?petName, careFamilyLabel(l, family), ?cadence].join(' · ');

HealthEntryStatusTreatment careAgendaStatusTreatment(
  CareAgendaRow<HealthEntry> row,
  ColorScheme colorScheme,
) {
  if (row.section == CareAgendaSection.doneToday) {
    return completedStatusTreatment();
  }
  if (row.isStack) return overdueStatusTreatment(colorScheme);
  return careOccurrenceStatusTreatment(row.status, colorScheme);
}

/// Pill treatment for one occurrence status (shared with the day sheet).
HealthEntryStatusTreatment careOccurrenceStatusTreatment(
  CareOccurrenceStatus? status,
  ColorScheme colorScheme,
) {
  return switch (status) {
    CareOccurrenceStatus.overdue ||
    CareOccurrenceStatus.notRecorded => overdueStatusTreatment(colorScheme),
    CareOccurrenceStatus.due => dueTodayStatusTreatment(),
    _ => comingUpStatusTreatment(colorScheme),
  };
}

/// One agenda row (R3): the row opens the care item and carries one trailing
/// Done (§18.6.3, D-CIE-026).
class CareAgendaRowTile extends StatelessWidget {
  const CareAgendaRowTile({
    super.key,
    required this.row,
    required this.onOpen,
    this.onDone,
    this.petName,
    this.inset = true,
  });

  final CareAgendaRow<HealthEntry> row;

  /// Opens the Care Item view.
  final VoidCallback onOpen;

  /// Done (§18.6.1); null hides the tick (done-today rows).
  final VoidCallback? onDone;

  /// Shown on the dashboard (all pets) only.
  final String? petName;
  final bool inset;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final colorScheme = Theme.of(context).colorScheme;
    final entry = row.item;
    final status = careAgendaStatusText(
      row,
      l,
      formatDate: formatHealthEntryStatusDate,
    );
    final family = entry.careFamily ?? inferCareFamily(entry);
    final subtitle = careRowSubtitle(
      l,
      family: family,
      petName: petName,
      cadence: formatRecurrenceSummary(l, entry),
    );
    final label = [?petName, entry.name, status].join(', ');
    final done = row.section == CareAgendaSection.doneToday ? null : onDone;

    return CareActionRow(
      key: row.isStack
          ? Key('care_agenda_stack_${entry.id}')
          : Key('pet_care_action_${entry.id}'),
      rowSemanticsIdentifier: row.isStack
          ? 'care_agenda_stack_${entry.id}'
          : 'care_agenda_row_${entry.id}',
      inset: inset,
      title: entry.name,
      subtitle: subtitle,
      statusLabel: status,
      statusTreatment: careAgendaStatusTreatment(row, colorScheme),
      semanticLabel: '$label. ${l.careRowOpensItem}',
      leading: CareFamilyIcon.forEntry(entry),
      onPressed: done,
      markDoneKey: Key('pet_care_action_done_${entry.id}'),
      markDoneSemanticLabel: l.careMarkDoneLabel(entry.name),
      markDoneSemanticsIdentifier: 'pet_care_action_done_${entry.id}',
      onTap: onOpen,
    );
  }
}
