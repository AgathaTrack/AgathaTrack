import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';

void main() {
  group('AppColorTokens.danger contrast', () {
    const minRatio = 4.5;

    final pairs = <(Color foreground, Color background, String label)>[
      (AppColorTokens.danger, AppColorTokens.inverse, 'inverse'),
      (AppColorTokens.danger, AppColorTokens.surface, 'surface'),
      (AppColorTokens.danger, AppColorTokens.background, 'background'),
      (AppColorTokens.danger, AppColorTokens.dangerLight, 'dangerLight'),
    ];

    for (final (foreground, background, label) in pairs) {
      test('$label meets WCAG AA for normal text', () {
        final ratio = _contrastRatio(foreground, background);
        expect(
          ratio,
          greaterThanOrEqualTo(minRatio),
          reason: 'danger on $label',
        );
      });
    }

    test('ColorScheme error container pair meets WCAG AA', () {
      final scheme = AppTheme.lightTheme.colorScheme;
      final ratio = _contrastRatio(
        scheme.onErrorContainer,
        scheme.errorContainer,
      );
      expect(ratio, greaterThanOrEqualTo(minRatio));
    });
  });
}

double _contrastRatio(Color foreground, Color background) {
  final l1 = foreground.computeLuminance();
  final l2 = background.computeLuminance();
  final lighter = l1 > l2 ? l1 : l2;
  final darker = l1 > l2 ? l2 : l1;
  return (lighter + 0.05) / (darker + 0.05);
}
