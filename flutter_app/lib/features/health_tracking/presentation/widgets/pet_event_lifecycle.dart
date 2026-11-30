import 'package:flutter/material.dart';

import '../../../../l10n/app_localizations.dart';
import '../../domain/entities/health_entry.dart';
import '../../domain/entities/health_history_entry.dart';
import '../../domain/health_entry_series_closed.dart';
import 'health_entry_form/health_entry_frequency_labels.dart';

export '../../domain/health_entry_series_closed.dart'
    show isHealthEntrySeriesClosedAt;

/// Whether the event series is closed (W15 close or one-time completed).
bool isHealthEntrySeriesClosed(HealthEntry entry) {
  return isHealthEntrySeriesClosedAt(entry, DateTime.now());
}

/// Whether closing the event will also close associated occurrences.
///
/// [openOccurrenceCount] is null while open occurrences are still loading.
bool closeEventWillCloseOccurrences(
  HealthEntry entry,
  int? openOccurrenceCount,
) {
  if (isHealthEntrySeriesClosed(entry)) return false;
  if (openOccurrenceCount == null) return true;
  if (openOccurrenceCount > 0) return true;
  return entry.frequency != HealthFrequency.once;
}

String healthEntryEditRoute(HealthEntry entry, String petId) {
  return '/pet/$petId/events/${entry.id}/edit';
}

String formatRecurrenceSummary(AppLocalizations l, HealthEntry entry) {
  return formatRecurrenceSummaryFor(
    l,
    frequency: entry.frequency,
    interval: entry.frequencyInterval,
    repeatEndDate: entry.repeatEndDate,
  );
}

/// The cadence line ("Every Day") for any surface that holds the cadence
/// without the full [HealthEntry] (e.g. the calendar day sheet).
String formatRecurrenceSummaryFor(
  AppLocalizations l, {
  required HealthFrequency frequency,
  required int interval,
  DateTime? repeatEndDate,
}) {
  if (frequency == HealthFrequency.once) {
    return l.doesNotRepeat;
  }
  final period = healthEntryPeriodLabel(l, frequency, interval);
  if (interval == 1) {
    return l.everyPeriod(period);
  }
  if (repeatEndDate != null) {
    return l.recurrenceRepeatsEveryUntil(
      interval,
      period,
      formatHealthEntryCalendarDate(repeatEndDate),
    );
  }
  return l.everyNPeriods(interval, period);
}

String formatRemindSummary(AppLocalizations l, HealthEntry entry) {
  final count = entry.remindDaysBefore;
  final dayLabel = count == 1 ? l.day : l.days;
  return l.remindedDaysBefore(count, dayLabel);
}

IconData healthEntryTypeIcon(HealthEntryType type) {
  switch (type) {
    case HealthEntryType.medication:
      return Icons.medication;
    case HealthEntryType.preventive:
      return Icons.shield;
    case HealthEntryType.vetVisit:
      return Icons.local_hospital;
    case HealthEntryType.other:
      return Icons.more_horiz;
  }
}

/// History rows sorted by due date (or marked date) descending.
List<HealthHistoryEntry> sortedHistoryDesc(List<HealthHistoryEntry> history) {
  final copy = List<HealthHistoryEntry>.from(history);
  copy.sort((a, b) {
    final ad = a.dueDate ?? a.markedAt;
    final bd = b.dueDate ?? b.markedAt;
    return bd.compareTo(ad);
  });
  return copy;
}

/// Last completed (non-skipped) history row, if any.
HealthHistoryEntry? lastCompletedHistory(List<HealthHistoryEntry> history) {
  final completed = history.where((h) => h.isCompleted).toList()
    ..sort((a, b) {
      final ad = a.dueDate ?? a.markedAt;
      final bd = b.dueDate ?? b.markedAt;
      return bd.compareTo(ad);
    });
  return completed.isEmpty ? null : completed.first;
}
