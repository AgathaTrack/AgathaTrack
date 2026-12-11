import 'package:flutter/material.dart';

import '../../../../../l10n/app_localizations.dart';
import '../../../../pet_profile/pet_profile.dart';
import '../../domain/entities/planned_absence.dart';
import '../planned_absence_hub_partition.dart';
import 'planned_absence_hub_active_card.dart';
import 'planned_absence_hub_card.dart';

/// Away hub body: one **Active now** section first (every in-progress trip, once,
/// from both ownership groups), then the ownership blocks for upcoming and past
/// trips. Empty sections and headings are omitted.
class PlannedAbsenceHubList extends StatelessWidget {
  const PlannedAbsenceHubList({
    super.key,
    required this.groups,
    required this.petsById,
    required this.petNamesState,
    required this.onRetryPetNames,
  });

  final PlannedAbsenceHubOwnershipGroups groups;
  final Map<String, Pet> petsById;
  final HubPetNamesState petNamesState;
  final VoidCallback onRetryPetNames;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final active = PlannedAbsenceHubPartition.activeAcrossOwnership(groups);
    final yourBlock = _ownershipBlock(
      context,
      l,
      headingKey: 'planned_absence_hub_your_absences_heading',
      title: l.careContextHubYourAbsences,
      timeline: PlannedAbsenceHubPartition.partitionTimeline(
        groups.yourAbsences,
      ),
    );
    final otherBlock = _ownershipBlock(
      context,
      l,
      headingKey: 'planned_absence_hub_other_absences_heading',
      title: l.careContextHubOtherPeoplesAbsences,
      timeline: PlannedAbsenceHubPartition.partitionTimeline(
        groups.otherPeoplesAbsences,
      ),
      topSpacer: yourBlock.isNotEmpty,
    );
    final hasOwnershipRows = yourBlock.isNotEmpty || otherBlock.isNotEmpty;

    return ListView(
      key: const Key('planned_absence_hub_list'),
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 96),
      children: [
        if (active.isNotEmpty) ...[
          _heading(
            context,
            headingKey: 'planned_absence_hub_active_heading',
            title: l.careContextHubActiveNow,
          ),
          const SizedBox(height: 8),
          for (var i = 0; i < active.length; i++) ...[
            if (i > 0) const SizedBox(height: 8),
            PlannedAbsenceHubActiveCard(
              absence: active[i],
              petsById: petsById,
              petNamesState: petNamesState,
              onRetryPetNames: onRetryPetNames,
            ),
          ],
          if (hasOwnershipRows) const SizedBox(height: 24),
        ],
        ...yourBlock,
        ...otherBlock,
      ],
    );
  }

  Widget _heading(
    BuildContext context, {
    required String headingKey,
    required String title,
  }) {
    return Semantics(
      identifier: headingKey,
      label: title,
      header: true,
      container: true,
      child: ExcludeSemantics(
        child: Text(
          title,
          key: Key(headingKey),
          style: Theme.of(
            context,
          ).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
        ),
      ),
    );
  }

  List<Widget> _ownershipBlock(
    BuildContext context,
    AppLocalizations l, {
    required String headingKey,
    required String title,
    required PlannedAbsenceHubTimeline timeline,
    bool topSpacer = false,
  }) {
    if (timeline.upcoming.isEmpty && timeline.past.isEmpty) return const [];
    return [
      if (topSpacer) const SizedBox(height: 24),
      _heading(context, headingKey: headingKey, title: title),
      const SizedBox(height: 8),
      ..._timelineSection(
        context,
        l,
        label: l.careContextHubUpcoming,
        absences: timeline.upcoming,
      ),
      ..._timelineSection(
        context,
        l,
        label: l.careContextHubPast,
        absences: timeline.past,
        subdued: true,
      ),
    ];
  }

  List<Widget> _timelineSection(
    BuildContext context,
    AppLocalizations l, {
    required String label,
    required List<PlannedAbsence> absences,
    bool subdued = false,
  }) {
    if (absences.isEmpty) return const [];
    return [
      const SizedBox(height: 4),
      Text(
        label,
        style: Theme.of(context).textTheme.labelLarge?.copyWith(
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
      ),
      const SizedBox(height: 8),
      for (var i = 0; i < absences.length; i++) ...[
        if (i > 0) const SizedBox(height: 8),
        PlannedAbsenceHubCard(
          absence: absences[i],
          petsById: petsById,
          petNamesState: petNamesState,
          onRetryPetNames: onRetryPetNames,
          subdued: subdued,
        ),
      ],
      const SizedBox(height: 8),
    ];
  }
}
