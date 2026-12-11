import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../l10n/app_localizations.dart';
import '../../../../pet_profile/pet_profile.dart';
import '../../domain/entities/planned_absence.dart';
import '../away_plan_copy.dart';
import '../providers/care_context_providers.dart';
import 'planned_absence_hub_card.dart';

/// A trip in the hub's Active now section. Unlike upcoming and past cards it
/// reads the per-trip readiness model, so only active trips make that request.
class PlannedAbsenceHubActiveCard extends StatelessWidget {
  const PlannedAbsenceHubActiveCard({
    super.key,
    required this.absence,
    required this.petsById,
    required this.petNamesState,
    this.onRetryPetNames,
  });

  final PlannedAbsence absence;
  final Map<String, Pet> petsById;
  final HubPetNamesState petNamesState;
  final VoidCallback? onRetryPetNames;

  @override
  Widget build(BuildContext context) {
    return PlannedAbsenceHubCard(
      absence: absence,
      petsById: petsById,
      petNamesState: petNamesState,
      onRetryPetNames: onRetryPetNames,
      showTravellerLine: true,
      footer: _ActiveReadinessLines(absenceId: absence.id),
    );
  }
}

/// Attention-only facts for one active trip. Shows nothing when there is
/// nothing to attend to, and never a combined "ready" verdict (D-AWAY-002).
class _ActiveReadinessLines extends ConsumerWidget {
  const _ActiveReadinessLines({required this.absenceId});

  final String absenceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final style = theme.textTheme.bodySmall?.copyWith(
      color: theme.colorScheme.onSurfaceVariant,
    );
    return ref
        .watch(awayPlanReadinessProvider(absenceId))
        .when(
          loading: () => const SizedBox.shrink(),
          error: (_, __) => Text(
            l.awayHubDetailsUnavailable,
            key: Key('planned_absence_hub_facts_unavailable_$absenceId'),
            style: style,
          ),
          data: (readiness) {
            final lines = <String>[
              if (readiness.carerCoverage.state != 'all_have_carers')
                AwayPlanCopy.carerCoverageSummary(l, readiness.carerCoverage),
              if (readiness.careCoverage.coverageState ==
                      'has_items_to_review' ||
                  readiness.careCoverage.coverageState == 'indeterminate')
                AwayPlanCopy.careCoverageSummary(l, readiness.careCoverage),
            ];
            if (lines.isEmpty) return const SizedBox.shrink();
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final line in lines)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(line, style: style),
                  ),
              ],
            );
          },
        );
  }
}
