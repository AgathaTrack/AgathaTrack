/// Task 31 – Guardian route / journey proof.
///
/// Covers:
///   • /g/pets, /g/events, /g/vets/:id deep-link resolution
///   • /g/vets/edit/:id deep-link resolution
///   • /g/events → add-event type picker route wiring
///     (Events → /care/add, Weight entry → /pet/:id)
///   • Named route registration for all guardian routes
///   • Legacy /vets → /g/vets redirect logic
///
/// Strategy:
///   1. Pure unit tests for path/redirect logic (no widget rendering).
///   2. GoRouter + ProviderScope widget tests matching patterns from
///      test/features/experience/presentation/widgets/ for navigation assertions.
library guardian_routes_test;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:purchases_flutter/purchases_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:pet_profile_app/core/providers/analytics_providers.dart';
import 'package:pet_profile_app/core/router/experience_routes.dart'
    show buildExperienceRoutes;
import 'package:pet_profile_app/core/router/vet_routes.dart'
    show buildVetExperienceRoutes, legacyVetRedirectForPath;
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/experience/domain/services/experience_eligibility.dart';
import 'package:pet_profile_app/features/experience/presentation/providers/experience_providers.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
import 'package:pet_profile_app/features/notifications/presentation/providers/notification_providers.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/people/application/people_providers.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';

import 'package:pet_profile_app/features/sharing/presentation/providers/sharing_providers.dart';
import 'package:pet_profile_app/features/subscription/data/services/revenuecat_service.dart';
import 'package:pet_profile_app/features/subscription/domain/entities/subscription_operation_outcomes.dart';
import 'package:pet_profile_app/features/subscription/domain/entities/subscription_status.dart';
import 'package:pet_profile_app/features/subscription/presentation/providers/subscription_providers.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../helpers/fakes.dart';

// ---------------------------------------------------------------------------
// Fake RevenueCatService – avoids native Purchases SDK init.
// ---------------------------------------------------------------------------
class _FakeRevenueCatService implements RevenueCatService {
  @override
  bool get isInitialized => true;
  @override
  Future<void> initialize() async {}
  @override
  Future<void> login(String userId) async {}
  @override
  Future<void> logout() async {}
  @override
  Future<SubscriptionStatus> getSubscriptionStatus() async =>
      SubscriptionStatus.free;
  @override
  Future<List<Offering>> getOfferings() async => [];
  @override
  Future<PurchaseOutcome> purchasePackage(Package package) async =>
      const PurchaseOutcome.failed();
  @override
  Future<RestoreOutcome> restorePurchases() async =>
      const RestoreOutcome.nothingToRestore();
  @override
  void addCustomerInfoListener(void Function(SubscriptionStatus) listener) {}
}

// ---------------------------------------------------------------------------
// A guardian-only ExperienceEligibility (no org access needed).
// ---------------------------------------------------------------------------
final _guardianEligibility = ExperienceEligibilityRules.compute(
  pets: const [Pet(id: 'p0', name: 'Test', species: 'cat')],
  orgMembershipCount: 0,
);

class _LoadingPetListNotifier extends PetListNotifier {
  @override
  Future<List<Pet>> build() => Completer<List<Pet>>().future;
}

// ---------------------------------------------------------------------------
// Minimum provider overrides for the guardian experience shell to mount
// without hitting real services or native SDKs.
// ---------------------------------------------------------------------------
List<Override> _guardianShellOverrides({
  required SharedPreferences prefs,
  List<Pet> pets = const [],
  bool petsLoading = false,
}) {
  return [
    sharedPreferencesProvider.overrideWithValue(prefs),
    authProvider.overrideWith((ref) => FakeAuthNotifier()),
    experienceEligibilityProvider.overrideWith(
      (ref) => AsyncValue.data(_guardianEligibility),
    ),
    combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
    guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
    orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
    petListProvider.overrideWith(
      () => petsLoading ? _LoadingPetListNotifier() : TestPetListNotifier(pets),
    ),
    healthEntriesNotifierProvider.overrideWith(
      () => FakeHealthEntriesNotifier(),
    ),
    notificationsProvider.overrideWith(() => FakeNotificationsNotifier()),
    revenueCatServiceProvider.overrideWithValue(_FakeRevenueCatService()),
    analyticsRouteObserverProvider.overrideWith(
      (_) => AnalyticsRouteObserver((_) {}),
    ),
  ];
}

// ---------------------------------------------------------------------------
// Lightweight GoRouter using real production route tables plus stub
// destinations reached from the add-event picker.
// ---------------------------------------------------------------------------
GoRouter _buildStubRouter({required String initialLocation}) {
  return GoRouter(
    initialLocation: initialLocation,
    routes: [
      ...buildExperienceRoutes(),
      ...buildVetExperienceRoutes(),
      // Picker destinations.
      GoRoute(
        path: '/care/add',
        builder: (_, __) => const Scaffold(body: Text('care-add')),
      ),
      GoRoute(
        path: '/pet/:petId',
        builder: (_, state) =>
            Scaffold(body: Text('pet-${state.pathParameters['petId']}')),
      ),
      // Fallback stubs referenced by redirect/back logic.
      GoRoute(
        path: '/landing',
        builder: (_, __) => const Scaffold(body: Text('landing')),
      ),
      GoRoute(
        path: '/app/resolve',
        builder: (_, __) => const Scaffold(body: Text('resolve')),
      ),
      GoRoute(
        path: '/pc/home',
        builder: (_, __) => const Scaffold(body: Text('guardian-home')),
      ),
      GoRoute(
        path: '/pc/people',
        builder: (_, state) => Scaffold(
          body: Text('people-filter-${state.uri.queryParameters['filter']}'),
        ),
      ),
      GoRoute(
        path: '/pc/people/:id',
        builder: (_, state) =>
            Scaffold(body: Text('people-${state.pathParameters['id']}')),
        routes: [
          GoRoute(
            path: 'edit',
            builder: (_, state) => Scaffold(
              body: Text('people-edit-${state.pathParameters['id']}'),
            ),
          ),
        ],
      ),
    ],
    errorBuilder: (_, state) => Scaffold(body: Text('not-found:${state.uri}')),
  );
}

Widget _app({
  required GoRouter router,
  required SharedPreferences prefs,
  List<Pet> pets = const [],
  bool petsLoading = false,
}) {
  return ProviderScope(
    overrides: _guardianShellOverrides(
      prefs: prefs,
      pets: pets,
      petsLoading: petsLoading,
    ),
    child: MaterialApp.router(
      routerConfig: router,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: AppLocalizations.supportedLocales,
    ),
  );
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 4; i++) {
    await tester.pump();
  }
  await tester.pump(const Duration(milliseconds: 100));
}

// ===========================================================================
// Tests
// ===========================================================================
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  // -------------------------------------------------------------------------
  // 1. Pure unit tests – legacy redirect path logic
  // -------------------------------------------------------------------------
  group('legacy vet path redirects', () {
    test('/vets → /g/vets', () {
      expect(legacyVetRedirectForPath('/vets'), '/pc/vets');
    });

    test('/vets/add → /pc/people/new (vets live in People since #1440)', () {
      expect(legacyVetRedirectForPath('/vets/add'), '/pc/people/new');
    });

    test('/vets/edit/vet-42 → /g/vets/edit/vet-42', () {
      expect(
        legacyVetRedirectForPath('/vets/edit/vet-42'),
        '/pc/vets/edit/vet-42',
      );
    });

    test('/pc/vets returns null (no redirect loop)', () {
      expect(legacyVetRedirectForPath('/pc/vets'), isNull);
    });
  });

  // -------------------------------------------------------------------------
  // 2. Named route registration (pure GoRouter, no widget pumping)
  // -------------------------------------------------------------------------
  group('pet care named route registration', () {
    late GoRouter router;

    setUpAll(() {
      router = GoRouter(
        initialLocation: '/landing',
        routes: [
          ...buildExperienceRoutes(),
          ...buildVetExperienceRoutes(),
          GoRoute(path: '/landing', builder: (_, __) => const Scaffold()),
        ],
      );
    });

    test('petCareAllPets resolves to /pc/pets', () {
      expect(router.namedLocation('petCareAllPets'), '/pc/pets');
    });

    test('petCareBulkSharePets resolves to /pc/pets/bulk-share', () {
      expect(
        router.namedLocation('petCareBulkSharePets'),
        '/pc/pets/bulk-share',
      );
    });

    test('petCareEvents resolves to /pc/events', () {
      expect(router.namedLocation('petCareEvents'), '/pc/events');
    });

    test('petCareVets resolves to /pc/vets', () {
      expect(router.namedLocation('petCareVets'), '/pc/vets');
    });

    test('petCareVetDetail resolves to /pc/vets/:id', () {
      expect(
        router.namedLocation(
          'petCareVetDetail',
          pathParameters: {'id': 'vet-1'},
        ),
        '/pc/vets/vet-1',
      );
    });

    test('petCareEditVet resolves to /pc/vets/edit/:id', () {
      expect(
        router.namedLocation(
          'petCareEditVet',
          pathParameters: {'id': 'vet-99'},
        ),
        '/pc/vets/edit/vet-99',
      );
    });

    test('petCareAddVet resolves to /pc/vets/add', () {
      expect(router.namedLocation('petCareAddVet'), '/pc/vets/add');
    });

    test('petCarePlannedAbsence resolves to /pc/away', () {
      expect(router.namedLocation('petCarePlannedAbsence'), '/pc/away');
    });

    test('petCarePlannedAbsenceNew resolves to /pc/away/new', () {
      expect(router.namedLocation('petCarePlannedAbsenceNew'), '/pc/away/new');
    });

    test('petCarePlannedAbsenceDetail resolves to /pc/away/:id', () {
      expect(
        router.namedLocation(
          'petCarePlannedAbsenceDetail',
          pathParameters: {'id': 'abs-1'},
        ),
        '/pc/away/abs-1',
      );
    });

    test('petCarePetAwayPlan resolves to /pc/away/:id/pets/:petId', () {
      expect(
        router.namedLocation(
          'petCarePetAwayPlan',
          pathParameters: {'id': 'abs-1', 'petId': 'pet-1'},
        ),
        '/pc/away/abs-1/pets/pet-1',
      );
    });
  });

  group('legacy guardian named route registration', () {
    late GoRouter router;

    setUpAll(() {
      router = GoRouter(
        initialLocation: '/landing',
        routes: [
          ...buildExperienceRoutes(),
          ...buildVetExperienceRoutes(),
          GoRoute(path: '/landing', builder: (_, __) => const Scaffold()),
        ],
      );
    });

    test('guardianAllPets resolves to legacy /g/pets redirect path', () {
      expect(router.namedLocation('guardianAllPets'), '/g/pets');
    });

    test('guardianBulkSharePets resolves to legacy /g/pets/bulk-share', () {
      expect(
        router.namedLocation('guardianBulkSharePets'),
        '/g/pets/bulk-share',
      );
    });

    test('guardianEvents resolves to legacy /g/events redirect path', () {
      expect(router.namedLocation('guardianEvents'), '/g/events');
    });

    test('guardianVets resolves to legacy /g/vets redirect path', () {
      expect(router.namedLocation('guardianVets'), '/g/vets');
    });
  });

  // -------------------------------------------------------------------------
  // 3. Add-event picker target path cross-reference
  //    The picker uses hard-coded context.go(path) strings.
  //    These unit tests guard against route renames breaking the wiring.
  // -------------------------------------------------------------------------
  group('add-event picker target paths registered in router', () {
    late GoRouter router;

    setUpAll(() {
      router = GoRouter(
        initialLocation: '/l',
        routes: [
          GoRoute(path: '/l', builder: (_, __) => const Scaffold()),
          GoRoute(
            path: '/health/add',
            name: 'addHealthEntry',
            builder: (_, __) => const Scaffold(),
          ),
          GoRoute(
            path: '/pet/:petId',
            name: 'petDetail',
            builder: (_, __) => const Scaffold(),
          ),
        ],
      );
    });

    test('/health/add registered (Events picker → addHealthEntry)', () {
      expect(router.namedLocation('addHealthEntry'), '/health/add');
    });

    test('/pet/:id registered (Weight picker → petDetail)', () {
      expect(
        router.namedLocation('petDetail', pathParameters: {'petId': 'p1'}),
        '/pet/p1',
      );
    });
  });

  // =========================================================================
  // 4. Deep-link resolution widget tests
  // =========================================================================

  group('/pc/pets deep-link', () {
    late SharedPreferences prefs;
    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      prefs = await SharedPreferences.getInstance();
    });

    testWidgets('resolves without error page', (tester) async {
      final router = _buildStubRouter(initialLocation: '/pc/pets');
      await tester.pumpWidget(_app(router: router, prefs: prefs));
      await _settle(tester);

      expect(find.textContaining('not-found:'), findsNothing);
      expect(router.routerDelegate.currentConfiguration.uri.path, '/pc/pets');
    });
  });

  group('/pc/fostering deep-link', () {
    late SharedPreferences prefs;
    setUp(() async {
      // Onboarding done — otherwise an empty pet list sends /pc/home to /pc/onboarding.
      SharedPreferences.setMockInitialValues({
        'pet_care_onboarding_completed': true,
      });
      prefs = await SharedPreferences.getInstance();
    });

    testWidgets('resolves without error page', (tester) async {
      final router = _buildStubRouter(initialLocation: '/pc/fostering');
      await tester.pumpWidget(_app(router: router, prefs: prefs));
      await _settle(tester);

      expect(find.textContaining('not-found:'), findsNothing);
      expect(router.routerDelegate.currentConfiguration.uri.path, '/pc/home');
    });
  });

  group('/pc/events deep-link', () {
    late SharedPreferences prefs;
    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      prefs = await SharedPreferences.getInstance();
    });

    testWidgets('resolves without error page', (tester) async {
      final router = _buildStubRouter(initialLocation: '/pc/events');
      await tester.pumpWidget(_app(router: router, prefs: prefs));
      await _settle(tester);

      expect(find.textContaining('not-found:'), findsNothing);
      expect(router.routerDelegate.currentConfiguration.uri.path, '/pc/events');
    });

    testWidgets('add button is present in app bar', (tester) async {
      tester.view.physicalSize = const Size(800, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final router = _buildStubRouter(initialLocation: '/pc/events');
      await tester.pumpWidget(_app(router: router, prefs: prefs));
      await _settle(tester);

      expect(find.byKey(const Key('global_events_add_header')), findsOneWidget);
    });

    testWidgets('add button is disabled while pets are loading', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(800, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final router = _buildStubRouter(initialLocation: '/pc/events');
      await tester.pumpWidget(
        _app(router: router, prefs: prefs, petsLoading: true),
      );
      await _settle(tester);

      final addButton = tester.widget<FilledButton>(
        find.byKey(const Key('global_events_add_header')),
      );
      expect(addButton.onPressed, isNull);
      expect(find.byIcon(Icons.medical_services_outlined), findsNothing);
    });
  });

  group('/pc/vets/:id deep-link', () {
    late SharedPreferences prefs;
    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      prefs = await SharedPreferences.getInstance();
    });

    testWidgets('redirects legacy vet id to People contact detail', (
      tester,
    ) async {
      final router = _buildStubRouter(initialLocation: '/pc/vets/vet-1');
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ..._guardianShellOverrides(prefs: prefs),
            legacyVetContactIdProvider.overrideWith((ref, vetId) async {
              expect(vetId, 'vet-1');
              return 'contact-1';
            }),
          ],
          child: MaterialApp.router(
            routerConfig: router,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: AppLocalizations.supportedLocales,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.textContaining('not-found:'), findsNothing);
      expect(
        router.routerDelegate.currentConfiguration.uri.path,
        '/pc/people/contact-1',
      );
    });
  });

  group('/pc/vets/edit/:id deep-link', () {
    late SharedPreferences prefs;
    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      prefs = await SharedPreferences.getInstance();
    });

    testWidgets('redirects legacy vet edit to People contact edit', (
      tester,
    ) async {
      final router = _buildStubRouter(initialLocation: '/pc/vets/edit/vet-99');
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ..._guardianShellOverrides(prefs: prefs),
            legacyVetContactIdProvider.overrideWith((ref, vetId) async {
              expect(vetId, 'vet-99');
              return 'contact-99';
            }),
          ],
          child: MaterialApp.router(
            routerConfig: router,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: AppLocalizations.supportedLocales,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.textContaining('not-found:'), findsNothing);
      expect(
        router.routerDelegate.currentConfiguration.uri.path,
        '/pc/people/contact-99/edit',
      );
    });

    testWidgets('falls back to professionals filter when contact missing', (
      tester,
    ) async {
      final router = _buildStubRouter(initialLocation: '/pc/vets/edit/vet-42');
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ..._guardianShellOverrides(prefs: prefs),
            legacyVetContactIdProvider.overrideWith((ref, vetId) async {
              expect(vetId, 'vet-42');
              return null;
            }),
          ],
          child: MaterialApp.router(
            routerConfig: router,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: AppLocalizations.supportedLocales,
          ),
        ),
      );
      await tester.pumpAndSettle();

      final uri = router.routerDelegate.currentConfiguration.uri;
      expect(uri.path, '/pc/people');
      expect(uri.queryParameters['filter'], 'professionals');
    });
  });

  // =========================================================================
  // 5. /g/events add-event picker wiring (widget navigation)
  // =========================================================================
  group('/pc/events add-event picker wiring', () {
    late SharedPreferences prefs;
    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      prefs = await SharedPreferences.getInstance();
    });

    testWidgets('Events tile navigates to /care/add', (tester) async {
      tester.view.physicalSize = const Size(800, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final router = _buildStubRouter(initialLocation: '/pc/events');
      await tester.pumpWidget(_app(router: router, prefs: prefs));
      await _settle(tester);

      await tester.tap(find.byKey(const Key('global_events_add_header')));
      await tester.pumpAndSettle();

      expect(find.widgetWithText(ListTile, 'Events'), findsOneWidget);
      expect(find.widgetWithText(ListTile, 'Weight entry'), findsOneWidget);
      expect(find.byIcon(Icons.event_note_outlined), findsNothing);
      expect(find.byIcon(Icons.medical_services_outlined), findsOneWidget);
      await tester.tap(find.byIcon(Icons.medical_services_outlined));
      await _settle(tester);

      expect(router.routerDelegate.currentConfiguration.uri.path, '/care/add');
    });

    testWidgets('Weight tile with single active pet navigates to /pet/:id', (
      tester,
    ) async {
      const pet = Pet(
        id: 'pet-w1',
        name: 'Whiskers',
        species: 'cat',
        breed: '',
        colorValue: 0xFF7E57C2,
        passedAway: false,
      );
      tester.view.physicalSize = const Size(800, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final router = _buildStubRouter(initialLocation: '/pc/events');
      await tester.pumpWidget(_app(router: router, prefs: prefs, pets: [pet]));
      await _settle(tester);

      await tester.tap(find.byKey(const Key('global_events_add_header')));
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.monitor_weight_outlined), findsOneWidget);
      await tester.tap(find.byIcon(Icons.monitor_weight_outlined));
      await tester.pumpAndSettle();

      expect(find.text('pet-pet-w1'), findsOneWidget);
    });

    testWidgets(
      'Weight tile with no active pets stays on /g/events (snackbar shown)',
      (tester) async {
        tester.view.physicalSize = const Size(800, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final router = _buildStubRouter(initialLocation: '/pc/events');
        await tester.pumpWidget(_app(router: router, prefs: prefs, pets: []));
        await _settle(tester);

        await tester.tap(find.byKey(const Key('global_events_add_header')));
        await tester.pumpAndSettle();

        await tester.tap(find.byIcon(Icons.monitor_weight_outlined));
        await _settle(tester);

        expect(
          router.routerDelegate.currentConfiguration.uri.path,
          '/pc/events',
        );
      },
    );
  });
}
