import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_shell_home_content.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_operations_desk_layout.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/controllers/pet_list_controller.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_dashboard_contextual_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_my_pets_section.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_recommendation.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_safeguard.dart';
import 'package:pet_profile_app/features/pet_care/presentation/providers/pet_care_presentation_providers.dart';
import 'package:pet_profile_app/features/pet_care/progression/domain/entities/care_pending_moment.dart';
import 'package:pet_profile_app/features/pet_care/progression/domain/repositories/care_progression_moments_repository.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/care_family.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/away_planning_dashboard_tile_state.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/providers/care_context_providers.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
import 'package:pet_profile_app/features/people/application/people_providers.dart';
import 'package:pet_profile_app/features/people/domain/entities/roster.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../../helpers/fakes.dart';

/// Stub so milestone-card tests never reach the real acknowledgement endpoint.
class _NoopMomentsRepository implements CareProgressionMomentsRepository {
  @override
  Future<CarePendingMomentsResponse> getPendingMoments(String petId) =>
      throw UnimplementedError();

  @override
  Future<void> acknowledgePresented({
    required String petId,
    required String bundleId,
  }) async {}
}

void main() {
  final pets = List.generate(
    6,
    (i) => Pet(id: 'pet-$i', name: 'Pet $i', species: 'Dog', breed: 'Mix'),
  );

  Widget buildDashboard({
    List<Pet>? petList,
    HealthEntriesNotifier? healthNotifier,
    Locale? locale,
    TextScaler textScaler = TextScaler.noScaling,
    AsyncValue<PetCareDashboardContextualSlot?>? contextualSlot,
    CareProgressionMomentsRepository? momentsRepository,
  }) {
    final list = petList ?? pets;
    final resolvedHealthNotifier =
        healthNotifier ?? FakeHealthEntriesNotifier();
    return ProviderScope(
      key: ValueKey(resolvedHealthNotifier),
      overrides: [
        authProvider.overrideWith((ref) => FakeAuthNotifier()),
        petListProvider.overrideWith(() => TestPetListNotifier(list)),
        rosterProvider.overrideWith(
          () => _TestRosterNotifier(
            const Roster(households: [], contacts: [], pendingInvites: []),
          ),
        ),
        peopleHouseholdsProvider.overrideWith((ref) async => []),
        healthEntriesNotifierProvider.overrideWith(
          () => resolvedHealthNotifier,
        ),
        awayPlanningDashboardTileProvider.overrideWith(
          (ref) async => AwayPlanningDashboardTileState.prompt,
        ),
        if (momentsRepository != null)
          careProgressionMomentsRepositoryProvider.overrideWithValue(
            momentsRepository,
          ),
        if (contextualSlot != null)
          petDashboardCareContextualSlotProvider.overrideWith(
            (ref, petIds) => contextualSlot,
          ),
      ],
      child: MaterialApp(
        locale: locale,
        theme: AppTheme.lightTheme.copyWith(
          splashFactory: NoSplash.splashFactory,
        ),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: MediaQuery(
            data: MediaQueryData(textScaler: textScaler),
            child: PetCareShellHomeContent(
              allPets: list,
              controller: PetListController(),
            ),
          ),
        ),
      ),
    );
  }

  testWidgets('dashboard presents pets, care, people, and foster context', (
    tester,
  ) async {
    await tester.pumpWidget(buildDashboard());
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('pet_care_dashboard_pet_preview')),
      findsOneWidget,
    );
    expect(find.text('Care due today'), findsOneWidget);
    expect(find.text('Away planning'), findsOneWidget);
    expect(find.text('CONTACTS'), findsNothing);
    expect(find.text('All absences'), findsOneWidget);
    expect(find.byKey(const Key('planned_absence_entry_tile')), findsOneWidget);
    expect(find.text("I'll be away"), findsOneWidget);
    expect(find.byKey(const Key('pet_care_dashboard_add_care')), findsNothing);
    expect(find.byKey(const Key('pet_care_dashboard_add_vet')), findsNothing);
    expect(
      find.byKey(const Key('pet_care_dashboard_empty_care_action')),
      findsOneWidget,
    );
    expect(find.text('See all'), findsNothing);
    expect(
      find.byKey(const Key('pet_care_dashboard_care_section')),
      findsOneWidget,
    );
    expect(find.text('Pending foster placements'), findsNothing);
    expect(find.text('Pending Shares'), findsNothing);
    expect(find.byKey(const Key('pet_care_today_orientation')), findsOneWidget);
    expect(find.text('Today'), findsOneWidget);
  });

  /// Each slot card must sit inside the capped desk column and share its left
  /// edge, so it lines up with the pet rail and sections below.
  void expectBoxedToDeskColumn(WidgetTester tester, Finder card) {
    final columnFinder = find.byKey(
      const Key('pet_care_operations_desk_content'),
    );
    expect(
      tester.getSize(card).width,
      lessThanOrEqualTo(PetCareOperationsDeskLayout.maxContentWidth),
    );
    expect(tester.getTopLeft(card).dx, tester.getTopLeft(columnFinder).dx);
  }

  testWidgets('care agenda sits above Agatha suggestion on the dashboard', (
    tester,
  ) async {
    await tester.pumpWidget(
      buildDashboard(
        contextualSlot: AsyncData(
          PetCareDashboardSuggestionSlot(
            petId: 'pet-0',
            recommendation: const CareRecommendation(
              id: 'rec-order',
              petId: 'pet-0',
              careFamily: CareFamily.weightMonitoring,
              suggestionKey: 'weight_monitoring_rhythm',
              status: CareRecommendationStatus.pending,
              engineVersion: '1.0.0',
              knowledgeVersion: '1.0.0',
              suggestedName: 'Weight check',
              suggestedFrequency: 'yearly',
              suggestedFrequencyInterval: 1,
              rationaleKey: 'careSuggestionWeightMonitoringWhy',
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final careY = tester.getTopLeft(find.text('Care due today')).dy;
    final suggestionY = tester
        .getTopLeft(find.byKey(const Key('care_suggestion_card_rec-order')))
        .dy;
    expect(careY, lessThan(suggestionY));
  });

  testWidgets(
    'Agatha suggestion card is boxed to the desk column, not the viewport',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1440, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await tester.pumpWidget(
        buildDashboard(
          contextualSlot: AsyncData(
            PetCareDashboardSuggestionSlot(
              petId: 'pet-0',
              recommendation: const CareRecommendation(
                id: 'rec-slot',
                petId: 'pet-0',
                careFamily: CareFamily.weightMonitoring,
                suggestionKey: 'weight_monitoring_rhythm',
                status: CareRecommendationStatus.pending,
                engineVersion: '1.0.0',
                knowledgeVersion: '1.0.0',
                suggestedName: 'Weight check',
                suggestedFrequency: 'yearly',
                suggestedFrequencyInterval: 1,
                rationaleKey: 'careSuggestionWeightMonitoringWhy',
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expectBoxedToDeskColumn(
        tester,
        find.byKey(const Key('care_suggestion_card_rec-slot')),
      );
    },
  );

  group('Agatha recommends avatar (real dashboard wiring)', () {
    PetCareDashboardSuggestionSlot slotFor(String petId) =>
        PetCareDashboardSuggestionSlot(
          petId: petId,
          recommendation: CareRecommendation(
            id: 'rec-$petId',
            petId: petId,
            careFamily: CareFamily.weightMonitoring,
            suggestionKey: 'weight_monitoring_rhythm',
            status: CareRecommendationStatus.pending,
            engineVersion: '1.0.0',
            knowledgeVersion: '1.0.0',
            suggestedName: 'Weight check',
            suggestedFrequency: 'yearly',
            suggestedFrequencyInterval: 1,
            rationaleKey: 'careSuggestionWeightMonitoringWhy',
          ),
        );

    Future<void> expectCardAvatar(
      WidgetTester tester,
      Pet pet,
      String emoji,
    ) async {
      await tester.pumpWidget(
        buildDashboard(
          petList: [pet],
          contextualSlot: AsyncData(slotFor(pet.id)),
        ),
      );
      await tester.pumpAndSettle();
      final card = find.byKey(Key('care_suggestion_card_rec-${pet.id}'));
      expect(card, findsOneWidget);
      expect(
        find.descendant(of: card, matching: find.text(emoji)),
        findsOneWidget,
      );
      expect(
        find.descendant(of: card, matching: find.byType(Image)),
        findsNothing,
        reason: 'no stock photo in the recommendation avatar',
      );
    }

    testWidgets('cat without a photo shows the cat illustration', (
      tester,
    ) async {
      await expectCardAvatar(
        tester,
        const Pet(id: 'cat-1', name: 'Miso', species: 'Cat'),
        '🐱',
      );
    });

    testWidgets('dog without a photo shows the dog illustration', (
      tester,
    ) async {
      await expectCardAvatar(
        tester,
        const Pet(id: 'dog-1', name: 'Rex', species: 'Dog'),
        '🐕',
      );
    });

    testWidgets('unrecognised species is neutral, not stock art', (
      tester,
    ) async {
      await tester.pumpWidget(
        buildDashboard(
          petList: const [Pet(id: 'x-1', name: 'Axel', species: 'Axolotl')],
          contextualSlot: AsyncData(slotFor('x-1')),
        ),
      );
      await tester.pumpAndSettle();
      final card = find.byKey(const Key('care_suggestion_card_rec-x-1'));
      expect(
        find.descendant(of: card, matching: find.byIcon(Icons.image_outlined)),
        findsOneWidget,
      );
      expect(
        find.descendant(of: card, matching: find.byType(Image)),
        findsNothing,
      );
    });
  });

  testWidgets('safeguard card is boxed to the desk column', (tester) async {
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      buildDashboard(
        contextualSlot: AsyncData(
          PetCareDashboardSafeguardSlot(
            petId: 'pet-0',
            petName: 'Pet 0',
            safeguard: CareSafeguard(
              id: 'sg-dash',
              petId: 'pet-0',
              safeguardType: 'weight_change',
              safeguardKey: 'unexplained_material_decline',
              status: 'active',
              policyVersion: '1.0.0',
              copyKey: 'careSafeguardWeightTrendDown',
              evidence: const {'direction': 'down', 'delta_pct': 25.0},
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expectBoxedToDeskColumn(
      tester,
      find.byKey(const Key('care_safeguard_card_sg-dash')),
    );
  });

  testWidgets('milestone card is boxed to the desk column', (tester) async {
    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final achievedAt = DateTime.utc(2026, 11, 1);
    await tester.pumpWidget(
      buildDashboard(
        momentsRepository: _NoopMomentsRepository(),
        contextualSlot: AsyncData(
          PetCareDashboardMilestoneSlot(
            petName: 'Pet 0',
            moment: CarePendingMoment(
              petId: 'pet-0',
              bundleId: 'bundle-dash',
              primaryMilestoneType: 'first_weight',
              includesFirstCare: false,
              achievedAt: achievedAt,
              milestones: [
                CareMilestoneSummary(
                  id: 'ms-dash',
                  milestoneType: 'first_weight',
                  careFamily: null,
                  achievedAt: achievedAt,
                  policyVersion: '1.0.0',
                  bundleId: 'bundle-dash',
                ),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expectBoxedToDeskColumn(
      tester,
      find.byKey(const Key('care_milestone_moment_card_bundle-dash')),
    );
  });

  testWidgets(
    'My Pets rail shows capped preview pets with eyebrow and All pets link',
    (tester) async {
      await tester.pumpWidget(buildDashboard());
      await tester.pumpAndSettle();

      expect(find.text('My pets'), findsOneWidget);
      expect(find.text('All pets'), findsOneWidget);
      expect(find.text('Pet 0'), findsOneWidget);
      expect(find.text('Pet 3'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(PetCareMyPetsSection),
          matching: find.text('Pet 5'),
        ),
        findsNothing,
      );
      expect(
        find.descendant(
          of: find.byType(PetCareMyPetsSection),
          matching: find.byType(ListView),
        ),
        findsOneWidget,
      );
    },
  );

  testWidgets('keeps the add-pet action available when no pets exist', (
    tester,
  ) async {
    await tester.pumpWidget(buildDashboard(petList: []));
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('pet_care_dashboard_pet_preview')),
      findsOneWidget,
    );
    expect(find.byKey(const Key('pet_care_dashboard_add_pet')), findsOneWidget);
    expect(find.text('Away planning'), findsNothing);
    expect(find.byKey(const Key('planned_absence_entry_tile')), findsNothing);
  });

  testWidgets('places away planning below care actions on narrow', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(375, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(buildDashboard());
    await tester.pumpAndSettle();

    final careY = tester.getTopLeft(find.text('Care due today')).dy;
    final awayY = tester.getTopLeft(find.text('Away planning')).dy;

    expect(careY, lessThan(awayY));
  });

  testWidgets('stacks all desk sections in one column on wide screens', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 900);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(buildDashboard());
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('pet_care_desk_primary_section_card')),
      findsOneWidget,
    );

    final careLeft = tester.getTopLeft(find.text('Care due today')).dx;
    final awayLeft = tester.getTopLeft(find.text('Away planning')).dx;
    final awayY = tester.getTopLeft(find.text('Away planning')).dy;
    final careY = tester.getTopLeft(find.text('Care due today')).dy;

    expect(awayY, greaterThan(careY));
    expect(awayLeft, closeTo(careLeft, 0.5));
  });

  testWidgets('keeps loading and error states within Care', (tester) async {
    await tester.pumpWidget(
      buildDashboard(healthNotifier: _LoadingHealthEntriesNotifier()),
    );
    await tester.pump();
    expect(find.byKey(const Key('pet_care_dashboard_add_care')), findsNothing);

    final errorNotifier = _RetryingErrorHealthEntriesNotifier();
    await tester.pumpWidget(buildDashboard(healthNotifier: errorNotifier));
    await tester.pump();
    await tester.pump();
    expect(find.text('We couldn\'t load care right now.'), findsOneWidget);
    await tester.tap(find.text('Retry'));
    expect(errorNotifier.refreshCalls, 1);
  });

  testWidgets(
    'uses one natural scroll view and the correct layout across desk widths',
    (tester) async {
      const widths = [
        320.0,
        375.0,
        414.0,
        768.0,
        899.0,
        900.0,
        901.0,
        1280.0,
        1440.0,
      ];

      for (final width in widths) {
        await tester.binding.setSurfaceSize(Size(width, 800));
        await tester.pumpWidget(buildDashboard());
        await tester.pumpAndSettle();

        expect(find.byType(SingleChildScrollView), findsOneWidget);
        expect(
          find.byKey(const Key('pet_care_operations_desk_content')),
          findsOneWidget,
        );
        expect(tester.takeException(), isNull);
      }
      addTearDown(() => tester.binding.setSurfaceSize(null));
    },
  );

  testWidgets(
    'bounds desktop content and keeps actions reachable at 200% text',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1440, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await tester.pumpWidget(buildDashboard());
      await tester.pumpAndSettle();
      expect(
        tester
            .getSize(find.byKey(const Key('pet_care_operations_desk_content')))
            .width,
        lessThanOrEqualTo(PetCareOperationsDeskLayout.maxContentWidth),
      );
      // Floats to the start edge: content begins at the 32px desktop gutter.
      expect(
        tester
            .getTopLeft(
              find.byKey(const Key('pet_care_operations_desk_content')),
            )
            .dx,
        closeTo(32, 0.5),
      );

      await tester.binding.setSurfaceSize(const Size(320, 700));
      await tester.pumpWidget(
        buildDashboard(
          locale: const Locale('fr'),
          textScaler: const TextScaler.linear(2),
        ),
      );
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Tous les animaux'),
        120,
        scrollable: find.byWidgetPredicate(
          (widget) =>
              widget is Scrollable &&
              widget.axisDirection == AxisDirection.down,
        ),
      );

      expect(
        find.byKey(const Key('pet_care_dashboard_add_care')),
        findsNothing,
      );
      expect(find.text('Tous les animaux'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}

class _TestRosterNotifier extends RosterNotifier {
  _TestRosterNotifier(this.roster);

  final Roster roster;

  @override
  Future<Roster> build() async => roster;
}

class _LoadingHealthEntriesNotifier extends HealthEntriesNotifier {
  final _completer = Completer<List<HealthEntry>>();

  @override
  Future<List<HealthEntry>> build() => _completer.future;
}

class _RetryingErrorHealthEntriesNotifier extends HealthEntriesNotifier {
  int refreshCalls = 0;

  @override
  Future<List<HealthEntry>> build() async =>
      throw StateError('Care service unavailable');

  @override
  Future<void> refresh() async {
    refreshCalls++;
  }
}
