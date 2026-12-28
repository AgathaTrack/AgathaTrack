import 'package:flutter/material.dart';

import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// Repeat, schedule type and reminder, with times, end date and late care one
/// step away. Dates themselves move with **Change date**.
class EditScheduleFields extends StatelessWidget {
  const EditScheduleFields({
    super.key,
    required this.draft,
    required this.form,
    required this.showMore,
  });

  final HealthEntryFormState draft;
  final HealthEntryFormController form;
  final bool showMore;

  void _setType(RecurrenceAnchor type) {
    form.setRecurrenceAnchor(type);
    // Moving the later dates only exists on a fixed schedule.
    if (type == RecurrenceAnchor.fromCompletion &&
        draft.lateCompletionChoice == 'shift_following') {
      form.setLateCompletionChoice(null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final afterDone =
        draft.repeats &&
        draft.recurrenceAnchor == RecurrenceAnchor.fromCompletion;
    // One-time care is planned as a whole day unless it already has times.
    final offersTimes = draft.repeats || form.saved?.timesOfDay != null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Room for the floating label of the first field.
        const SizedBox(height: 4),
        HealthEntryFrequencySection(
          frequency: draft.frequency,
          frequencyInterval: draft.frequencyInterval,
          repeatEndDate: draft.repeatEndDate,
          controller: form,
          label: l.careRepeat,
          showRepeatEnd: false,
        ),
        if (draft.repeats) ...[
          const SizedBox(height: 16),
          ScheduleTypeField(
            value: draft.recurrenceAnchor,
            onChanged: _setType,
            afterDoneBlockedReason: !afterDone && draft.hasSeveralTimes
                ? l.careTimesNeedFixed
                : null,
          ),
        ],
        const SizedBox(height: 16),
        HealthEntryRemindField(
          remindDaysBefore: draft.remindDaysBefore,
          onChanged: form.setRemindDaysBefore,
        ),
        if (offersTimes)
          Semantics(
            identifier: 'edit_schedule_more',
            child: ExpansionTile(
              key: const Key('edit_schedule_more'),
              initiallyExpanded: showMore,
              maintainState: true,
              tilePadding: EdgeInsets.zero,
              childrenPadding: const EdgeInsets.only(bottom: 8),
              minTileHeight: 48,
              shape: const Border(),
              title: Text(
                l.careMoreSchedule,
                style: theme.textTheme.titleSmall,
              ),
              children: [
                HealthEntryScheduleTimesSection(
                  scheduleAtSpecificTimes: draft.scheduleAtSpecificTimes,
                  scheduleTimes: draft.scheduleTimes,
                  controller: form,
                  severalBlockedReason: afterDone ? l.careTimesNeedFixed : null,
                ),
                if (draft.repeats) ...[
                  const SizedBox(height: 16),
                  HealthEntryRepeatEndField(
                    repeatEndDate: draft.repeatEndDate,
                    onChanged: form.setRepeatEndDate,
                  ),
                  const SizedBox(height: 16),
                  LateCompletionChoiceField(
                    value: draft.lateCompletionChoice,
                    allowShift: !afterDone,
                    onChanged: form.setLateCompletionChoice,
                  ),
                ],
              ],
            ),
          ),
      ],
    );
  }
}
