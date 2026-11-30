import 'package:flutter/material.dart';

import '../../../../../l10n/app_localizations.dart';
import '../../../../../core/theme/app_color_tokens.dart';
import '../../../../care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import '../../../../pet_profile/pet_profile.dart';
import '../../../../../core/widgets/care_mark_done_button.dart';
import '../care_agenda/care_agenda_row_tile.dart';

/// Compact care card for global All care (CARE-ITEM-R-024, CARE-ITEM-R-027).
///
/// Line 1: name, then the last date and time the item was due. Red when missed.
/// Line 2: subtitle, then the missed count when two or more are open.
class CareListTodayCard extends StatelessWidget {
  const CareListTodayCard({
    super.key,
    required this.entry,
    required this.content,
    required this.onOpen,
    required this.onDone,
    this.petName,
  });

  final HealthEntry entry;
  final CareListTodayContent content;
  final VoidCallback onOpen;
  final VoidCallback? onDone;
  final String? petName;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final family = entry.careFamily ?? inferCareFamily(entry);
    final subtitle = [
      ?petName,
      careFamilyLabel(l, family),
      formatRecurrenceSummary(l, entry),
    ].join(' · ');
    final lead = content.leadLine;
    final when = lead == null ? null : _whenText(lead.occurrence);
    final missed = lead != null && _isMissed(lead.status);
    final count = content.missedCount >= 2
        ? l.careStackCount(content.missedCount)
        : null;

    final titleStyle = theme.textTheme.titleSmall;
    final subtitleStyle = theme.textTheme.bodySmall?.copyWith(
      color: colorScheme.onSurfaceVariant,
    );

    return Semantics(
      identifier: content.isStack
          ? 'care_list_stack_${entry.id}'
          : 'care_list_card_${entry.id}',
      container: true,
      label: [?petName, entry.name, ?when, ?count].join(', '),
      child: InkWell(
        onTap: onOpen,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  CareFamilyIcon.forEntry(entry),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                entry.name,
                                style: titleStyle?.copyWith(
                                  fontWeight: FontWeight.w600,
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            if (lead != null) ...[
                              const SizedBox(width: 8),
                              Semantics(
                                identifier:
                                    'care_list_line_${lead.occurrence.id}',
                                child: Text(
                                  _whenText(lead.occurrence),
                                  style: titleStyle?.copyWith(
                                    fontWeight: FontWeight.w400,
                                    color: missed
                                        ? AppColorTokens.danger
                                        : null,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                subtitle,
                                style: subtitleStyle,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            if (count != null) ...[
                              const SizedBox(width: 8),
                              Semantics(
                                identifier: 'care_list_stack_line',
                                child: Text(count, style: subtitleStyle),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (content.showMarkDone && onDone != null)
                    CareMarkDoneTrailing(
                      entryId: entry.id,
                      careName: entry.name,
                      onPressed: onDone!,
                    ),
                ],
              ),
              for (final done in content.quietDone) ...[
                const SizedBox(height: 8),
                _QuietDoneLine(
                  completion: done,
                  l: l,
                  semanticsId: 'care_list_done_${done.occurrenceId}',
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  /// Date, then time, for the title line. The date always shows, including today.
  static String _whenText(OpenOccurrence occurrence) => [
    formatHealthEntryStatusDate(occurrence.date),
    ?occurrence.time,
  ].join(' · ');

  /// Overdue and not recorded are both missed, so both show red (as the
  /// agenda's urgency treatment does).
  static bool _isMissed(CareOccurrenceStatus status) =>
      status == CareOccurrenceStatus.overdue ||
      status == CareOccurrenceStatus.notRecorded;
}

class CareListUpcomingCard extends StatelessWidget {
  const CareListUpcomingCard({
    super.key,
    required this.row,
    required this.onOpen,
    required this.onDone,
    this.petName,
  });

  final CareAgendaRow<HealthEntry> row;
  final VoidCallback onOpen;
  final VoidCallback onDone;
  final String? petName;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final entry = row.item;
    final status = careAgendaStatusText(
      row,
      l,
      formatDate: formatHealthEntryStatusDate,
    );
    final family = entry.careFamily ?? inferCareFamily(entry);
    final subtitle = [
      ?petName,
      careFamilyLabel(l, family),
      formatRecurrenceSummary(l, entry),
    ].join(' · ');
    final label = [?petName, entry.name, status].join(', ');

    return Semantics(
      identifier: 'care_list_card_${entry.id}',
      label: '$label. ${l.careRowOpensItem}',
      button: true,
      onTap: onOpen,
      child: InkWell(
        onTap: onOpen,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                CareFamilyIcon.forEntry(entry),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        entry.name,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      if (subtitle.isNotEmpty)
                        Text(
                          subtitle,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: colorScheme.onSurfaceVariant,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      const SizedBox(height: 4),
                      HealthEntryStatusLabel(
                        text: status,
                        treatment: careAgendaStatusTreatment(row, colorScheme),
                        compact: false,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                CareMarkDoneButton(
                  key: Key('pet_care_action_done_${entry.id}'),
                  onPressed: onDone,
                  semanticLabel: l.careMarkDoneLabel(entry.name),
                  semanticsIdentifier: 'pet_care_action_done_${entry.id}',
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class CareMarkDoneTrailing extends StatelessWidget {
  const CareMarkDoneTrailing({
    super.key,
    required this.entryId,
    required this.careName,
    required this.onPressed,
  });

  final String entryId;
  final String careName;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return CareMarkDoneButton(
      key: Key('pet_care_action_done_$entryId'),
      onPressed: onPressed,
      semanticLabel: l.careMarkDoneLabel(careName),
      semanticsIdentifier: 'pet_care_action_done_$entryId',
    );
  }
}

class _QuietDoneLine extends StatelessWidget {
  const _QuietDoneLine({
    required this.completion,
    required this.l,
    required this.semanticsId,
  });

  final CompletionToday completion;
  final AppLocalizations l;
  final String semanticsId;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final label = l.careDoneAt(completion.time ?? '');
    return Semantics(
      identifier: semanticsId,
      label: label,
      child: Row(
        children: [
          Icon(
            Icons.check_circle_outline,
            size: 18,
            color: theme.colorScheme.onSurfaceVariant,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              label,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
