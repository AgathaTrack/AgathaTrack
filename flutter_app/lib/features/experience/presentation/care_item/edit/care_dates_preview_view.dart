import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// The dates before and after a change, its warnings, and whether it closes the
/// care. Announced when it changes.
class CareDatesPreviewView extends StatelessWidget {
  const CareDatesPreviewView({
    super.key,
    required this.preview,
    this.emptyText,
  });

  final CareDatesPreview preview;

  /// Explains why there are no dates, when more is known than that.
  final String? emptyText;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final warnings = rescheduleWarningMessages(l, preview.warnings);

    return Semantics(
      container: true,
      liveRegion: true,
      child: Column(
        key: const Key('care_dates_preview'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (preview.closesCare)
            CareSheetNotice(
              key: const Key('date_move_closes_care'),
              isError: true,
              text: preview.blocked
                  ? l.careClosesOwnerOnly
                  : l.careMoveClosesNow,
            )
          else ...[
            Text(l.careMoveNextDates, style: theme.textTheme.titleSmall),
            const SizedBox(height: 4),
            if (preview.dates.isEmpty)
              Text(
                emptyText ?? l.careMoveNoDates,
                style: theme.textTheme.bodyMedium,
              ),
            for (final date in preview.dates)
              Text(
                _line(l, date, preview.dates),
                style: theme.textTheme.bodyLarge,
              ),
          ],
          if (preview.datesDiffer && preview.previousDates.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              l.careMoveBefore(
                preview.previousDates
                    .map((d) => _line(l, d, preview.previousDates))
                    .join(' · '),
              ),
              key: const Key('date_move_before'),
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ],
          for (final warning in warnings) ...[
            const SizedBox(height: 8),
            CareSheetNotice(text: warning),
          ],
        ],
      ),
    );
  }

  String _line(
    AppLocalizations l,
    PreviewedDate date,
    List<PreviewedDate> all,
  ) {
    final day = DateFormat.yMMMEd(l.localeName).format(date.date);
    if (date.estimated) {
      return l.careMoveEstimated(
        day,
        DateFormat.MMMd(l.localeName).format(all.first.date),
      );
    }
    return date.times.isEmpty ? day : '$day, ${date.times.join(', ')}';
  }
}
