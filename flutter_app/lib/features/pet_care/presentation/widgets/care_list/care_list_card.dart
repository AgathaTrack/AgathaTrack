import 'package:flutter/material.dart';

import '../../../../../l10n/app_localizations.dart';
import '../../../../../core/theme/app_color_tokens.dart';
import '../../../../care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import '../../../../pet_profile/pet_profile.dart';
import '../../../../../core/widgets/care_mark_done_button.dart';
import '../care_agenda/care_agenda_row_tile.dart';

/// Compact care card for the Today list (CARE-ITEM-R-024, CARE-ITEM-R-027).
///
/// Used on All care, the guardian dashboard and the pet profile.
///
/// Line 1: name, then the date and time of the lead slot. Red when that slot is
/// missed. Line 2: subtitle, then the missed text (for example "1 overdue" or
/// "2 not recorded") in red whenever any slot is missed. The text, not the
/// colour alone, carries the status.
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
    final leadId = lead?.occurrence.id;
    final leadWhen = lead == null ? null : _whenText(lead.occurrence);
    final leadMissed = lead != null && _isMissed(lead.status);
    final missedText = _missedText(l, content);

    final titleStyle = theme.textTheme.titleSmall;
    final subtitleStyle = theme.textTheme.bodySmall?.copyWith(
      color: colorScheme.onSurfaceVariant,
    );
    final missedStyle = theme.textTheme.bodySmall?.copyWith(
      color: AppColorTokens.statusDangerOnTint,
    );

    return Semantics(
      identifier: content.isStack
          ? 'care_list_stack_${entry.id}'
          : 'care_list_card_${entry.id}',
      container: true,
      label: [?petName, entry.name, ?leadWhen, ?missedText].join(', '),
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
                            if (leadWhen != null) ...[
                              const SizedBox(width: 8),
                              Semantics(
                                identifier: 'care_list_line_$leadId',
                                label: leadWhen,
                                child: Text(
                                  leadWhen,
                                  style: titleStyle?.copyWith(
                                    fontWeight: FontWeight.w400,
                                    color: leadMissed
                                        ? AppColorTokens.statusDangerOnTint
                                        : null,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                        Row(
                          children: [
                            if (subtitle.isNotEmpty)
                              Expanded(
                                child: Text(
                                  subtitle,
                                  style: subtitleStyle,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              )
                            else
                              const Spacer(),
                            if (missedText != null) ...[
                              const SizedBox(width: 8),
                              Semantics(
                                identifier: 'care_list_stack_line',
                                label: missedText,
                                child: Text(missedText, style: missedStyle),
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

  /// Line 2 text for the missed slots, or null when none are missed.
  static String? _missedText(AppLocalizations l, CareListTodayContent c) {
    final overdue = c.overdueCount;
    final notRecorded = c.notRecordedCount;
    if (overdue > 0 && notRecorded > 0) {
      return l.careMissedMixed(overdue, notRecorded);
    }
    if (overdue > 0) return l.careOverdueCount(overdue);
    if (notRecorded > 0) return l.careStackCount(notRecorded);
    return null;
  }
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
  final VoidCallback? onDone;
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
                if (onDone != null) ...[
                  const SizedBox(width: 8),
                  CareMarkDoneButton(
                    key: Key('pet_care_action_done_${entry.id}'),
                    onPressed: onDone,
                    semanticLabel: l.careMarkDoneLabel(entry.name),
                    semanticsIdentifier: 'pet_care_action_done_${entry.id}',
                  ),
                ],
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
