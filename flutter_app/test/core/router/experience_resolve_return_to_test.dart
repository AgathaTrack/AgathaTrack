import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/core/providers/shared_preferences_provider.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/experience/data/pet_care_onboarding_store.dart';
import 'package:pet_profile_app/features/experience/domain/services/experience_eligibility.dart';
import 'package:pet_profile_app/features/experience/presentation/providers/experience_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/experience_resolve_screen.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../helpers/fakes.dart';

final _pet = Pet(id: 'p1', name: 'Pat', species: 'Cat');

GoRouter _router(String initialLocation) {
  return GoRouter(
    initialLocation: initialLocation,
    routes: [
      GoRoute(
        path: '/app/resolve',
        builder: (_, __) => const ExperienceResolveScreen(),
      ),
      GoRoute(
        path: '/pc/home',
        builder: (_, __) => const Scaffold(body: Text('guardian-home')),
      ),
      GoRoute(path: '/', redirect: (_, __) => '/app/resolve'),
    ],
  );
}

Widget _app({required GoRouter router, required SharedPreferences prefs}) {
  final eligibility = ExperienceEligibilityRules.compute(
    pets: [_pet],
    orgMembershipCount: 0,
  );
  return ProviderScope(
    overrides: [
      sharedPreferencesProvider.overrideWithValue(prefs),
      authProvider.overrideWith((ref) => FakeAuthNotifier()),
      careFirstCompactEnabledProvider.overrideWithValue(false),
      petListProvider.overrideWith(() => TestPetListNotifier([_pet])),
      experienceEligibilityProvider.overrideWith(
        (ref) => AsyncValue.data(eligibility),
      ),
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
  );
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 4; i++) {
    await tester.pump();
  }
  await tester.pump(const Duration(milliseconds: 100));
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'returnTo=/ exits resolve to /pc/home via ExperienceResolveScreen',
    (tester) async {
      SharedPreferences.setMockInitialValues({
        PetCareOnboardingStore.completedKey: true,
      });
      final prefs = await SharedPreferences.getInstance();
      final router = _router('/app/resolve?returnTo=%2F');
      await tester.pumpWidget(_app(router: router, prefs: prefs));
      await _settle(tester);

      expect(find.text('guardian-home'), findsOneWidget);
      expect(router.state.uri.path, '/pc/home');
    },
  );
}
