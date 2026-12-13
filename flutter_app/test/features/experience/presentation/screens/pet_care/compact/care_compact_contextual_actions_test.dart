import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_recommendation.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_safeguard.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/welfare_suggestion.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/repositories/care_intelligence_repository.dart';
import 'package:pet_profile_app/features/care_intelligence/presentation/providers/care_recommendations_provider.dart';
import 'package:pet_profile_app/features/experience/domain/entities/app_experience.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_slots.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/care_family.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet_viewer_role.dart';
import 'package:pet_profile_app/features/pet_profile/domain/services/pet_detail_actions.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_detail_viewer_context_provider.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'care_compact_test_helpers.dart';

class _GateRepo implements CareIntelligenceRepository {
  _GateRepo({this.respondGate, this.dismissGate});

  final Completer<void>? respondGate;
  final Completer<void>? dismissGate;

  @override
  Future<CareRecommendation> respond({
    required String petId,
    required String recommendationId,
    required CareRecommendationResponseAction action,
    Map<String, dynamic>? adjust,
  }) async {
    await (respondGate?.future ?? Future<void>.value());
    return _pending(petId);
  }

  @override
  Future<CareSafeguard> dismissSafeguard({
    required String petId,
    required String safeguardId,
  }) async {
    await (dismissGate?.future ?? Future<void>.value());
    return _safeguard(petId);
  }

  @override
  Future<List<CareRecommendation>> getRecommendations(String petId) async => [];

  @override
  Future<List<CareSafeguard>> getSafeguards(String petId) async => [];

  @override
  Future<List<WelfareSuggestion>> getWelfareSuggestions(String petId) async =>
      [];

  @override
  Future<WelfareSuggestion> respondWelfareSuggestion({
    required String petId,
    required String suggestionId,
    required String action,
    String? primaryOutcome,
  }) {
    throw UnimplementedError();
  }
}

CareRecommendation _pending(String petId) => CareRecommendation(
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

CareSafeguard _safeguard(String petId) => CareSafeguard(
  id: 'sg-$petId',
  petId: petId,
  safeguardType: 'weight',
  safeguardKey: 'trend_down',
  status: 'active',
  policyVersion: '1',
  copyKey: 'careSafeguardWeightTrendDown',
  evidence: const {},
);

PetDetailContext _editor(String petId) => PetDetailContext(
  experience: AppExperience.petCare,
  role: PetViewerRole.guardian,
  actions: const {
    PetDetailAction.editProfile,
    PetDetailAction.editHealth,
    PetDetailAction.assignVet,
    PetDetailAction.manageSharing,
    PetDetailAction.downloadReport,
  },
  isPolicyResolved: true,
);

void main() {
  testWidgets('Later refresh survives collapsing suggestions while API runs', (
    tester,
  ) async {
    final gate = Completer<void>();
    var fetches = 0;
    setViewport(tester, 599, height: 1200);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        registerCompactSlots: true,
        pets: const [rex],
        extraOverrides: [
          careIntelligenceRepositoryProvider.overrideWithValue(
            _GateRepo(respondGate: gate),
          ),
          petDetailViewerContextProvider(
            rex.id,
          ).overrideWithValue(_editor(rex.id)),
          petCareRecommendationsProvider(rex.id).overrideWith((ref) async {
            fetches++;
            if (fetches == 1) return [_pending(rex.id)];
            return const <CareRecommendation>[];
          }),
          petCareSafeguardsProvider(rex.id).overrideWith((ref) async => []),
        ],
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(
      find.byKey(const Key('care_compact_contextual_suggestions_toggle')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(Key('care_suggestion_overflow_rec-${rex.id}')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(Key('care_suggestion_later_rec-${rex.id}')));
    await tester.pump();

    await tester.tap(
      find.byKey(const Key('care_compact_contextual_suggestions_toggle')),
    );
    await tester.pumpAndSettle();

    gate.complete();
    await tester.pumpAndSettle();

    expect(contextualSlot, findsNothing);
    expect(fetches, greaterThanOrEqualTo(2));
  });

  testWidgets('dismiss safeguard refreshes after collapsing while API runs', (
    tester,
  ) async {
    final gate = Completer<void>();
    var fetches = 0;
    setViewport(tester, 599, height: 1200);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        registerCompactSlots: true,
        pets: const [rex],
        extraOverrides: [
          careIntelligenceRepositoryProvider.overrideWithValue(
            _GateRepo(dismissGate: gate),
          ),
          petDetailViewerContextProvider(
            rex.id,
          ).overrideWithValue(_editor(rex.id)),
          petCareRecommendationsProvider(
            rex.id,
          ).overrideWith((ref) async => []),
          petCareSafeguardsProvider(rex.id).overrideWith((ref) async {
            fetches++;
            if (fetches == 1) return [_safeguard(rex.id)];
            return const <CareSafeguard>[];
          }),
        ],
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(
      find.byKey(const Key('care_compact_contextual_safeguards_toggle')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(Key('care_safeguard_dismiss_sg-${rex.id}')));
    await tester.pump();

    await tester.tap(
      find.byKey(const Key('care_compact_contextual_safeguards_toggle')),
    );
    await tester.pumpAndSettle();

    gate.complete();
    await tester.pumpAndSettle();

    expect(contextualSlot, findsNothing);
    expect(fetches, greaterThanOrEqualTo(2));
  });

  testWidgets('selected-pet scope limits contextual fetches to that pet', (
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
          ).overrideWith((ref) async => [_pending(rex.id)]),
          petCareRecommendationsProvider(
            luna.id,
          ).overrideWith((ref) async => [_pending(luna.id)]),
          petCareSafeguardsProvider(rex.id).overrideWith((ref) async => []),
          petCareSafeguardsProvider(luna.id).overrideWith((ref) async => []),
        ],
      ),
    );
    await tester.pumpAndSettle();

    readProvider(
      tester,
      careScopeControllerProvider.notifier,
    ).select(CareScope.pet(rex.id));
    await tester.pumpAndSettle();

    await tester.tap(
      find.byKey(const Key('care_compact_contextual_suggestions_toggle')),
    );
    await tester.pumpAndSettle();

    expect(find.text('Rex'), findsWidgets);
    expect(
      find.byKey(Key('care_compact_suggestion_${luna.id}_rec-${luna.id}')),
      findsNothing,
    );
  });

  testWidgets('safeguard view changes navigates to weight screen', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1200);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          careFirstCompactEnabledProvider.overrideWithValue(true),
          petCareRecommendationsProvider(
            rex.id,
          ).overrideWith((ref) async => []),
          petCareSafeguardsProvider(
            rex.id,
          ).overrideWith((ref) async => [_safeguard(rex.id)]),
          petDetailViewerContextProvider(
            rex.id,
          ).overrideWithValue(_editor(rex.id)),
        ],
        child: MaterialApp.router(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          routerConfig: GoRouter(
            routes: [
              GoRoute(
                path: '/',
                builder: (context, state) => Scaffold(
                  body: Consumer(
                    builder: (context, ref, _) {
                      final builder = ref.watch(
                        careCompactContextualSlotProvider,
                      );
                      const seam = CareCompactSeamContext(
                        scope: CareScope.pet('pet-rex'),
                        eligiblePets: [rex],
                        filter: CareCompactFilterHandle(
                          activeCount: 0,
                          activeLabels: [],
                          open: _noop,
                          clear: _noop,
                        ),
                      );
                      return builder!(context, seam);
                    },
                  ),
                ),
              ),
              GoRoute(
                path: '/pet/:petId/weight',
                builder: (context, state) => Scaffold(
                  body: Text('weight:${state.pathParameters['petId']}'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(
      find.byKey(const Key('care_compact_contextual_safeguards_toggle')),
    );
    await tester.pumpAndSettle();
    await tester.tap(
      find.byKey(Key('care_safeguard_view_changes_sg-${rex.id}')),
    );
    await tester.pumpAndSettle();

    expect(find.text('weight:pet-rex'), findsOneWidget);
  });
}

void _noop() {}
