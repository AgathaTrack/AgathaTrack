import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/branding/logo_assets.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/widgets/care_mark.dart';

void main() {
  testWidgets('none frame renders mark without decorated parent', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: CareMark(size: 32, frame: CareMarkFrame.none),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(DecoratedBox), findsNothing);
    expect(find.byType(Image), findsOneWidget);
    final image = tester.widget<Image>(find.byType(Image));
    expect(image.image, isA<AssetImage>());
    expect(
      (image.image as AssetImage).assetName,
      LogoAssets.careMarkPng(),
    );
  });

  testWidgets('landingSurfaceBordered uses landing surface tokens', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: CareMark(
            size: 24,
            frame: CareMarkFrame.landingSurfaceBordered,
            borderRadius: 16,
            framePadding: 5,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final decorated = tester.widget<DecoratedBox>(
      find.descendant(
        of: find.byType(CareMark),
        matching: find.byType(DecoratedBox),
      ),
    );
    final decoration = decorated.decoration! as BoxDecoration;
    expect(decoration.color, AppColorTokens.landingSurface);
    expect(
      (decoration.border as Border).top.color,
      AppColorTokens.landingLine,
    );
  });
}