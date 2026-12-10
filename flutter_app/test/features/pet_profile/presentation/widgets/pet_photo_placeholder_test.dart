import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_photo_placeholder.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

Widget _host(Widget child, {double size = 120, Locale? locale}) => MaterialApp(
  locale: locale,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  supportedLocales: AppLocalizations.supportedLocales,
  home: Scaffold(
    body: Center(
      child: SizedBox(width: size, height: size, child: child),
    ),
  ),
);

void main() {
  testWidgets('known species shows its illustration with a localized label', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(const PetPhotoPlaceholder(species: 'Cat', petName: 'Miso')),
    );
    await tester.pumpAndSettle();

    expect(find.byType(Image), findsNothing);
    expect(find.text('🐱'), findsOneWidget);
    expect(find.bySemanticsLabel('No photo for Miso, Cat'), findsOneWidget);
  });

  for (final species in <String?>[null, '', '   ', 'Axolotl']) {
    testWidgets('species ${species == null ? 'null' : "'$species'"} shows the '
        'neutral fallback, never a guessed species or stock art', (
      tester,
    ) async {
      await tester.pumpWidget(
        _host(PetPhotoPlaceholder(species: species, petName: 'Rex')),
      );
      await tester.pumpAndSettle();

      expect(find.byType(Image), findsNothing);
      expect(find.text('🐱'), findsNothing);
      expect(find.text('🐕'), findsNothing);
      expect(find.byIcon(Icons.image_outlined), findsOneWidget);
      expect(find.bySemanticsLabel('No photo for Rex'), findsOneWidget);
    });
  }

  testWidgets('nameless placeholder uses the generic label', (tester) async {
    await tester.pumpWidget(_host(const PetPhotoPlaceholder()));
    await tester.pumpAndSettle();

    expect(find.bySemanticsLabel('No photo available'), findsOneWidget);
  });

  testWidgets('artwork fits a 30 px circular slot with padding', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(
        const ClipOval(
          child: PetPhotoPlaceholder(species: 'Dog', petName: 'Rex'),
        ),
        size: 30,
      ),
    );
    await tester.pumpAndSettle();

    final slot = tester.getSize(find.byType(PetPhotoPlaceholder));
    final art = tester.getRect(find.text('🐕')).size;
    expect(slot, const Size(30, 30));
    expect(art.width, lessThan(slot.width));
    expect(art.width, greaterThan(8));
    expect(tester.takeException(), isNull);
  });

  testWidgets('artwork grows with a larger slot', (tester) async {
    await tester.pumpWidget(
      _host(
        const PetPhotoPlaceholder(species: 'Dog', petName: 'Rex'),
        size: 140,
      ),
    );
    await tester.pumpAndSettle();

    expect(tester.getRect(find.text('🐕')).size.width, greaterThan(48));
  });

  testWidgets('lowercase stored species is canonicalized for the localized '
      'label and illustration', (tester) async {
    await tester.pumpWidget(
      _host(
        const PetPhotoPlaceholder(species: 'dog', petName: 'Buddy'),
        locale: const Locale('fr'),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('🐕'), findsOneWidget);
    expect(
      find.bySemanticsLabel('Pas de photo pour Buddy, Chien'),
      findsOneWidget,
    );
  });
}
