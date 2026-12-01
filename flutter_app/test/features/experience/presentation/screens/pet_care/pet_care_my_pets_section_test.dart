import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/utils/pet_care_dashboard_helpers.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_my_pets_section.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/unified_pet_tile.dart';
import 'package:pet_profile_app/features/sharing/domain/entities/pet_access.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_shell_shared_pet_card.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  Widget buildSection({
    required List<Pet> pets,
    List<Pet>? previewPets,
    int? previewOverflowCount,
    PetCareTodayCareSummary? careSummary,
  }) {
    return ProviderScope(
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: SingleChildScrollView(
            child: PetCareMyPetsSection(
              allPets: pets,
              controller: PetListController(),
              previewPets: previewPets,
              previewOverflowCount: previewOverflowCount,
              careSummary: careSummary,
            ),
          ),
        ),
      ),
    );
  }

  testWidgets('baseline: merged section uses wrap grid for personal pets', (
    tester,
  ) async {
    final pets = [
      const Pet(id: 'p1', name: 'Buddy', species: 'Dog', breed: 'Mix'),
      const Pet(id: 'p2', name: 'Whiskers', species: 'Cat', breed: ''),
    ];

    await tester.pumpWidget(buildSection(pets: pets));
    await tester.pumpAndSettle();

    expect(find.text('My pets'), findsOneWidget);
    expect(find.text('Buddy'), findsOneWidget);
    expect(find.text('Whiskers'), findsOneWidget);
    expect(find.byType(Wrap), findsOneWidget);
  });

  testWidgets('baseline: foster pets appear in My Pets without subgroup', (
    tester,
  ) async {
    final pets = [
      const Pet(id: 'p1', name: 'Buddy', species: 'Dog', breed: 'Mix'),
      const Pet(
        id: 'p2',
        name: 'Luna',
        species: 'Cat',
        breed: '',
        isFoster: true,
      ),
    ];

    await tester.pumpWidget(buildSection(pets: pets));
    await tester.pumpAndSettle();

    expect(find.text('My Fostered Pets'), findsNothing);
    expect(find.text('Buddy'), findsOneWidget);
    expect(find.text('Luna'), findsOneWidget);
    expect(find.byType(Wrap), findsOneWidget);
  });

  testWidgets('baseline: shows empty state when no pets', (tester) async {
    await tester.pumpWidget(buildSection(pets: []));
    await tester.pumpAndSettle();

    expect(find.text('Who are we caring for?'), findsOneWidget);
    expect(find.text('My Fostered Pets'), findsNothing);
    expect(find.text("Pets I'm caring for"), findsNothing);
  });

  testWidgets('baseline: shows carer subgroup when carer pets exist', (
    tester,
  ) async {
    final pets = [
      const Pet(
        id: 'p1',
        name: 'Max',
        species: 'Dog',
        breed: '',
        isShared: true,
        accessRole: PetProfileAccessRole.carer,
      ),
    ];

    await tester.pumpWidget(buildSection(pets: pets));
    await tester.pumpAndSettle();

    expect(find.text("Pets I'm caring for"), findsOneWidget);
    expect(find.text('Max'), findsOneWidget);
    expect(find.text('Who are we caring for?'), findsNothing);
    expect(find.byType(PetCareShellSharedPetCard), findsOneWidget);
  });

  testWidgets('co-parent pets appear under My Pets without shared wrapper', (
    tester,
  ) async {
    final pets = [
      const Pet(
        id: 'p1',
        name: 'FamilyDog',
        species: 'Dog',
        breed: '',
        isShared: true,
        accessRole: PetProfileAccessRole.coParent,
      ),
    ];

    await tester.pumpWidget(buildSection(pets: pets));
    await tester.pumpAndSettle();

    expect(find.text("Pets I'm caring for"), findsNothing);
    expect(find.text('FamilyDog'), findsOneWidget);
    expect(find.byType(PetCareShellSharedPetCard), findsNothing);
  });

  testWidgets(
    'preview chrome does not promote My Pets section semantics to header',
    (tester) async {
      final pets = [
        const Pet(id: 'p1', name: 'Buddy', species: 'Dog', breed: 'Mix'),
      ];
      await tester.pumpWidget(
        buildSection(pets: pets, previewPets: pets, previewOverflowCount: 0),
      );
      await tester.pumpAndSettle();

      final myPetsSemantics = tester.getSemantics(
        find.bySemanticsLabel('My pets').first,
      );
      expect(
        myPetsSemantics.hasFlag(SemanticsFlag.isHeader),
        isFalse,
        reason:
            'PetCareDashboardSectionHeader must not leak header into parent',
      );
    },
  );

  testWidgets('compact preview handles zero, one, and exactly four pets', (
    tester,
  ) async {
    for (final count in [0, 1, 4]) {
      final pets = List.generate(
        count,
        (index) => Pet(id: 'pet-$index', name: 'Pet $index', species: 'Dog'),
      );
      await tester.pumpWidget(
        buildSection(pets: pets, previewPets: pets, previewOverflowCount: 0),
      );

      expect(find.byType(UnifiedPetTile), findsNWidgets(count));
      expect(find.text('My pets'), findsOneWidget);
      expect(find.text('All pets'), findsOneWidget);
      expect(find.text('Add Pet'), findsOneWidget);
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets(
    'compact rail shows all preview pets and always exposes All pets',
    (tester) async {
      final allPets = List.generate(
        5,
        (index) => Pet(id: 'pet-$index', name: 'Pet $index', species: 'Dog'),
      );

      await tester.pumpWidget(
        buildSection(
          pets: allPets,
          previewPets: allPets,
          previewOverflowCount: 0,
        ),
      );

      expect(find.byType(UnifiedPetTile), findsNWidgets(5));
      expect(find.text('Pet 4'), findsOneWidget);
      expect(find.text('All pets'), findsOneWidget);
    },
  );

  testWidgets('compact preview remains a horizontal rail at phone widths', (
    tester,
  ) async {
    final pets = List.generate(
      4,
      (index) => Pet(id: 'pet-$index', name: 'Pet $index', species: 'Dog'),
    );

    for (final width in [320.0, 375.0, 414.0]) {
      await tester.binding.setSurfaceSize(Size(width, 800));
      await tester.pumpWidget(
        buildSection(pets: pets, previewPets: pets, previewOverflowCount: 0),
      );

      final cards = find.byType(UnifiedPetTile);
      expect(
        tester.getTopLeft(cards.at(1)).dx,
        greaterThan(tester.getTopLeft(cards.at(0)).dx),
      );
      expect(tester.getSize(cards.first).width, lessThanOrEqualTo(172));
      expect(tester.takeException(), isNull);
    }
    addTearDown(() => tester.binding.setSurfaceSize(null));
  });

  testWidgets('shared pets render as unified tiles without swipe hide', (
    tester,
  ) async {
    const shared = Pet(
      id: 'shared-1',
      name: 'Shared pet',
      species: 'Cat',
      isShared: true,
      accessRole: PetProfileAccessRole.carer,
    );
    await tester.pumpWidget(
      buildSection(
        pets: const [shared],
        previewPets: const [shared],
        previewOverflowCount: 0,
      ),
    );

    expect(find.byType(UnifiedPetTile), findsOneWidget);
    expect(find.byKey(const Key('hide_shell_shared_shared-1')), findsNothing);
  });

  testWidgets('preview rail excludes carer pets from My Pets carousel', (
    tester,
  ) async {
    final pets = [
      const Pet(id: 'owned', name: 'Owned', species: 'Dog', breed: ''),
      const Pet(
        id: 'carer',
        name: 'CarerPet',
        species: 'Cat',
        breed: '',
        isShared: true,
        accessRole: PetProfileAccessRole.carer,
      ),
    ];

    await tester.pumpWidget(
      buildSection(pets: pets, previewPets: pets, previewOverflowCount: 0),
    );

    expect(find.text('Owned'), findsOneWidget);
    expect(find.text('CarerPet'), findsOneWidget);
    expect(find.text("Pets I'm caring for"), findsOneWidget);
    expect(find.byType(UnifiedPetTile), findsNWidgets(2));
  });
}
