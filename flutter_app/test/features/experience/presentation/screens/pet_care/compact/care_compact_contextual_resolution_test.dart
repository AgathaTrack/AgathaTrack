import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_recommendation.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_safeguard.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_contextual_resolution.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/care_family.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

const _rex = Pet(id: 'pet-rex', name: 'Rex', species: 'Dog', breed: '');
const _luna = Pet(id: 'pet-luna', name: 'Luna', species: 'Cat', breed: '');

CareRecommendation _pending(String petId, String id) => CareRecommendation(
  id: id,
  petId: petId,
  careFamily: CareFamily.weightMonitoring,
  suggestionKey: 'weight_monitoring_rhythm',
  status: CareRecommendationStatus.pending,
  engineVersion: '1',
  knowledgeVersion: '1',
  suggestedName: 'Weight',
  suggestedFrequency: 'monthly',
  suggestedFrequencyInterval: 1,
  rationaleKey: 'careSuggestionWeightMonitoringWhy',
);

CareSafeguard _active(String petId) => CareSafeguard(
  id: 'sg-$petId',
  petId: petId,
  safeguardType: 'weight',
  safeguardKey: 'trend_down',
  status: 'active',
  policyVersion: '1',
  copyKey: 'careSafeguardWeightTrendDown',
  evidence: const {},
);

void main() {
  test('omits pets with loading or error recommendation fetches', () {
    final items = resolveCareCompactSuggestions(
      scopePets: const [_rex, _luna],
      recommendationsByPetId: {
        _rex.id: AsyncData([_pending(_rex.id, 'r1')]),
        _luna.id: const AsyncError('fail', StackTrace.empty),
      },
    );
    expect(items, hasLength(1));
    expect(items.single.pet.id, _rex.id);
  });

  test('omits pets with loading or error safeguard fetches', () {
    final items = resolveCareCompactSafeguards(
      scopePets: const [_rex, _luna],
      safeguardsByPetId: {
        _rex.id: const AsyncLoading(),
        _luna.id: AsyncData([_active(_luna.id)]),
      },
    );
    expect(items, hasLength(1));
    expect(items.single.pet.id, _luna.id);
  });

  test('includes only active safeguards', () {
    final dismissed = CareSafeguard(
      id: 'sg-off',
      petId: _rex.id,
      safeguardType: 'weight',
      safeguardKey: 'trend_down',
      status: 'dismissed',
      policyVersion: '1',
      copyKey: 'careSafeguardWeightTrendDown',
      evidence: const {},
    );
    final items = resolveCareCompactSafeguards(
      scopePets: const [_rex],
      safeguardsByPetId: {
        _rex.id: AsyncData([dismissed, _active(_rex.id)]),
      },
    );
    expect(items, hasLength(1));
    expect(items.single.safeguard.status, 'active');
  });

  test('omits pets with error even when a stale value exists', () {
    final stale = _pending(_rex.id, 'stale');
    final errorWithStale = AsyncValue<List<CareRecommendation>>.error(
      StateError('boom'),
      StackTrace.empty,
    ).copyWithPrevious(AsyncData([stale]), isRefresh: false);
    final items = resolveCareCompactSuggestions(
      scopePets: const [_rex],
      recommendationsByPetId: {_rex.id: errorWithStale},
    );
    expect(items, isEmpty);
  });

  test('includes only pending recommendations', () {
    final dismissed = _pending(
      _rex.id,
      'd',
    ).copyWith(status: CareRecommendationStatus.dismissed);
    final items = resolveCareCompactSuggestions(
      scopePets: const [_rex],
      recommendationsByPetId: {
        _rex.id: AsyncData([dismissed, _pending(_rex.id, 'p')]),
      },
    );
    expect(items, hasLength(1));
    expect(items.single.recommendation.id, 'p');
  });
}

extension on CareRecommendation {
  CareRecommendation copyWith({CareRecommendationStatus? status}) {
    return CareRecommendation(
      id: id,
      petId: petId,
      careFamily: careFamily,
      suggestionKey: suggestionKey,
      status: status ?? this.status,
      engineVersion: engineVersion,
      knowledgeVersion: knowledgeVersion,
      suggestedName: suggestedName,
      suggestedFrequency: suggestedFrequency,
      suggestedFrequencyInterval: suggestedFrequencyInterval,
      rationaleKey: rationaleKey,
      healthEntryId: healthEntryId,
      respondedAt: respondedAt,
    );
  }
}
