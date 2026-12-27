import 'package:flutter/material.dart';

import '../../../../../../l10n/app_localizations.dart';
import '../../../../../health_tracking/health_tracking.dart';
import '../../../../../pet_care/pet_care.dart';
import '../../../../../pet_profile/pet_profile.dart';
import '../../../pet_profile/widgets/pet_care_section/pet_care_action_row_builder.dart';
import '../../../pet_profile/widgets/pet_list/home_event_actions.dart';
import 'global_events_collapsible_section.dart';

/// Collapsed Paused and Closed sections with their counts, shared by the
/// All care list and the compact Care list (#2976).
class GlobalEventsLifecycleSections extends StatefulWidget {
  const GlobalEventsLifecycleSections({
    super.key,
    required this.paused,
    required this.closed,
    required this.petsById,
  });

  final List<HealthEntry> paused;
  final List<HealthEntry> closed;
  final Map<String, Pet> petsById;

  @override
  State<GlobalEventsLifecycleSections> createState() =>
      _GlobalEventsLifecycleSectionsState();
}

class _GlobalEventsLifecycleSectionsState
    extends State<GlobalEventsLifecycleSections> {
  bool _pausedExpanded = false;
  bool _closedExpanded = false;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        GlobalEventsCollapsibleSection(
          sectionKey: const Key('global_events_paused_section'),
          semanticsIdentifier: 'global_events_paused_care',
          title: l.globalEventsPausedCareSection,
          count: widget.paused.length,
          expanded: _pausedExpanded,
          onToggle: () => setState(() => _pausedExpanded = !_pausedExpanded),
          children: _rows(l, widget.paused),
        ),
        GlobalEventsCollapsibleSection(
          sectionKey: const Key('global_events_closed_section'),
          semanticsIdentifier: 'global_events_closed_care',
          title: l.globalEventsClosedCareSection,
          count: widget.closed.length,
          expanded: _closedExpanded,
          onToggle: () => setState(() => _closedExpanded = !_closedExpanded),
          children: _rows(l, widget.closed),
        ),
      ],
    );
  }

  List<Widget> _rows(AppLocalizations l, List<HealthEntry> entries) {
    return [
      CareCollectionInsetList(
        children: [
          for (final (index, entry) in entries.indexed)
            CareCollectionInsetItem(
              showDividerBefore: index > 0,
              child: KeyedSubtree(
                key: Key('global_events_row_${entry.id}'),
                child: PetCareActionRowBuilder(
                  entry: entry,
                  l10n: l,
                  colorScheme: Theme.of(context).colorScheme,
                  isEstablished: false,
                  subtitlePetNamePrefix: widget.petsById[entry.petId]?.name,
                  onTap: () => HomeEventActions.viewEntry(context, entry),
                ).build(inset: true),
              ),
            ),
        ],
      ),
    ];
  }
}
