import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_font_families.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';

void main() {
  testWidgets('AppTheme applies bundled sans and display fonts', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(theme: AppTheme.lightTheme, home: const SizedBox()),
    );
    final theme = AppTheme.lightTheme;
    expect(theme.textTheme.bodyLarge?.fontFamily, AppFontFamilies.sans);
    expect(
      theme.textTheme.bodyLarge?.fontFamilyFallback,
      contains(AppFontFamilies.symbolFallback),
    );
    expect(theme.textTheme.headlineLarge?.fontFamily, AppFontFamilies.sans);
    expect(theme.textTheme.headlineMedium?.fontSize, 20);
    expect(theme.textTheme.displaySmall?.fontFamily, AppFontFamilies.display);
    expect(theme.textTheme.bodySmall?.fontSize, 12);
  });

  test('pubspec font family names match theme constants', () {
    expect(AppFontFamilies.sans, 'DMSans');
    expect(AppFontFamilies.display, 'InstrumentSerif');
    expect(AppFontFamilies.symbolFallback, 'Roboto');
  });
}
