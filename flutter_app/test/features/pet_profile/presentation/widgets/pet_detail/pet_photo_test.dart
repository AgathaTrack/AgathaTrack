import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/providers/api_base_url_provider.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_detail/pet_photo.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  Widget wrap(Widget child) {
    return ProviderScope(
      overrides: [apiBaseUrlProvider.overrideWith((ref) => '/backend')],
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(body: child),
      ),
    );
  }

  testWidgets('PetPhoto shows a species placeholder for a living pet with no '
      'photo', (tester) async {
    await tester.pumpWidget(
      wrap(
        const SizedBox(
          width: 140,
          child: PetPhoto(
            pet: Pet(id: 'p1', name: 'Rex', species: 'Dog'),
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    // Species illustration, no stock image, no memorial overlay.
    expect(find.text('🐕'), findsOneWidget);
    expect(find.byType(Image), findsNothing);
    expect(find.bySemanticsLabel('No photo for Rex, Dog'), findsOneWidget);
    expect(find.byType(ColorFiltered), findsNothing);
  });

  testWidgets('PetPhoto with an unrecognised species is neutral', (
    tester,
  ) async {
    await tester.pumpWidget(
      wrap(
        const SizedBox(
          width: 140,
          height: 140,
          child: PetPhoto(
            pet: Pet(id: 'p1', name: 'Axel', species: 'Axolotl'),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.image_outlined), findsOneWidget);
    expect(find.byType(Image), findsNothing);
  });

  testWidgets(
    'PetPhoto shows the memorial overlay for a pet that passed away',
    (tester) async {
      await tester.pumpWidget(
        wrap(
          const SizedBox(
            width: 140,
            child: PetPhoto(
              pet: Pet(id: 'p1', name: 'Rex', species: 'Dog', passedAway: true),
            ),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.byType(ColorFiltered), findsOneWidget);
      expect(find.text('🐕'), findsOneWidget);
      final wings = tester
          .widgetList<Image>(find.byType(Image))
          .where(
            (i) =>
                i.image is AssetImage &&
                (i.image as AssetImage).assetName == 'assets/rainbow_wings.png',
          );
      expect(wings, hasLength(1));
    },
  );

  testWidgets('PetPhoto loads server upload paths via the API URL', (
    tester,
  ) async {
    await tester.pumpWidget(
      wrap(
        const SizedBox(
          width: 140,
          height: 140,
          child: PetPhoto(
            pet: Pet(
              id: 'p1',
              name: 'Rex',
              species: 'Dog',
              photoPath: '/uploads/pet_photos/rex.jpg',
            ),
          ),
        ),
      ),
    );

    final image = tester.widget<Image>(find.byType(Image));
    expect(image.image, isA<NetworkImage>());
    expect(
      (image.image as NetworkImage).url,
      '/backend/api/uploads/pet_photos/rex.jpg',
    );
  });
}
