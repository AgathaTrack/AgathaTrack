import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_care/pet_care.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// Shown to the owner when a pause is over but resuming would close the care
/// (CARE-SCHEDULE-MANAGEMENT-R-014). It goes away once the item is no longer held.
class CareItemResumeHeldPrompt extends StatelessWidget {
  const CareItemResumeHeldPrompt({
    super.key,
    required this.entry,
    required this.onChangeEndDate,
    required this.onCloseCare,
  });

  final HealthEntry entry;
  final VoidCallback onChangeEndDate;
  final VoidCallback onCloseCare;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final format = DateFormat.yMMMd(
      Localizations.localeOf(context).toLanguageTag(),
    );
    final until = entry.schedule?.pausedUntil;
    final end = entry.repeatEndDate;

    return Semantics(
      identifier: 'care_item_resume_held_prompt',
      container: true,
      child: Container(
        key: const Key('care_item_resume_held_prompt'),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(CareSurfaceTokens.actionRadius),
          border: Border.all(color: CareSurfaceTokens.moduleBorder()),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              l.careResumeHeldTitle,
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            if (until != null && end != null) ...[
              const SizedBox(height: 4),
              Text(
                l.careResumeHeldBody(format.format(until), format.format(end)),
                style: theme.textTheme.bodyMedium,
              ),
            ],
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton(
                  key: const Key('care_item_resume_held_change_end'),
                  onPressed: onChangeEndDate,
                  child: Text(l.careResumeHeldChangeEnd),
                ),
                OutlinedButton(
                  key: const Key('care_item_resume_held_close'),
                  onPressed: onCloseCare,
                  child: Text(l.careCloseCareButton),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
