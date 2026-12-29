import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/utils/pet_tile_dimensions.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_tile_status_line.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_photo_placeholder.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_tile_view_profile_button.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/unified_pet_tile.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/temporary_care_marker.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  const pet = Pet(
    id: 'pet-1',
    name: 'Buddy',
    species: 'Dog',
    colorValue: 0xFF7E57C2,
  );

  Widget wrap(Widget child, {double width = 160}) {
    return MaterialApp(
      theme: AppTheme.lightTheme,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        body: Center(
          child: SizedBox(width: width, child: child),
        ),
      ),
    );
  }

  testWidgets('renders name and care status line', (tester) async {
    await tester.pumpWidget(
      wrap(
        UnifiedPetTile(
          pet: pet,
          onTap: () {},
          statusLine: const PetTileStatusLineData(
            label: 'All clear',
            icon: Icons.check_circle_outline,
            color: Colors.green,
            showCareStyling: true,
          ),
        ),
      ),
    );

    expect(find.text('Buddy'), findsOneWidget);
    expect(find.text('All clear'), findsOneWidget);
    expect(find.byIcon(Icons.check_circle_outline), findsOneWidget);
  });

  testWidgets('uses target height near 140px at default text scale', (
    tester,
  ) async {
    await tester.pumpWidget(
      wrap(
        UnifiedPetTile(
          pet: pet,
          onTap: () {},
          height: PetTileDimensions.baseHeight,
          width: 148,
          statusLine: const PetTileStatusLineData(label: 'Up to date'),
        ),
        width: 148,
      ),
    );

    final box = tester.getSize(find.byType(UnifiedPetTile));
    expect(box.height, greaterThanOrEqualTo(PetTileDimensions.baseHeight));
    expect(box.width, 148);
  });

  testWidgets('stacks the profile panel above the photo', (tester) async {
    var profileTapped = false;
    final l = lookupAppLocalizations(const Locale('en'));

    await tester.pumpWidget(
      wrap(
        UnifiedPetTile(
          pet: pet,
          onTap: () {},
          photoProfilePeek: PetTileViewProfileButton(
            key: const Key('view_profile_overlay'),
            tooltip: l.careCompactViewProfile,
            onPressed: () => profileTapped = true,
          ),
        ),
      ),
    );
    await tester.pump();

    expect(find.byKey(const Key('view_profile_overlay')), findsOneWidget);
    expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);
    await tester.tap(find.byKey(const Key('view_profile_overlay')));
    expect(profileTapped, isTrue);
  });

  testWidgets('scope and profile semantics invoke distinct callbacks', (
    tester,
  ) async {
    var scopeTapped = false;
    var profileTapped = false;
    final l = lookupAppLocalizations(const Locale('en'));

    await tester.pumpWidget(
      wrap(
        UnifiedPetTile(
          pet: pet,
          selected: true,
          onTap: () => scopeTapped = true,
          photoProfilePeek: PetTileViewProfileButton(
            tooltip: l.careCompactViewProfile,
            onPressed: () => profileTapped = true,
          ),
        ),
      ),
    );
    await tester.pump();

    final scopeNode = find.byElementPredicate((element) {
      if (element.widget is! Semantics) return false;
      final properties = (element.widget as Semantics).properties;
      return properties.identifier == 'unified_pet_tile';
    });
    final profileNode = find.byElementPredicate((element) {
      if (element.widget is! Semantics) return false;
      final properties = (element.widget as Semantics).properties;
      return properties.identifier == 'pet_tile_view_profile';
    });

    expect(scopeNode, findsOneWidget);
    expect(profileNode, findsOneWidget);
    expect(
      tester.getSemantics(scopeNode).hasFlag(SemanticsFlag.hasSelectedState),
      isTrue,
    );
    expect(
      tester.getSemantics(scopeNode).hasFlag(SemanticsFlag.isSelected),
      isTrue,
    );

    await tester.tap(scopeNode);
    expect(scopeTapped, isTrue);
    expect(profileTapped, isFalse);

    scopeTapped = false;
    await tester.tap(profileNode);
    expect(profileTapped, isTrue);
    expect(scopeTapped, isFalse);
  });

  testWidgets('shows wings overlay for passed-away pets', (tester) async {
    const passed = Pet(
      id: 'pet-pa',
      name: 'Star',
      species: 'Cat',
      passedAway: true,
    );

    await tester.pumpWidget(
      wrap(
        UnifiedPetTile(
          pet: passed,
          onTap: () {},
          statusLine: const PetTileStatusLineData(label: 'Passed Away'),
        ),
      ),
    );

    expect(find.byType(Image), findsWidgets);
    expect(find.text('Star'), findsOneWidget);
    expect(find.text('Passed Away'), findsOneWidget);
  });

  testWidgets('shows species identity placeholder when pet has no photo', (
    tester,
  ) async {
    await tester.pumpWidget(wrap(UnifiedPetTile(pet: pet, onTap: () {})));
    await tester.pump();

    expect(find.text('🐕'), findsOneWidget);
  });

  testWidgets('French status line wraps before ellipsis at compact width', (
    tester,
  ) async {
    const frPet = Pet(id: 'pet-fr', name: 'Minou', species: 'Cat');
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('fr'),
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: Center(
            child: SizedBox(
              width: 128,
              child: UnifiedPetTile(
                pet: frPet,
                onTap: () {},
                height: 160,
                statusLine: const PetTileStatusLineData(
                  label: 'Aucun soin planifié',
                  icon: Icons.event_busy_outlined,
                  showCareStyling: true,
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final statusFinder = find.text('Aucun soin planifié');
    expect(statusFinder, findsOneWidget);
    expect(find.textContaining('planifi…'), findsNothing);
  });

  testWidgets('marks a temporary-care pet with its last day and says it', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(
      wrap(
        UnifiedPetTile(
          pet: pet.copyWith(temporaryCareUntil: DateTime(2027, 1, 5)),
          onTap: () {},
          selected: true,
          statusLine: const PetTileStatusLineData(label: 'Up to date'),
        ),
      ),
    );

    expect(find.text('Until 5 Jan'), findsOneWidget);
    expect(find.byType(TemporaryCareBorder), findsOneWidget);
    expect(
      find.bySemanticsLabel(
        'Buddy, Up to date, Temporary carer until 5 January',
      ),
      findsOneWidget,
    );
    handle.dispose();
  });

  testWidgets('leaves other pets unmarked', (tester) async {
    await tester.pumpWidget(wrap(UnifiedPetTile(pet: pet, onTap: () {})));

    expect(find.byType(TemporaryCareBorder), findsNothing);
    expect(find.byType(TemporaryCarePill), findsNothing);
  });
}
