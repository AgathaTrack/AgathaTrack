import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/utils/constants.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_photo_placeholder.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  testWidgets('species identity shows icon instead of stock art', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const Scaffold(
          body: SizedBox(
            width: 120,
            height: 120,
            child: PetPhotoPlaceholder(species: 'Cat', petName: 'Miso'),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(Image), findsNothing);
    expect(find.text('🐱'), findsOneWidget);
    expect(find.bySemanticsLabel('No photo for Miso, Cat'), findsOneWidget);
  });

  testWidgets('legacy mode still renders bundled asset', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: SizedBox(
            width: 120,
            height: 120,
            child: PetPhotoPlaceholder(useSpeciesIdentity: false),
          ),
        ),
      ),
    );

    final image = tester.widget<Image>(find.byType(Image));
    expect(
      (image.image as AssetImage).assetName,
      PetPhotoPlaceholderAssets.defaultPhoto,
    );
  });
}
