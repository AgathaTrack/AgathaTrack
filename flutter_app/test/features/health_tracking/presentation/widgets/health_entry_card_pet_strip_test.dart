import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/providers/api_base_url_provider.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/widgets/health_entry_card_pet_strip.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

Widget _host(Pet? pet, {String? petName}) => ProviderScope(
  overrides: [apiBaseUrlProvider.overrideWith((ref) => '/backend')],
  child: MaterialApp(
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(
      body: SizedBox(
        height: 120,
        child: HealthEntryPetStrip(
          pet: pet,
          petName: petName,
          colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal),
        ),
      ),
    ),
  ),
);

void main() {
  testWidgets('uploaded photo keeps the pet name as its semantic label', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(
      _host(
        const Pet(
          id: 'p',
          name: 'Rex',
          species: 'Dog',
          photoPath: 'asset://assets/rainbow_wings.png',
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(Image), findsOneWidget);
    expect(tester.widget<Image>(find.byType(Image)).semanticLabel, 'Rex');
    handle.dispose();
  });

  testWidgets('no photo shows the species illustration, not stock art', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(const Pet(id: 'p', name: 'Miso', species: 'Cat')),
    );
    await tester.pumpAndSettle();

    expect(find.text('🐱'), findsOneWidget);
    expect(find.byType(Image), findsNothing);
  });

  testWidgets('unresolved pet falls back to a neutral icon', (tester) async {
    await tester.pumpWidget(_host(null, petName: 'Rex'));
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.image_outlined), findsOneWidget);
  });

  testWidgets('no name anywhere uses the generic label, not the ? marker', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(_host(null));
    await tester.pumpAndSettle();

    expect(find.bySemanticsLabel('No photo available'), findsOneWidget);
    expect(find.bySemanticsLabel('No photo for ?'), findsNothing);
    handle.dispose();
  });

  testWidgets('blank pet name falls back to the entry name', (tester) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(
      _host(
        const Pet(id: 'p', name: ' ', species: ''),
        petName: 'Rex',
      ),
    );
    await tester.pumpAndSettle();

    expect(find.bySemanticsLabel('No photo for Rex'), findsOneWidget);
    handle.dispose();
  });
}
