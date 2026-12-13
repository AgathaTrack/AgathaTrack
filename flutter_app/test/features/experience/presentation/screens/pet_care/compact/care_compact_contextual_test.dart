import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_recommendation.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_safeguard.dart';
import 'package:pet_profile_app/features/care_intelligence/presentation/providers/care_recommendations_provider.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/care_family.dart';

import 'care_compact_test_helpers.dart';

CareRecommendation _pendingFor(String petId) => CareRecommendation(
  id: 'rec-$petId',
  petId: petId,
  careFamily: CareFamily.weightMonitoring,
  suggestionKey: 'weight_monitoring_rhythm',
  status: CareRecommendationStatus.pending,
  engineVersion: '1',
  knowledgeVersion: '1',
  suggestedName: 'Weight check',
  suggestedFrequency: 'monthly',
  suggestedFrequencyInterval: 1,
  rationaleKey: 'careSuggestionWeightMonitoringWhy',
);

CareSafeguard _safeguardFor(String petId) => CareSafeguard(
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
  testWidgets('registered contextual slot shows collapsed suggestions', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1200);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        registerCompactSlots: true,
        pets: const [rex, luna],
        extraOverrides: [
          petCareRecommendationsProvider(
            rex.id,
          ).overrideWith((ref) async => [_pendingFor(rex.id)]),
          petCareRecommendationsProvider(
            luna.id,
          ).overrideWith((ref) async => []),
          petCareSafeguardsProvider(rex.id).overrideWith((ref) async => []),
          petCareSafeguardsProvider(luna.id).overrideWith((ref) async => []),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(contextualSlot, findsOneWidget);
    expect(
      find.byKey(const Key('care_compact_contextual_suggestions')),
      findsOneWidget,
    );
    expect(
      find.byKey(Key('care_compact_suggestion_${rex.id}_rec-${rex.id}')),
      findsNothing,
    );

    await tester.tap(
      find.byKey(const Key('care_compact_contextual_suggestions_toggle')),
    );
    await tester.pumpAndSettle();
    expect(
      find.byKey(Key('care_compact_suggestion_${rex.id}_rec-${rex.id}')),
      findsOneWidget,
    );
    expect(find.text('Rex'), findsWidgets);
  });

  testWidgets('suggestions and safeguards both mount when eligible', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1400);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        registerCompactSlots: true,
        pets: const [rex],
        extraOverrides: [
          petCareRecommendationsProvider(
            rex.id,
          ).overrideWith((ref) async => [_pendingFor(rex.id)]),
          petCareSafeguardsProvider(
            rex.id,
          ).overrideWith((ref) async => [_safeguardFor(rex.id)]),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('care_compact_contextual_suggestions')),
      findsOneWidget,
    );
    expect(
      find.byKey(const Key('care_compact_contextual_safeguards')),
      findsOneWidget,
    );
  });

  testWidgets('no eligible contextual entries leaves no slot spacing', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1200);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        registerCompactSlots: true,
        pets: const [rex],
        extraOverrides: [
          petCareRecommendationsProvider(
            rex.id,
          ).overrideWith((ref) async => []),
          petCareSafeguardsProvider(rex.id).overrideWith((ref) async => []),
        ],
      ),
    );
    await tester.pumpAndSettle();
    expect(contextualSlot, findsNothing);
  });

  testWidgets('contextual slot hidden when flag is off', (tester) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        flag: false,
        registerCompactSlots: true,
        extraOverrides: [
          petCareRecommendationsProvider(
            rex.id,
          ).overrideWith((ref) async => [_pendingFor(rex.id)]),
          petCareSafeguardsProvider(rex.id).overrideWith((ref) async => []),
        ],
      ),
    );
    await tester.pumpAndSettle();
    expect(contextualSlot, findsNothing);
  });
}
