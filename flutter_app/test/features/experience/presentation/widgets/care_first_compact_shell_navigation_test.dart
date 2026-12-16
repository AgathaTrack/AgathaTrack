import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/features/experience/domain/entities/app_experience.dart';
import 'package:pet_profile_app/features/experience/presentation/config/pet_care_primary_destinations.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/experience_shell_scaffold.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_bottom_navigation.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Care-first compact shell navigation', () {
    testWidgets(
      'shipped default shows four tabs below 600px without override',
      (tester) async {
        await tester.pumpWidget(
          const ProviderScope(
            child: MaterialApp(
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              supportedLocales: AppLocalizations.supportedLocales,
              home: MediaQuery(
                data: MediaQueryData(size: Size(375, 812)),
                child: ExperienceShellScaffold(
                  experience: AppExperience.petCare,
                  currentLocation: '/pc/events',
                  child: SizedBox(),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        final capsule = find.byKey(const Key('pet_care_compact_title_capsule'));
        expect(capsule, findsOneWidget);
        expect(
          find.descendant(of: capsule, matching: find.text('Care')),
          findsOneWidget,
        );
        expect(find.text('Care'), findsNWidgets(2));
        expect(find.text('Home'), findsNothing);
      },
    );

    testWidgets('shows four tabs with Away plans when flag on below 600px', (
      tester,
    ) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [careFirstCompactEnabledProvider.overrideWithValue(true)],
          child: const MaterialApp(
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: MediaQuery(
              data: MediaQueryData(size: Size(375, 812)),
              child: ExperienceShellScaffold(
                experience: AppExperience.petCare,
                currentLocation: '/pc/events',
                child: SizedBox(),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final capsule = find.byKey(const Key('pet_care_compact_title_capsule'));
      expect(
        find.descendant(of: capsule, matching: find.text('Care')),
        findsOneWidget,
      );
      expect(find.text('Care'), findsNWidgets(2));
      expect(find.text('Away'), findsOneWidget);
      expect(find.text('Contacts'), findsWidgets);
      expect(find.text('Account'), findsOneWidget);
      expect(find.text('Home'), findsNothing);
      expect(find.text('Pets'), findsNothing);
    });

    test('indexFor highlights Away and Manage pets under Account', () {
      expect(
        PetCareBottomNavigation.indexFor('/pc/away', careFirstCompact: true),
        1,
      );
      expect(
        PetCareBottomNavigation.indexFor('/pc/pets', careFirstCompact: true),
        3,
      );
      expect(
        PetCareBottomNavigation.indexFor('/pet/p1', careFirstCompact: true),
        3,
      );
      expect(
        PetCareBottomNavigation.indexFor(
          '/pet/p1',
          careFirstCompact: true,
          returnTo: '/pc/events',
        ),
        0,
      );
      expect(
        PetCareBottomNavigation.indexFor(
          '/pet/p1/timeline',
          careFirstCompact: true,
          returnTo: '/pc/events?pet=p1',
        ),
        0,
      );
      expect(
        PetCareBottomNavigation.indexFor(
          '/pet/p1',
          careFirstCompact: true,
          returnTo: '/pc/pets',
        ),
        3,
      );
    });

    test('section roots exclude legacy dashboard when care-first compact', () {
      expect(
        PetCarePrimaryDestinations.isPrimarySectionRoot(
          '/pc/home',
          careFirstCompact: true,
        ),
        isFalse,
      );
      expect(
        PetCarePrimaryDestinations.isPrimarySectionRoot(
          '/pc/events',
          careFirstCompact: true,
        ),
        isTrue,
      );
    });
  });
}
