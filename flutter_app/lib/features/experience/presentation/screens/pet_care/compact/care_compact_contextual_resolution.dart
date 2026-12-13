/// Pure resolution for compact Care contextual entries (#2983, 02F).
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/features/care_intelligence/care_intelligence.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

class CareCompactSuggestionItem {
  const CareCompactSuggestionItem({
    required this.pet,
    required this.recommendation,
  });

  final Pet pet;
  final CareRecommendation recommendation;
}

class CareCompactSafeguardItem {
  const CareCompactSafeguardItem({
    required this.pet,
    required this.safeguard,
  });

  final Pet pet;
  final CareSafeguard safeguard;
}

int _compareDateTime(DateTime? a, DateTime? b) {
  final left = a ?? DateTime.fromMillisecondsSinceEpoch(0);
  final right = b ?? DateTime.fromMillisecondsSinceEpoch(0);
  return left.compareTo(right);
}

/// Pending rhythm recommendations for pets that loaded successfully.
List<CareCompactSuggestionItem> resolveCareCompactSuggestions({
  required List<Pet> scopePets,
  required Map<String, AsyncValue<List<CareRecommendation>>> recommendationsByPetId,
}) {
  final items = <CareCompactSuggestionItem>[];
  for (final pet in scopePets) {
    final async = recommendationsByPetId[pet.id];
    if (async == null || async.isLoading || async.hasError) continue;
    final pending =
        (async.value ?? const <CareRecommendation>[])
            .where((r) => r.isPending)
            .toList()
          ..sort((a, b) => _compareDateTime(a.respondedAt, b.respondedAt));
    for (final recommendation in pending) {
      items.add(
        CareCompactSuggestionItem(pet: pet, recommendation: recommendation),
      );
    }
  }
  return items;
}

/// Active safeguards for pets that loaded successfully.
List<CareCompactSafeguardItem> resolveCareCompactSafeguards({
  required List<Pet> scopePets,
  required Map<String, AsyncValue<List<CareSafeguard>>> safeguardsByPetId,
}) {
  final items = <CareCompactSafeguardItem>[];
  for (final pet in scopePets) {
    final async = safeguardsByPetId[pet.id];
    if (async == null || async.isLoading || async.hasError) continue;
    final active =
        (async.value ?? const <CareSafeguard>[])
            .where((s) => s.isActive)
            .toList();
    for (final safeguard in active) {
      items.add(CareCompactSafeguardItem(pet: pet, safeguard: safeguard));
    }
  }
  return items;
}