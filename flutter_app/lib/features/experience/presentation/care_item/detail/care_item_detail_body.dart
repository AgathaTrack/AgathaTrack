import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import 'package:pet_profile_app/core/care/care_item_observation_section.dart';
import 'package:pet_profile_app/core/widgets/async_state/async_state.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_care/pet_care.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'care_item_context_strip.dart';
import 'care_item_absence_section.dart';
import 'care_item_dates_section.dart';
import 'care_item_needs_attention_section.dart';
import 'care_item_established_section.dart';
import 'care_item_info_section.dart';
import 'care_item_documents_section.dart';
import 'care_item_history_section.dart';
import 'care_item_schedule_section.dart';
import 'care_item_close_care_button.dart';

/// Care Item detail body — module segmentation on warm canvas (mobile order).
class CareItemDetailBody extends ConsumerWidget {
  const CareItemDetailBody({
    super.key,
    required this.petId,
    required this.entry,
    required this.pet,
    required this.historyAsync,
    required this.entryId,
    required this.isClosed,
    required this.isEstablished,
    required this.onSeeHistory,
    this.careClosedReason,
    this.onCloseCare,
    this.onChangeEndDate,
    this.reserveBottomInset = false,
  });

  final String petId;
  final HealthEntry entry;
  final Pet pet;
  final AsyncValue<List<HealthHistoryEntry>> historyAsync;
  final String entryId;
  final bool isClosed;
  final bool isEstablished;
  final VoidCallback onSeeHistory;
  final String? careClosedReason;
  final VoidCallback? onCloseCare;
  final VoidCallback? onChangeEndDate;
  final bool reserveBottomInset;

  static const _sectionGap = SizedBox(height: 16);

  /// Module rhythm on the care canvas — one gap between adjacent visible sections.
  static List<Widget> _sectionsWithGaps(Iterable<Widget> sections) {
    final out = <Widget>[];
    for (final section in sections) {
      if (out.isNotEmpty) out.add(_sectionGap);
      out.add(section);
    }
    return out;
  }

  static Widget _sectionColumn(List<Widget> sections) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: _sectionsWithGaps(sections),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final muted = isClosed;
    final showNeedsAttention = !isClosed && !entry.isCompleted;
    final absenceContext = ref.watch(careItemAbsenceContextProvider(entry.id));
    final absenceBeforeSchedule = absenceContext.maybeWhen(
      data: (model) => model.absences.any((slice) => slice.needsAttention),
      orElse: () => false,
    );

    final contextStrip = CareItemContextStrip(
      entry: entry,
      pet: pet,
      careClosedReason: careClosedReason,
    );
    final schedule = entry.schedule;
    final needsSection = showNeedsAttention
        ? (schedule != null && !entry.isPaused
              ? CareItemNeedsAttentionSection(
                  entry: entry,
                  schedule: schedule,
                  muted: muted,
                )
              : CareItemDatesSection(
                  entry: entry,
                  muted: muted,
                  onCloseCare: onCloseCare,
                  onChangeEndDate: onChangeEndDate,
                ))
        : _ClosedNeedsAttentionModule(
            historyAsync: historyAsync,
            entryId: entryId,
            muted: muted,
          );
    final absenceSection = CareItemAbsenceSection(entry: entry, muted: muted);
    final scheduleSection = CareItemScheduleSection(
      entry: entry,
      petId: petId,
      muted: muted,
    );
    final establishedSection = CareItemEstablishedSection(
      pet: pet,
      isEstablished: isEstablished,
    );

    return CareItemDetailCanvas(
      child: LayoutBuilder(
        builder: (context, constraints) {
          final layoutWidth = constraints.maxWidth.isFinite
              ? constraints.maxWidth
              : MediaQuery.sizeOf(context).width;
          final wide = layoutWidth >= kCareItemTwoColumnBreakpoint;
          final pastOccurrencesVisibleCap = wide ? 5 : 3;
          final showAbsenceSection = absenceContext.maybeWhen(
            data: (model) => model.absences.isNotEmpty,
            orElse: () => false,
          );
          final observationModule = _buildObservationModule(context, ref);
          final showDocumentsSection = ref
              .watch(healthEntryPhotosProvider(entry.id))
              .maybeWhen(
                data: (photos) => photos.isNotEmpty,
                orElse: () => true,
              );
          final scheduleSideSections = <Widget>[
            if (absenceBeforeSchedule && showAbsenceSection) absenceSection,
            scheduleSection,
            if (observationModule != null) observationModule,
            if (!absenceBeforeSchedule && showAbsenceSection) absenceSection,
          ];
          final documentsSection = CareItemDocumentsSection(
            entryId: entry.id,
            muted: muted,
          );
          final historyModule = CareItemHistorySection(
            entry: entry,
            muted: muted,
            onSeeHistory: onSeeHistory,
            pastOccurrencesVisibleCap: pastOccurrencesVisibleCap,
          );
          final closeCareButton = onCloseCare == null
              ? null
              : CareItemCloseCareButton(onPressed: onCloseCare!);

          Widget detailsModule({required bool includeEstablished}) {
            return _DetailsModule(
              entry: entry,
              pet: pet,
              petId: petId,
              muted: muted,
              isEstablished: isEstablished,
              includeEstablished: includeEstablished,
            );
          }

          final content = wide
              ? _sectionColumn([
                  contextStrip,
                  detailsModule(includeEstablished: false),
                  Row(
                    key: const Key('care_item_detail_two_column'),
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        flex: 3,
                        child: _sectionColumn([
                          needsSection,
                          if (isEstablished)
                            CareItemModule(child: establishedSection),
                          if (showDocumentsSection) documentsSection,
                          historyModule,
                          if (closeCareButton != null) closeCareButton,
                        ]),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        flex: 2,
                        child: _sectionColumn(scheduleSideSections),
                      ),
                    ],
                  ),
                ])
              : _sectionColumn([
                  contextStrip,
                  detailsModule(includeEstablished: true),
                  needsSection,
                  ...scheduleSideSections,
                  if (showDocumentsSection) documentsSection,
                  historyModule,
                  if (closeCareButton != null) closeCareButton,
                ]);

          final bottomInset = reserveBottomInset
              ? 0.0
              : MediaQuery.paddingOf(context).bottom;
          return SingleChildScrollView(
            key: const Key('care_item_detail_body'),
            padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset),
            child: content,
          );
        },
      ),
    );
  }

  Widget? _buildObservationModule(BuildContext context, WidgetRef ref) {
    final family = entry.careFamily;
    if (family == null) return null;

    final caps = CareFamilyCapabilityPolicy.forFamily(family);
    if (caps == null || !caps.supportsObservations) return null;

    final kind = caps.observationKind;
    if (kind == null) return null;

    final section = ref.watch(careItemObservationSectionProvider)(
      context,
      petId: petId,
      entryId: entry.id,
      observationKind: kind,
    );
    if (section == null) return null;

    final l = AppLocalizations.of(context)!;
    return CareItemModule(
      semanticLabel: l.weight,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          CareItemSectionHeader(
            title: l.weight,
            icon: Icons.monitor_weight_outlined,
          ),
          const SizedBox(height: 12),
          section,
        ],
      ),
    );
  }
}

class _DetailsModule extends StatelessWidget {
  const _DetailsModule({
    required this.entry,
    required this.pet,
    required this.petId,
    required this.muted,
    required this.isEstablished,
    required this.includeEstablished,
  });

  final HealthEntry entry;
  final Pet pet;
  final String petId;
  final bool muted;
  final bool isEstablished;
  final bool includeEstablished;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;

    return CareItemModule(
      key: const Key('care_item_details_module'),
      semanticLabel: l.careItemDetailsTitle,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          CareItemSectionHeader(
            title: l.careItemDetailsTitle,
            icon: Icons.article_outlined,
          ),
          const SizedBox(height: 12),
          CareItemInfoSection(
            entry: entry,
            muted: muted,
            section: CareItemInfoSectionPart.lead,
          ),
          CareCategoryBlocksDetailSection(
            entry: entry,
            pet: pet,
            muted: muted,
            skipDosageLine: entry.primaryDosageLine != null,
          ),
          CareItemInfoSection(
            entry: entry,
            muted: muted,
            section: CareItemInfoSectionPart.trail,
          ),
          if (includeEstablished)
            CareItemEstablishedSection(pet: pet, isEstablished: isEstablished),
          if (entry.healthIssueId != null &&
              (entry.healthIssueName?.isNotEmpty ?? false)) ...[
            const SizedBox(height: 8),
            _HealthIssueLink(
              petId: petId,
              issueName: entry.healthIssueName!,
              muted: muted,
            ),
          ],
        ],
      ),
    );
  }
}

class _ClosedNeedsAttentionModule extends ConsumerWidget {
  const _ClosedNeedsAttentionModule({
    required this.historyAsync,
    required this.entryId,
    required this.muted,
  });

  final AsyncValue<List<HealthHistoryEntry>> historyAsync;
  final String entryId;
  final bool muted;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    return CareItemModule(
      key: const Key('care_item_needs_attention_section'),
      semanticLabel: l.careItemNeedsAttentionTitle,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          CareItemSectionHeader(
            title: l.careItemNeedsAttentionTitle,
            icon: Icons.flag_outlined,
          ),
          const SizedBox(height: 12),
          historyAsync.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (_, __) => SupplementalStateCaption(
              state: SupplementalState.unavailable,
              label: l.historyUnavailable,
              onRetry: () => ref
                  .read(careScheduleControllerProvider)
                  .invalidateEntryHistory(entryId),
              retryKey: const Key('care_item_history_load_retry'),
            ),
            data: (history) {
              final last = sortedHistoryDesc(history).firstOrNull;
              if (last == null) {
                return Text(
                  l.noHistoryYet,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: colorScheme.onSurfaceVariant,
                  ),
                );
              }
              return Text(
                last.isSkipped
                    ? l.occurrenceSkipped
                    : last.completedOn != null
                    ? l.doneOn(DateFormat.yMMMd().format(last.completedOn!))
                    : l.notSet,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: colorScheme.onSurfaceVariant,
                ),
              );
            },
          ),
        ],
      ),
    );
  }
}

class _HealthIssueLink extends StatelessWidget {
  const _HealthIssueLink({
    required this.petId,
    required this.issueName,
    required this.muted,
  });

  final String petId;
  final String issueName;
  final bool muted;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          l.relatesToHealthIssue,
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
            color: muted ? colorScheme.onSurfaceVariant : null,
          ),
        ),
        const SizedBox(height: 4),
        InkWell(
          key: const Key('care_item_health_issue_link'),
          onTap: muted ? null : () => context.push('/pet/$petId/health-issues'),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  issueName,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: muted
                        ? colorScheme.onSurfaceVariant
                        : colorScheme.primary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Icon(
                Icons.chevron_right,
                color: muted
                    ? colorScheme.onSurfaceVariant
                    : colorScheme.primary,
              ),
            ],
          ),
        ),
      ],
    );
  }
}
