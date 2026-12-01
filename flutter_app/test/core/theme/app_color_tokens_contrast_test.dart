import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';

/// Every documented status text/icon pair on its tint background (tokens.md).
final _statusTextPairs = <(Color foreground, Color background, String label)>[
  (AppColorTokens.statusDangerOnTint, AppColorTokens.dangerLight, 'overdue'),
  (
    AppColorTokens.statusWarningOnTint,
    AppColorTokens.warningLight,
    'due-warning',
  ),
  (AppColorTokens.statusSuccessOnTint, AppColorTokens.successLight, 'success'),
  (
    AppColorTokens.statusInfoOnTint,
    AppColorTokens.infoLight,
    'info-not-recorded',
  ),
  (AppColorTokens.statusDueOnTint, AppColorTokens.petCareLight, 'due-pet-care'),
  (AppColorTokens.body, AppColorTokens.dangerLight, 'body-on-dangerLight'),
  (AppColorTokens.body, AppColorTokens.warningLight, 'body-on-warningLight'),
];

void main() {
  group('AppColorTokens status tint pairs (normal text)', () {
    const minRatio = 4.5;

    for (final (foreground, background, label) in _statusTextPairs) {
      test('$label meets WCAG AA for normal text', () {
        final ratio = _contrastRatio(foreground, background);
        expect(
          ratio,
          greaterThanOrEqualTo(minRatio),
          reason: '$label: ${ratio.toStringAsFixed(2)}:1',
        );
      });
    }
  });

  group('AppColorTokens.danger contrast (primitives on surfaces)', () {
    const minRatio = 4.5;

    final pairs = <(Color foreground, Color background, String label)>[
      (AppColorTokens.danger, AppColorTokens.inverse, 'inverse'),
      (AppColorTokens.danger, AppColorTokens.surface, 'surface'),
      (AppColorTokens.danger, AppColorTokens.background, 'background'),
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

  group('AppColorTokens profile fact chip pair', () {
    test('profileFactChipInk on profileFactChipSurface meets WCAG AA', () {
      final ratio = _contrastRatio(
        AppColorTokens.profileFactChipInk,
        AppColorTokens.profileFactChipSurface,
      );
      expect(ratio, greaterThanOrEqualTo(4.5));
    });
  });

  group('AppColorTokens boundary pairs (non-text UI)', () {
    const minRatio = 3.0;

    final pairs = <(Color foreground, Color background, String label)>[
      (
        AppColorTokens.boundaryInputRest,
        AppColorTokens.surface,
        'input-rest-on-surface',
      ),
      (
        AppColorTokens.boundaryInputRest,
        AppColorTokens.background,
        'input-rest-on-background',
      ),
      (
        AppColorTokens.boundaryInputFocus,
        AppColorTokens.surface,
        'input-focus-on-surface',
      ),
      (
        AppColorTokens.boundaryInputError,
        AppColorTokens.surface,
        'input-error-on-surface',
      ),
      (
        AppColorTokens.boundaryCard,
        AppColorTokens.background,
        'card-on-canvas',
      ),
    ];

    for (final (foreground, background, label) in pairs) {
      test('$label meets WCAG 3:1', () {
        final ratio = _contrastRatio(foreground, background);
        expect(
          ratio,
          greaterThanOrEqualTo(minRatio),
          reason: '$label: ${ratio.toStringAsFixed(2)}:1',
        );
      });
    }
  });

  group('Care nav attention badge', () {
    test('badge label on fill meets AA', () {
      final ratio = _contrastRatio(
        AppColorTokens.careNavAttentionBadgeLabel,
        AppColorTokens.careNavAttentionBadgeFill,
      );
      expect(ratio, greaterThanOrEqualTo(4.5));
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
