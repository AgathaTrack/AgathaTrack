import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/theme/app_font_families.dart';
import 'package:pet_profile_app/core/theme/app_product_typography.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';

void main() {
  group('AppProductTypography', () {
    final textTheme = AppProductTypography.build();

    test('maps canonical scale sizes to Material roles', () {
      expect(textTheme.headlineLarge?.fontSize, 24);
      expect(textTheme.headlineLarge?.height, closeTo(32 / 24, 0.01));
      expect(textTheme.headlineMedium?.fontSize, 20);
      expect(textTheme.bodyLarge?.fontSize, 16);
      expect(textTheme.bodyMedium?.fontSize, 14);
      expect(textTheme.bodySmall?.fontSize, 12);
      expect(textTheme.labelSmall?.fontSize, 12);
    });

    test('sans on product UI roles and serif on display only', () {
      expect(textTheme.bodyLarge?.fontFamily, AppFontFamilies.sans);
      expect(textTheme.headlineLarge?.fontFamily, AppFontFamilies.sans);
      expect(textTheme.displaySmall?.fontFamily, AppFontFamilies.display);
      expect(textTheme.displayLarge?.fontFamily, AppFontFamilies.display);
    });

    test('default colors follow semantic ink tokens', () {
      expect(textTheme.headlineLarge?.color, AppColorTokens.heading);
      expect(textTheme.bodyLarge?.color, AppColorTokens.body);
      expect(textTheme.bodySmall?.color, AppColorTokens.muted);
    });
  });

  testWidgets('200% text scale does not clip theme-driven label', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(2)),
          child: Builder(
            builder: (context) {
              return Text(
                'Care status',
                style: Theme.of(context).textTheme.labelSmall,
              );
            },
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    final box = tester.renderObject<RenderBox>(find.text('Care status'));
    expect(box.size.height, greaterThan(20));
  });
}
