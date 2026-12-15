import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/core/providers/shared_preferences_provider.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/experience/domain/entities/app_experience.dart';
import 'package:pet_profile_app/features/experience/domain/services/experience_eligibility.dart';
import 'package:pet_profile_app/features/experience/presentation/providers/experience_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/experience_shell_scaffold.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/care_actions_attention_provider.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_bottom_navigation.dart';
import 'package:pet_profile_app/features/notifications/presentation/providers/notification_providers.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../../helpers/fakes.dart';

Widget _buildCompactShell({
  required SharedPreferences prefs,
  required String currentLocation,
  required Size viewport,
}) {
  return ProviderScope(
    overrides: [
      careFirstCompactEnabledProvider.overrideWithValue(false),
      sharedPreferencesProvider.overrideWithValue(prefs),
      experienceEligibilityProvider.overrideWith(
        (ref) => AsyncValue.data(
          ExperienceEligibilityRules.compute(
            pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
            orgMembershipCount: 0,
          ),
        ),
      ),
      combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
      guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
      orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
      authProvider.overrideWith((ref) => FakeAuthNotifier()),
      careActionsAttentionCountProvider.overrideWith((ref) => 0),
    ],
    child: MaterialApp(
      theme: ThemeData(splashFactory: NoSplash.splashFactory),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: MediaQuery(
        data: MediaQueryData(size: viewport),
        child: ExperienceShellScaffold(
          experience: AppExperience.petCare,
          currentLocation: currentLocation,
          child: const Center(child: Text('Today content')),
        ),
      ),
    ),
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late SharedPreferences prefs;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
  });

  group('PetCareBottomNavigation', () {
    test('maps each primary destination to its selected tab', () {
      expect(PetCareBottomNavigation.indexFor('/pc/home'), 0);
      expect(PetCareBottomNavigation.indexFor('/pc/pets'), 1);
      expect(PetCareBottomNavigation.indexFor('/pc/events'), 2);
      expect(PetCareBottomNavigation.indexFor('/pc/people'), 3);
      expect(PetCareBottomNavigation.indexFor('/account'), 4);
    });

    test('maps nested Guardian workspace routes to the closest tab', () {
      expect(PetCareBottomNavigation.indexFor('/pc/vets'), 3);
      expect(PetCareBottomNavigation.indexFor('/pc/vets/vet-1'), 3);
      expect(PetCareBottomNavigation.indexFor('/pet/pet-1'), 1);
      expect(PetCareBottomNavigation.indexFor('/pet/pet-1/timeline'), 1);
      expect(PetCareBottomNavigation.indexFor('/pet/pet-1/weight'), 1);
      expect(PetCareBottomNavigation.indexFor('/pet/pet-1/health-issues'), 1);
      expect(PetCareBottomNavigation.indexFor('/pet/pet-1/events'), 2);
      expect(PetCareBottomNavigation.indexFor('/pet/pet-1/events/entry-1'), 2);
      expect(
        PetCareBottomNavigation.indexFor('/pet/pet-1/events/entry-1/edit'),
        2,
      );
      expect(PetCareBottomNavigation.indexFor('/pet/pet-1/care-rhythms'), 2);
      expect(PetCareBottomNavigation.indexFor('/pet/pet-1/care/add'), 2);
      expect(PetCareBottomNavigation.indexFor('/pet/pet-1/health/add'), 2);
      expect(PetCareBottomNavigation.indexFor('/care/add'), 2);
      expect(PetCareBottomNavigation.indexFor('/health/add'), 2);
      expect(PetCareBottomNavigation.indexFor('/add'), 1);
      expect(PetCareBottomNavigation.indexFor('/account/people'), 3);
      expect(PetCareBottomNavigation.indexFor('/account/people/new'), 3);
      expect(PetCareBottomNavigation.indexFor('/account/orgs/org-1'), 4);
    });

    test('recognises Guardian workspace routes', () {
      expect(PetCareBottomNavigation.supports('/pc/home'), isTrue);
      expect(PetCareBottomNavigation.supports('/pc/pets'), isTrue);
      expect(PetCareBottomNavigation.supports('/pc/events'), isTrue);
      expect(PetCareBottomNavigation.supports('/account'), isTrue);
      expect(PetCareBottomNavigation.supports('/pc/people'), isTrue);
      expect(PetCareBottomNavigation.supports('/pc/vets/vet-1'), isTrue);
      expect(PetCareBottomNavigation.supports('/pet/pet-1'), isTrue);
      expect(PetCareBottomNavigation.supports('/pc/onboarding'), isFalse);
      expect(PetCareBottomNavigation.supports('/o/orgs'), isFalse);
    });

    test('only uses the mobile bar below the compact breakpoint', () {
      expect(PetCareBottomNavigation.isCompact(599), isTrue);
      expect(PetCareBottomNavigation.isCompact(600), isFalse);
      expect(PetCareBottomNavigation.isCompact(1280), isFalse);
    });
  });

  group('PetCareBottomNavigation widget', () {
    testWidgets('shows short tab labels on compact bar at 390px', (
      tester,
    ) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            careFirstCompactEnabledProvider.overrideWithValue(false),
            careActionsAttentionCountProvider.overrideWith((ref) => 0),
          ],
          child: MaterialApp(
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: Scaffold(
              bottomNavigationBar: const PetCareBottomNavigation(
                currentLocation: '/pc/home',
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final bar = tester.widget<BottomNavigationBar>(
        find.byKey(const Key('pet_care_bottom_navigation')),
      );
      expect(bar.showSelectedLabels, isTrue);
      expect(bar.showUnselectedLabels, isTrue);
      expect(find.text('Home'), findsWidgets);
      expect(find.text('Pets'), findsWidgets);
      expect(find.byIcon(Icons.home), findsOneWidget);
      expect(find.byIcon(Icons.pets_outlined), findsOneWidget);
      expect(find.byIcon(Icons.favorite_border), findsOneWidget);
      expect(find.byIcon(Icons.groups_outlined), findsOneWidget);
      expect(find.byIcon(Icons.settings_outlined), findsOneWidget);
      expect(
        find.byKey(const Key('pet_care_bottom_navigation')),
        findsOneWidget,
      );
    });

    testWidgets('appears in shell below 600px width', (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildCompactShell(
          prefs: prefs,
          currentLocation: '/pc/home',
          viewport: const Size(390, 844),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.byKey(const Key('pet_care_bottom_navigation')),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.home), findsOneWidget);
      final bar = tester.widget<BottomNavigationBar>(
        find.byKey(const Key('pet_care_bottom_navigation')),
      );
      expect(bar.showUnselectedLabels, isTrue);
      expect(find.text('Home'), findsWidgets);
    });

    testWidgets('is hidden in shell at 600px width', (tester) async {
      await tester.binding.setSurfaceSize(const Size(800, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildCompactShell(
          prefs: prefs,
          currentLocation: '/pc/home',
          viewport: const Size(800, 900),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('pet_care_bottom_navigation')), findsNothing);
    });

    testWidgets('appears on nested Guardian routes below 600px width', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildCompactShell(
          prefs: prefs,
          currentLocation: '/pet/pet-1',
          viewport: const Size(390, 844),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.byKey(const Key('pet_care_bottom_navigation')),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.pets), findsOneWidget);
    });
  });
}
