import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/core/utils/calendar_date.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_care/pet_care.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';

import '../edit/care_edit_button.dart';
import '../edit/edit_schedule_editor.dart';

/// Schedule summary (spec §Schedule) — stat grid + prose; edit via header action.
class CareItemScheduleSection extends ConsumerWidget {
  const CareItemScheduleSection({
    super.key,
    required this.entry,
    required this.petName,
    required this.muted,
  });

  final HealthEntry entry;
  final String petName;
  final bool muted;

  String _frequencyStatValue(AppLocalizations l) {
    if (entry.frequency == HealthFrequency.once) {
      return l.doesNotRepeat;
    }
    final interval = entry.frequencyInterval;
    final period = healthEntryPeriodLabel(l, entry.frequency, interval);
    if (interval == 1) {
      return l.everyPeriod(period);
    }
    return l.everyNPeriods(interval, period);
  }

  String _reminderStatValue(AppLocalizations l) {
    final count = entry.remindDaysBefore;
    final dayLabel = count == 1 ? l.day : l.days;
    return '$count $dayLabel';
  }

  String _scheduleType(AppLocalizations l) {
    return switch (entry.recurrenceAnchor) {
      RecurrenceAnchor.fromCompletion => l.recurrenceFromCompletion,
      RecurrenceAnchor.fromDueDate => l.recurrenceFromDueDate,
    };
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final textColor = muted ? colorScheme.onSurfaceVariant : null;
    final canEdit = entry.permissions.canManage && !muted && !entry.isCompleted;

    return CareItemModule(
      key: const Key('care_item_schedule_section'),
      semanticLabel: l.careItemScheduleTitle,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          CareItemSectionHeader(
            title: l.careItemScheduleTitle,
            icon: Icons.event_repeat_outlined,
            trailing: canEdit
                ? CareEditButton(
                    identifier: 'care_edit_schedule',
                    label: l.careEditSchedule,
                    onPressed: () => editCareSchedule(
                      context,
                      ref,
                      entry: entry,
                      petName: petName,
                    ),
                  )
                : null,
          ),
          const SizedBox(height: 12),
          CareItemStatRow(
            cells: [
              CareItemStatCellData(
                label: l.careRepeat,
                value: _frequencyStatValue(l),
                icon: Icons.repeat,
              ),
              // One-time care has no schedule type.
              if (entry.frequency != HealthFrequency.once)
                CareItemStatCellData(
                  label: l.careScheduleType,
                  value: _scheduleType(l),
                  icon: Icons.sync_alt,
                ),
              CareItemStatCellData(
                label: l.reminderDaysBefore,
                value: _reminderStatValue(l),
                icon: Icons.notifications_outlined,
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (entry.nextDueDate != null) ...[
            Text(
              '${l.nextOccurrence}: ${formatHealthEntryCalendarDate(entry.nextDueDate!)}',
              style: theme.textTheme.bodyMedium?.copyWith(color: textColor),
            ),
            if (!muted)
              _ScheduleAbsenceHint(
                entryId: entry.id,
                nextDueWire: toCalendarDateString(entry.nextDueDate!),
              ),
          ] else if (!muted)
            _ScheduleAbsenceHint(entryId: entry.id, nextDueWire: null),
        ],
      ),
    );
  }
}

class _ScheduleAbsenceHint extends ConsumerWidget {
  const _ScheduleAbsenceHint({
    required this.entryId,
    required this.nextDueWire,
  });

  final String entryId;
  final String? nextDueWire;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final line = ref
        .watch(careItemAbsenceContextProvider(entryId))
        .maybeWhen(
          data: (model) {
            for (final slice in model.absences) {
              if (!slice.affected || !slice.needsAttention) continue;
              final conflict = nextDueWire ?? primaryAbsenceConflictDate(slice);
              if (conflict == null) continue;
              if (!absenceSliceConflictsOnDate(slice, conflict)) continue;
              final parsed = parseCalendarDate(conflict);
              if (parsed == null) continue;
              return l.careItemOccurrenceDuringAbsence(
                formatCalendarDateDisplay(parsed),
              );
            }
            return null;
          },
          orElse: () => null,
        );
    if (line == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Text(
        line,
        key: const Key('care_item_schedule_absence_hint'),
        style: theme.textTheme.bodySmall?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }
}
