import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/providers/api_base_url_provider.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/widgets/care_event_row_pet_avatar.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_photo_placeholder.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

Widget _host(Widget child) => ProviderScope(
  overrides: [apiBaseUrlProvider.overrideWith((ref) => '/backend')],
  child: MaterialApp(
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(body: Center(child: child)),
  ),
);

void main() {
  testWidgets('cat and dog without a photo get distinct illustrations', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(
        const Column(
          children: [
            CareEventRowPetAvatar(
              key: Key('cat'),
              pet: Pet(id: 'c', name: 'Miso', species: 'Cat'),
            ),
            CareEventRowPetAvatar(
              key: Key('dog'),
              pet: Pet(id: 'd', name: 'Rex', species: 'Dog'),
            ),
          ],
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.descendant(
        of: find.byKey(const Key('cat')),
        matching: find.text('🐱'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: find.byKey(const Key('dog')),
        matching: find.text('🐕'),
      ),
      findsOneWidget,
    );
    expect(find.byType(Image), findsNothing);
  });

  testWidgets('valid photo is shown instead of the placeholder', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(
        const CareEventRowPetAvatar(
          pet: Pet(
            id: 'p',
            name: 'Rex',
            species: 'Dog',
            photoPath: 'asset://assets/rainbow_wings.png',
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(Image), findsOneWidget);
    expect(find.byType(PetPhotoPlaceholder), findsNothing);
  });

  testWidgets('failed image falls back to the species illustration', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(
        const CareEventRowPetAvatar(
          pet: Pet(
            id: 'p',
            name: 'Miso',
            species: 'Cat',
            photoPath: 'asset://assets/does_not_exist.png',
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(PetPhotoPlaceholder), findsOneWidget);
    expect(find.text('🐱'), findsOneWidget);
  });

  testWidgets('unresolved pet with a name uses the neutral fallback', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(const CareEventRowPetAvatar(pet: null, petName: 'Rex')),
    );
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.image_outlined), findsOneWidget);
    expect(find.text('🐕'), findsNothing);
    expect(find.text('🐱'), findsNothing);
    expect(find.byType(Image), findsNothing);
  });

  testWidgets('unrecognised species uses the neutral fallback', (tester) async {
    await tester.pumpWidget(
      _host(
        const CareEventRowPetAvatar(
          pet: Pet(id: 'p', name: 'Axel', species: 'Axolotl'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.image_outlined), findsOneWidget);
    expect(find.byType(Image), findsNothing);
  });

  testWidgets('avatar stays out of semantics (name is adjacent text)', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(
      _host(
        const CareEventRowPetAvatar(
          pet: Pet(id: 'p', name: 'Rex', species: 'Dog'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.bySemanticsLabel(RegExp('No photo')), findsNothing);
    handle.dispose();
  });
}
