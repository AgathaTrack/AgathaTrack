import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/features/care_intelligence/care_intelligence.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';

import '../care_list/global_events_collapsible_section.dart';
import 'care_compact_contextual_resolution.dart';
import 'care_compact_filters.dart';
import 'care_compact_slots.dart';

/// Compact Care contextual slot (#2983, 02F): rhythm suggestions and safeguards.
class CareCompactContextualSection extends ConsumerStatefulWidget {
  const CareCompactContextualSection({super.key, required this.seam});

  final CareCompactSeamContext seam;

  @override
  ConsumerState<CareCompactContextualSection> createState() =>
      _CareCompactContextualSectionState();
}

class _CareCompactContextualSectionState
    extends ConsumerState<CareCompactContextualSection> {
  var _suggestionsExpanded = false;
  var _safeguardsExpanded = false;

  @override
  Widget build(BuildContext context) {
    final scopePets = careCompactScopePets(
      widget.seam.scope,
      widget.seam.eligiblePets,
    );
    if (scopePets.isEmpty) return const SizedBox.shrink();

    final recommendationsByPetId =
        <String, AsyncValue<List<CareRecommendation>>>{};
    final safeguardsByPetId = <String, AsyncValue<List<CareSafeguard>>>{};
    for (final pet in scopePets) {
      recommendationsByPetId[pet.id] = ref.watch(
        petCareRecommendationsProvider(pet.id),
      );
      safeguardsByPetId[pet.id] = ref.watch(petCareSafeguardsProvider(pet.id));
    }

    final suggestions = resolveCareCompactSuggestions(
      scopePets: scopePets,
      recommendationsByPetId: recommendationsByPetId,
    );
    final safeguards = resolveCareCompactSafeguards(
      scopePets: scopePets,
      safeguardsByPetId: safeguardsByPetId,
    );

    if (suggestions.isEmpty && safeguards.isEmpty) {
      return const SizedBox.shrink();
    }

    final children = <Widget>[];

    if (suggestions.isNotEmpty) {
      children.add(
        GlobalEventsCollapsibleSection(
          sectionKey: const Key('care_compact_contextual_suggestions'),
          semanticsIdentifier: 'care_compact_contextual_suggestions',
          title: _suggestionsSectionTitle(context),
          count: suggestions.length,
          expanded: _suggestionsExpanded,
          onToggle: () =>
              setState(() => _suggestionsExpanded = !_suggestionsExpanded),
          children: [
            for (final (index, item) in suggestions.indexed) ...[
              if (index > 0) const SizedBox(height: 8),
              CareSuggestionCard(
                key: Key(
                  'care_compact_suggestion_${item.pet.id}_${item.recommendation.id}',
                ),
                petId: item.pet.id,
                recommendation: item.recommendation,
                petName: item.pet.name,
                petAvatar: careEventRowPetAvatarBuilder(
                  item.pet,
                  item.pet.name,
                ),
                margin: EdgeInsets.zero,
              ),
            ],
          ],
        ),
      );
    }

    if (safeguards.isNotEmpty) {
      children.add(
        GlobalEventsCollapsibleSection(
          sectionKey: const Key('care_compact_contextual_safeguards'),
          semanticsIdentifier: 'care_compact_contextual_safeguards',
          title: _safeguardsSectionTitle(context),
          count: safeguards.length,
          expanded: _safeguardsExpanded,
          onToggle: () =>
              setState(() => _safeguardsExpanded = !_safeguardsExpanded),
          children: [
            for (final (index, item) in safeguards.indexed) ...[
              if (index > 0) const SizedBox(height: 8),
              CareSafeguardCard(
                key: Key(
                  'care_compact_safeguard_${item.pet.id}_${item.safeguard.id}',
                ),
                petId: item.pet.id,
                petName: item.pet.name,
                safeguard: item.safeguard,
                margin: EdgeInsets.zero,
              ),
            ],
          ],
        ),
      );
    }

    // The host list owns the side inset, so these sections share its edges.
    return Column(
      key: const Key('care_compact_contextual_slot'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    );
  }

  String _suggestionsSectionTitle(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return l.careCompactContextualSuggestionsSection;
  }

  String _safeguardsSectionTitle(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return l.careSafeguardTitle;
  }
}
