import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import 'providers/care_recommendations_provider.dart';

/// Refreshes recommendation surfaces after a successful respond API call.
///
/// Uses [ProviderContainer] so invalidation still runs when the action card was
/// disposed — for example after collapsing a compact Care section.
void invalidateAfterCareRecommendationRespond(
  ProviderContainer container,
  String petId,
) {
  container.invalidate(petCareRecommendationsProvider(petId));
  container.invalidate(petProfileCareSuggestionProvider(petId));
  container.read(healthEntriesNotifierProvider.notifier).refresh();
}

/// Refreshes safeguard surfaces after a successful dismiss API call.
void invalidateAfterCareSafeguardDismiss(
  ProviderContainer container,
  String petId,
) {
  container.invalidate(petCareSafeguardsProvider(petId));
  container.invalidate(petProfileCareSafeguardProvider(petId));
  container.invalidate(petProfileCareSuggestionProvider(petId));
}
