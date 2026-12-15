import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/features/pet_care/context/domain/entities/away_plan_readiness.dart';
import 'package:pet_profile_app/features/pet_care/context/domain/entities/planned_absence.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/providers/care_context_providers.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/screens/planned_absence_hub_screen.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import '../../../helpers/fakes.dart';

String _iso(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// A trip whose dates are [startDays]/[endDays] from today (negative = past).
PlannedAbsence _trip({
  required String id,
  required int startDays,
  required int endDays,
  required bool? own,
  String? declarer,
}) {
  final now = DateTime.now();
  return PlannedAbsence(
    id: id,
    userId: 'u',
    startsOn: _iso(now.add(Duration(days: startDays))),
    endsOn: _iso(now.add(Duration(days: endDays))),
    provenance: 'user_declared',
    status: 'active',
    petIds: const ['p'],
    isOwnAbsence: own,
    declarerDisplayName: declarer,
  );
}

AwayPlanReadiness _readiness({
  required String carerState,
  required String careState,
  int reviewCount = 0,
}) {
  final carerAll = carerState == 'all_have_carers';
  return AwayPlanReadiness(
    carerCoverage: CarerCoverageFact(
      state: carerState,
      petsWithCarer: carerAll ? 1 : 0,
      petsTotal: 1,
      copyKey: carerAll
          ? 'awayPlanningCarerCoverageAllHaveCarers'
          : 'awayPlanningCarerCoverageNoneHaveCarers',
    ),
    careCoverage: CareCoverageFact(
      policyVersion: 'v1',
      coverageState: careState,
      reasonCodes: const [],
      reassuranceAvailable: false,
      copyKey: switch (careState) {
        'has_items_to_review' => 'careContextCoverageHasItemsToReview',
        'indeterminate' => 'careContextCoverageIndeterminate',
        _ => 'careContextCoverageNoUnresolved',
      },
      copyCount: careState == 'has_items_to_review' ? reviewCount : null,
    ),
    tileCopy: const AwayPlanTileCopy(source: 'test', copyKey: 'test'),
  );
}

AppLocalizations _l(WidgetTester t) =>
    AppLocalizations.of(t.element(find.byType(PlannedAbsenceHubScreen)))!;

Future<void> _pump(
  WidgetTester t, {
  required List<PlannedAbsence> absences,
  String location = '/pc/away',
  Future<AwayPlanReadiness> Function(String id)? readinessFor,
  List<String>? readinessCalls,
}) async {
  // ListView builds lazily: a tall surface lays out every card for find.byKey.
  t.view.physicalSize = const Size(800, 3200);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.resetPhysicalSize);
  addTearDown(t.view.resetDevicePixelRatio);
  final router = GoRouter(
    initialLocation: location,
    routes: [
      GoRoute(
        path: '/pc/away',
        builder: (c, s) => const PlannedAbsenceHubScreen(),
      ),
    ],
  );
  await t.pumpWidget(
    ProviderScope(
      overrides: [
        plannedAbsencesListProvider.overrideWith((ref) async => absences),
        petListProvider.overrideWith(
          () => TestPetListNotifier(const [
            Pet(id: 'p', name: 'Buddy', species: 'dog'),
          ]),
        ),
        awayPlanReadinessProvider.overrideWith((ref, id) async {
          readinessCalls?.add(id);
          final load = readinessFor;
          if (load != null) return load(id);
          return _readiness(
            carerState: 'all_have_carers',
            careState: 'no_unresolved_items',
          );
        }),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
      ),
    ),
  );
  await t.pumpAndSettle();
}

void main() {
  testWidgets(
    'active trips from both ownership groups sit above the blocks, once each, by end date',
    (t) async {
      await _pump(
        t,
        absences: [
          _trip(id: 'own-up', startDays: 5, endDays: 10, own: true),
          _trip(id: 'own-active', startDays: -1, endDays: 1, own: true),
          _trip(
            id: 'sam-active',
            startDays: -2,
            endDays: 3,
            own: false,
            declarer: 'Sam',
          ),
          _trip(id: 'anon-active', startDays: 0, endDays: 2, own: false),
          _trip(
            id: 'sam-past',
            startDays: -20,
            endDays: -15,
            own: false,
            declarer: 'Sam',
          ),
        ],
      );
      final l = _l(t);

      expect(find.text(l.careContextHubActiveNow), findsOneWidget);
      for (final id in [
        'own-up',
        'own-active',
        'sam-active',
        'anon-active',
        'sam-past',
      ]) {
        expect(find.byKey(Key('planned_absence_hub_card_$id')), findsOneWidget);
      }

      double top(String id) =>
          t.getTopLeft(find.byKey(Key('planned_absence_hub_card_$id'))).dy;
      final yourHeading = t
          .getTopLeft(
            find.byKey(const Key('planned_absence_hub_your_absences_heading')),
          )
          .dy;
      final otherHeading = t
          .getTopLeft(
            find.byKey(const Key('planned_absence_hub_other_absences_heading')),
          )
          .dy;
      // Ascending end date: own-active (+1), anon-active (+2), sam-active (+3).
      expect(top('own-active'), lessThan(top('anon-active')));
      expect(top('anon-active'), lessThan(top('sam-active')));
      expect(top('sam-active'), lessThan(yourHeading));
      expect(yourHeading, lessThan(top('own-up')));
      expect(otherHeading, greaterThan(top('own-up')));

      // Traveller lines: owned active trip, named co-visible, unnamed co-visible.
      expect(find.text(l.careContextTravellerYouAway), findsOneWidget);
      expect(
        find.text(l.careContextTravellerNameAway('Sam')),
        findsNWidgets(2),
      );
      expect(find.text(l.careContextTravellerOtherAway), findsOneWidget);
    },
  );

  testWidgets(
    'active-only result shows no ownership headings but keeps the add action',
    (t) async {
      await _pump(
        t,
        absences: [
          _trip(id: 'own-active', startDays: -1, endDays: 1, own: true),
        ],
      );
      final l = _l(t);

      expect(find.text(l.careContextHubActiveNow), findsOneWidget);
      expect(find.text(l.careContextHubYourAbsences), findsNothing);
      expect(find.text(l.careContextHubOtherPeoplesAbsences), findsNothing);
      expect(find.byKey(const Key('planned_absence_hub_add')), findsOneWidget);
      expect(find.text(l.careAwayPlanFabLabel), findsOneWidget);
      expect(find.byIcon(Icons.flight_takeoff), findsOneWidget);
      expect(find.byIcon(Icons.add_circle), findsOneWidget);
    },
  );

  testWidgets(
    'readiness facts only on active cards; a failed card shows its own unavailable line',
    (t) async {
      final calls = <String>[];
      await _pump(
        t,
        absences: [
          _trip(id: 'a-own', startDays: -1, endDays: 1, own: true),
          _trip(
            id: 'b-sam',
            startDays: -1,
            endDays: 2,
            own: false,
            declarer: 'Sam',
          ),
          _trip(id: 'c-anon', startDays: -1, endDays: 3, own: false),
          _trip(id: 'd-clear', startDays: -1, endDays: 4, own: true),
          _trip(id: 'u-up', startDays: 5, endDays: 10, own: true),
          _trip(id: 'p-past', startDays: -20, endDays: -15, own: false),
        ],
        readinessCalls: calls,
        readinessFor: (id) async {
          switch (id) {
            case 'a-own':
              return _readiness(
                carerState: 'none_have_carers',
                careState: 'has_items_to_review',
                reviewCount: 2,
              );
            case 'b-sam':
              return _readiness(
                carerState: 'all_have_carers',
                careState: 'indeterminate',
              );
            case 'c-anon':
              throw StateError('readiness unavailable');
            default:
              return _readiness(
                carerState: 'all_have_carers',
                careState: 'no_unresolved_items',
              );
          }
        },
      );
      final l = _l(t);

      // Readiness is read for active trips only: no requests for upcoming or past.
      expect(calls.toSet(), {'a-own', 'b-sam', 'c-anon', 'd-clear'});
      expect(calls, isNot(contains('u-up')));
      expect(calls, isNot(contains('p-past')));

      expect(
        find.text(l.awayPlanningCarerCoverageNoneHaveCarers),
        findsOneWidget,
      );
      expect(
        find.text(l.careContextCoverageHasItemsToReview(2)),
        findsOneWidget,
      );
      expect(find.text(l.careContextCoverageIndeterminate), findsOneWidget);
      expect(
        find.byKey(const Key('planned_absence_hub_facts_unavailable_c-anon')),
        findsOneWidget,
      );
      expect(find.text(l.awayHubDetailsUnavailable), findsOneWidget);
      // The failing card does not hide the others.
      expect(
        find.byKey(const Key('planned_absence_hub_card_d-clear')),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('planned_absence_hub_card_u-up')),
        findsOneWidget,
      );
    },
  );

  testWidgets('?pet= does not scope the hub', (t) async {
    await _pump(
      t,
      location: '/pc/away?pet=p2',
      absences: [
        _trip(id: 'own-active', startDays: -1, endDays: 1, own: true),
        _trip(id: 'own-up', startDays: 5, endDays: 10, own: true),
      ],
    );
    expect(
      find.byKey(const Key('planned_absence_hub_card_own-active')),
      findsOneWidget,
    );
    expect(
      find.byKey(const Key('planned_absence_hub_card_own-up')),
      findsOneWidget,
    );
  });

  testWidgets('a failed trip list shows retry and no plan action', (t) async {
    final router = GoRouter(
      initialLocation: '/pc/away',
      routes: [
        GoRoute(
          path: '/pc/away',
          builder: (c, s) => const PlannedAbsenceHubScreen(),
        ),
      ],
    );
    await t.pumpWidget(
      ProviderScope(
        overrides: [
          plannedAbsencesListProvider.overrideWith(
            (ref) async => throw StateError('offline'),
          ),
          petListProvider.overrideWith(
            () => TestPetListNotifier(const [
              Pet(id: 'p', name: 'Buddy', species: 'dog'),
            ]),
          ),
        ],
        child: MaterialApp.router(
          routerConfig: router,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
        ),
      ),
    );
    await t.pumpAndSettle();

    expect(find.byKey(const Key('planned_absence_hub_retry')), findsOneWidget);
    expect(
      find.byKey(const Key('planned_absence_hub_empty_action')),
      findsNothing,
    );
  });
}
