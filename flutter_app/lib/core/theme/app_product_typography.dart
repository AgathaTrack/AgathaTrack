import 'package:flutter/material.dart';

import 'app_color_tokens.dart';
import 'app_font_families.dart';

/// Canonical type scale → Material 3 [TextTheme]. See `docs/design/system.md` §2.
class AppProductTypography {
  AppProductTypography._();

  static const double _trackingHeading = -0.015;
  static const double _trackingBody = 0;
  static const double _trackingUppercase = 0.08;

  static TextTheme build() {
    TextStyle sans({
      required double size,
      required double height,
      FontWeight weight = FontWeight.w400,
      double? letterSpacing,
      Color? color,
    }) {
      return TextStyle(
        fontFamily: AppFontFamilies.sans,
        fontSize: size,
        height: height / size,
        fontWeight: weight,
        letterSpacing: letterSpacing ?? _trackingBody,
        color: color ?? AppColorTokens.body,
      );
    }

    TextStyle display({
      required double size,
      required double height,
      double? letterSpacing,
      Color? color,
    }) {
      return TextStyle(
        fontFamily: AppFontFamilies.display,
        fontSize: size,
        height: height / size,
        fontWeight: FontWeight.w400,
        letterSpacing: letterSpacing,
        color: color ?? AppColorTokens.heading,
      );
    }

    return TextTheme(
      displayLarge: display(
        size: 56,
        height: 62,
        letterSpacing: -0.035 * 56,
        color: AppColorTokens.heading,
      ),
      displayMedium: display(
        size: 48,
        height: 54,
        letterSpacing: -0.03 * 48,
        color: AppColorTokens.heading,
      ),
      displaySmall: display(
        size: 40,
        height: 46,
        letterSpacing: -0.03 * 40,
        color: AppColorTokens.heading,
      ),
      headlineLarge: sans(
        size: 24,
        height: 32,
        weight: FontWeight.w600,
        letterSpacing: _trackingHeading * 24,
        color: AppColorTokens.heading,
      ),
      headlineMedium: sans(
        size: 20,
        height: 28,
        weight: FontWeight.w600,
        letterSpacing: -0.01 * 20,
        color: AppColorTokens.heading,
      ),
      headlineSmall: sans(
        size: 18,
        height: 26,
        weight: FontWeight.w600,
        letterSpacing: -0.01 * 18,
        color: AppColorTokens.heading,
      ),
      titleLarge: sans(
        size: 18,
        height: 26,
        weight: FontWeight.w500,
        letterSpacing: -0.01 * 18,
        color: AppColorTokens.heading,
      ),
      titleMedium: sans(
        size: 16,
        height: 24,
        weight: FontWeight.w500,
        color: AppColorTokens.body,
      ),
      titleSmall: sans(
        size: 14,
        height: 20,
        weight: FontWeight.w500,
        color: AppColorTokens.body,
      ),
      bodyLarge: sans(size: 16, height: 24),
      bodyMedium: sans(size: 14, height: 20),
      bodySmall: sans(
        size: 12,
        height: 16,
        weight: FontWeight.w500,
        color: AppColorTokens.muted,
      ),
      labelLarge: sans(
        size: 14,
        height: 20,
        weight: FontWeight.w500,
        color: AppColorTokens.body,
      ),
      labelMedium: sans(
        size: 14,
        height: 20,
        weight: FontWeight.w500,
        color: AppColorTokens.body,
      ),
      labelSmall: sans(
        size: 12,
        height: 16,
        weight: FontWeight.w500,
        color: AppColorTokens.muted,
      ),
    );
  }

  /// Narrative dashboard / pet-detail section titles (sentence case from l10n).
  static TextStyle sectionNarrativeTitle(TextTheme textTheme) {
    return (textTheme.titleSmall ?? const TextStyle()).copyWith(
      fontWeight: FontWeight.w600,
      color: AppColorTokens.heading,
    );
  }

  /// Eyebrow / compact section chrome (uppercase metadata only).
  static TextStyle sectionEyebrow(TextTheme textTheme) {
    return (textTheme.labelSmall ?? const TextStyle()).copyWith(
      fontWeight: FontWeight.w700,
      letterSpacing: _trackingUppercase * 12,
      color: AppColorTokens.muted,
    );
  }
}
