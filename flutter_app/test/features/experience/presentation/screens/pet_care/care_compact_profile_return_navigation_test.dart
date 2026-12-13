// Compact Care profile return via production navigation hooks (#2975, 02C).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/screens/widgets/pet_care_global_events_filters.dart';
import 'package:pet_profile_app/core/providers/shared_preferences_provider.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/experience/domain/services/experience_eligibility.dart';
import 'package:pet_profile_app/features/experience/presentation/providers/experience_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/account_screen.dart';
import 'package:pet_profile_app/features/notifications/presentation/providers/notification_providers.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../../../helpers/fakes.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/care_compact_profile_return.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_filters.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_slots.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_events_screen.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'compact/care_compact_test_helpers.dart';

final _rexLink = '/pc/events?pet=${rex.id}';

Widget _profileReturnApp({
  required GoRouter router,
  List<Override> extraOverrides = const [],
  bool flag = true,
  List<Pet> pets = const [rex, luna, milo],
}) {
  return ProviderScope(
    overrides: [
      careFirstCompactEnabledProvider.overrideWithValue(flag),
      ...careFirstCompactNavigationOverrides(),
      careScopeAccountIdProvider.overrideWithValue('account-1'),
      petListProvider.overrideWith(() => TestPetListNotifier(pets)),
      healthEntriesNotifierProvider.overrideWith(
        () => TestFixedEntriesNotifier(const []),
      ),
      ...guardianEventsTestOverrides,
      ...extraOverrides,
    ],
    child: MaterialApp.router(
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      routerConfig: router,
    ),
  );
}

GoRouter _careRouter({
  String initialLocation = '/pc/events',
  List<Pet> pets = const [rex, luna, milo],
  PetListNotifier Function()? petsNotifierFactory,
  void Function(WidgetRef ref)? onAddSaved,
}) {
  return GoRouter(
    initialLocation: initialLocation,
    routes: [
      GoRoute(
        path: '/pc/events',
        builder: (context, state) => const PetCareEventsScreen(),
      ),
      GoRoute(
        path: '/pc/home',
        builder: (_, __) => const Scaffold(body: Text('Home')),
      ),
      GoRoute(path: '/account', builder: (_, __) => const AccountScreen()),
      GoRoute(
        path: '/pc/pets',
        builder: (_, __) => const Scaffold(body: Text('Manage pets')),
      ),
      GoRoute(
        path: '/add',
        builder: (context, state) {
          return Scaffold(
            body: Center(
              child: FilledButton(
                key: const Key('add_pet_save'),
                onPressed: () {
                  final returnTo = shellReturnToFromState(state);
                  if (context.canPop()) {
                    context.pop();
                    return;
                  }
                  if (returnTo != null) {
                    context.go(returnTo);
                  }
                },
                child: const Text('Save'),
              ),
            ),
          );
        },
      ),
      GoRoute(
        path: '/pet/:petId',
        builder: (context, state) {
          final returnTo = shellReturnToFromState(state);
          return Scaffold(
            appBar: AppBar(
              leading: IconButton(
                key: const Key('pet_profile_back'),
                icon: const Icon(Icons.arrow_back),
                onPressed: () => handleShellBack(
                  context,
                  returnTo: returnTo,
                  defaultPath: '/pc/home',
                ),
              ),
            ),
            body: Text('Pet ${state.pathParameters['petId']}'),
          );
        },
      ),
    ],
  );
}

Future<void> _pumpCare(
  WidgetTester tester, {
  String location = '/pc/events',
  List<Pet> pets = const [rex, luna, milo],
  List<HealthEntry> entries = const [],
  CareCompactSlots? slots,
  PetListNotifier Function()? petsNotifierFactory,
}) async {
  setViewport(tester, 599, height: 1400);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        careFirstCompactEnabledProvider.overrideWithValue(true),
        ...careFirstCompactNavigationOverrides(),
        if (slots != null) careCompactSlotsProvider.overrideWithValue(slots),
        careScopeAccountIdProvider.overrideWithValue('account-1'),
        petListProvider.overrideWith(
          petsNotifierFactory ?? () => TestPetListNotifier(pets),
        ),
        healthEntriesNotifierProvider.overrideWith(
          () => TestFixedEntriesNotifier(entries),
        ),
        ...guardianEventsTestOverrides,
      ],
      child: MaterialApp.router(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        routerConfig: _careRouter(initialLocation: location, pets: pets),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

CareScopeState _scope(WidgetTester tester) =>
    readProvider(tester, careScopeControllerProvider);

void main() {
  group('compact Care profile return navigation', () {
    testWidgets('normal Back pops and clears the snapshot without restore', (
      tester,
    ) async {
      await _pumpCare(
        tester,
        location: _rexLink,
        slots: CareCompactSlots(
          selector: (context, seam) => TextButton(
            key: const Key('open_rex_profile'),
            onPressed: () => openPetDetail(context, rex.id),
            child: const Text('Open Rex'),
          ),
        ),
        entries: [
          scheduledEntry(id: 'due', petId: rex.id, name: 'Walk', dueInDays: 0),
        ],
      );
      expect(_scope(tester).scope, CareScope.pet(rex.id));

      await tester.tap(find.byKey(const Key('open_rex_profile')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('pet_profile_back')), findsOneWidget);

      await tester.tap(find.byKey(const Key('pet_profile_back')));
      await tester.pumpAndSettle();

      expect(find.byType(PetCareEventsScreen), findsOneWidget);
      expect(_scope(tester).scope, CareScope.pet(rex.id));
      expect(
        readProvider(tester, careCompactProfileReturnHoldProvider),
        isNull,
      );
    });

    testWidgets('fallback Back restores scope, filters and link prime', (
      tester,
    ) async {
      setViewport(tester, 599, height: 1400);
      final router = _careRouter(initialLocation: _rexLink);
      await tester.pumpWidget(_profileReturnApp(router: router));
      await tester.pumpAndSettle();

      final container = ProviderScope.containerOf(
        tester.element(find.byType(PetCareEventsScreen)),
      );
      container
          .read(careCompactListFiltersProvider.notifier)
          .set(
            const PetCareGlobalEventsFilters(
              cohorts: {PetCareEventsCohortFilter.fosterPets},
            ),
          );
      container
          .read(careScopeControllerProvider.notifier)
          .select(CareScope.pet(rex.id));
      await tester.pumpAndSettle();

      maybeCaptureCompactCareProfileReturn(
        tester.element(find.byType(PetCareEventsScreen)),
      );
      expect(container.read(careCompactProfileReturnHoldProvider), isNotNull);

      container
          .read(careScopeControllerProvider.notifier)
          .select(const CareScope.all());
      container.read(careCompactListFiltersProvider.notifier).reset();

      // Deep-linked pet detail (no stack): back uses go + restore hook.
      router.go('/pet/${rex.id}?returnTo=${Uri.encodeComponent(_rexLink)}');
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('pet_profile_back')));
      await tester.pumpAndSettle();

      expect(_scope(tester).scope, CareScope.pet(rex.id));
      expect(container.read(careCompactListFiltersProvider).cohorts, {
        PetCareEventsCohortFilter.fosterPets,
      });
      expect(container.read(careCompactProfileReturnHoldProvider), isNull);
      expect(container.read(careCompactProfileReturnLinkPrimeProvider), isNull);
    });

    testWidgets('stale snapshot does not restore into a different Care entry', (
      tester,
    ) async {
      final lunaLink = '/pc/events?pet=${luna.id}';
      setViewport(tester, 599, height: 1400);
      final router = _careRouter(initialLocation: lunaLink);
      await tester.pumpWidget(_profileReturnApp(router: router));
      await tester.pumpAndSettle();

      final container = ProviderScope.containerOf(
        tester.element(find.byType(PetCareEventsScreen)),
      );
      expect(_scope(tester).scope, CareScope.pet(luna.id));
      maybeCaptureCompactCareProfileReturn(
        tester.element(find.byType(PetCareEventsScreen)),
      );
      router.go('/pet/${rex.id}?returnTo=${Uri.encodeComponent('/pc/events')}');
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('pet_profile_back')));
      await tester.pumpAndSettle();

      expect(_scope(tester).scope, isNot(CareScope.pet(luna.id)));
      expect(container.read(careCompactProfileReturnHoldProvider), isNull);
    });

    testWidgets('first pet Add returns to the Care list', (tester) async {
      final mutable = MutablePetListNotifier(const []);
      await _pumpCare(
        tester,
        pets: const [],
        petsNotifierFactory: () => mutable,
      );
      expect(find.byKey(const Key('care_compact_add_pet')), findsOneWidget);

      await tester.tap(find.byKey(const Key('care_compact_add_pet')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('add_pet_save')), findsOneWidget);

      mutable.replace(const [rex]);
      await tester.tap(find.byKey(const Key('add_pet_save')));
      await tester.pumpAndSettle();

      expect(find.byType(PetCareEventsScreen), findsOneWidget);
      expect(find.byKey(const Key('care_compact_no_pets')), findsNothing);
    });

    testWidgets('account Manage pets at 599 with flag on', (tester) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      setViewport(tester, 599);
      final router = GoRouter(
        initialLocation: '/account',
        routes: [
          GoRoute(path: '/account', builder: (_, __) => const AccountScreen()),
          GoRoute(
            path: '/pc/pets',
            builder: (_, __) => const Scaffold(body: Text('Manage pets')),
          ),
        ],
      );
      await tester.pumpWidget(
        _profileReturnApp(
          router: router,
          extraOverrides: [
            sharedPreferencesProvider.overrideWithValue(prefs),
            authProvider.overrideWith((ref) => FakeAuthNotifier()),
            experienceEligibilityProvider.overrideWith(
              (ref) => AsyncValue.data(
                ExperienceEligibilityRules.compute(
                  pets: const [],
                  orgMembershipCount: 0,
                ),
              ),
            ),
            combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
            guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
            orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
          ],
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('account_manage_pets')), findsOneWidget);
      await tester.tap(find.byKey(const Key('account_manage_pets')));
      await tester.pumpAndSettle();
      expect(find.text('Manage pets'), findsOneWidget);
    });

    testWidgets('account omits Manage pets at 599 when flag is off', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      setViewport(tester, 599);
      final router = GoRouter(
        initialLocation: '/account',
        routes: [
          GoRoute(path: '/account', builder: (_, __) => const AccountScreen()),
        ],
      );
      await tester.pumpWidget(
        _profileReturnApp(
          router: router,
          flag: false,
          extraOverrides: [
            sharedPreferencesProvider.overrideWithValue(prefs),
            authProvider.overrideWith((ref) => FakeAuthNotifier()),
            experienceEligibilityProvider.overrideWith(
              (ref) => AsyncValue.data(
                ExperienceEligibilityRules.compute(
                  pets: const [],
                  orgMembershipCount: 0,
                ),
              ),
            ),
            combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
            guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
            orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
          ],
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('account_manage_pets')), findsNothing);
    });
  });
}
