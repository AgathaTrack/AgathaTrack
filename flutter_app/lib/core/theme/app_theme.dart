import 'package:flutter/material.dart';

import 'app_color_tokens.dart';
import 'app_font_families.dart';
import 'app_product_typography.dart';
import 'experience_colors.dart';

/// Material 3 theme — warm neutrals, guardian plum default primary.
///
/// Organisation teal and mode-specific tokens live in [ExperienceColors].
/// See `docs/design/tokens.md`.
class AppTheme {
  AppTheme._();

  // Legacy org widget aliases → organisation token family (Phase 1 migrates call sites).
  static const Color orgBlue = AppColorTokens.organizationLight;
  static const Color orgBlueDarker = AppColorTokens.organizationSoft;
  static const Color orgIconBg = AppColorTokens.organizationSoft;
  static const Color orgIconFg = AppColorTokens.organizationPrimary;
  static const Color orgCharityBg = AppColorTokens.organizationSoft;
  static const Color orgCharityFg = AppColorTokens.organizationPrimary;
  static const Color orgBadgeBg = AppColorTokens.organizationLight;
  static const Color orgBadgeFg = AppColorTokens.organizationPrimary;
  static const Color orgCharityBadgeBg = AppColorTokens.organizationLight;
  static const Color orgCharityBadgeFg = AppColorTokens.organizationPrimary;
  static const Color orgSuperUserBg = AppColorTokens.warmAccentLight;
  static const Color orgSuperUserFg = AppColorTokens.warmAccentText;
  static const Color orgChipBg = AppColorTokens.organizationLight;
  static const Color orgChipFg = AppColorTokens.organizationPrimary;

  static ThemeData get lightTheme {
    const colorScheme = ColorScheme(
      brightness: Brightness.light,
      primary: AppColorTokens.petCarePrimary,
      onPrimary: AppColorTokens.inverse,
      primaryContainer: AppColorTokens.guardianLight,
      onPrimaryContainer: AppColorTokens.guardianActive,
      secondary: AppColorTokens.organizationPrimary,
      onSecondary: AppColorTokens.inverse,
      secondaryContainer: AppColorTokens.organizationLight,
      onSecondaryContainer: AppColorTokens.organizationActive,
      tertiary: AppColorTokens.warmAccent,
      onTertiary: AppColorTokens.heading,
      tertiaryContainer: AppColorTokens.warmAccentLight,
      onTertiaryContainer: AppColorTokens.heading,
      error: AppColorTokens.danger,
      onError: AppColorTokens.inverse,
      errorContainer: AppColorTokens.dangerLight,
      onErrorContainer: AppColorTokens.danger,
      surface: AppColorTokens.surface,
      onSurface: AppColorTokens.body,
      onSurfaceVariant: AppColorTokens.muted,
      outline: AppColorTokens.border,
      outlineVariant: AppColorTokens.borderStrong,
      shadow: AppColorTokens.shadow,
      surfaceContainerHighest: AppColorTokens.surfaceAlt,
      surfaceContainerHigh: AppColorTokens.surfaceAlt,
      surfaceContainer: AppColorTokens.surface,
      surfaceContainerLow: AppColorTokens.surface,
      surfaceContainerLowest: AppColorTokens.background,
    );

    final textTheme = AppProductTypography.build();

    return ThemeData(
      useMaterial3: true,
      colorScheme: colorScheme,
      fontFamily: AppFontFamilies.sans,
      textTheme: textTheme,
      primaryTextTheme: textTheme,
      scaffoldBackgroundColor: AppColorTokens.background,
      extensions: const [ExperienceColors.light],
      appBarTheme: AppBarTheme(
        centerTitle: true,
        elevation: 0,
        scrolledUnderElevation: 1,
        backgroundColor: AppColorTokens.surface,
        foregroundColor: AppColorTokens.heading,
        titleTextStyle: textTheme.titleLarge?.copyWith(
          color: AppColorTokens.heading,
        ),
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        color: AppColorTokens.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: AppColorTokens.border),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AppColorTokens.surface,
        labelStyle: textTheme.labelLarge,
        hintStyle: textTheme.bodyMedium?.copyWith(color: AppColorTokens.muted),
        helperStyle: textTheme.bodySmall,
        errorStyle: textTheme.bodySmall?.copyWith(color: AppColorTokens.danger),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: AppColorTokens.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: AppColorTokens.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(
            color: AppColorTokens.petCarePrimary,
            width: 2,
          ),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: AppColorTokens.danger),
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: AppColorTokens.petCarePrimary,
        foregroundColor: AppColorTokens.inverse,
        elevation: 2,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: AppColorTokens.petCarePrimary,
          foregroundColor: AppColorTokens.inverse,
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          minimumSize: const Size(48, 48),
          foregroundColor: AppColorTokens.petCarePrimary,
        ),
      ),
      tabBarTheme: const TabBarThemeData(
        labelColor: AppColorTokens.petCarePrimary,
        unselectedLabelColor: AppColorTokens.muted,
        indicatorColor: AppColorTokens.petCarePrimary,
      ),
      dividerTheme: const DividerThemeData(color: AppColorTokens.border),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: AppColorTokens.snackBarSurface,
        contentTextStyle: textTheme.bodyMedium?.copyWith(
          color: AppColorTokens.inverse,
        ),
        actionTextColor: AppColorTokens.inverse,
        closeIconColor: AppColorTokens.inverse,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: AppColorTokens.surface,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.all(Radius.circular(20)),
        ),
        titleTextStyle: textTheme.headlineMedium?.copyWith(
          color: AppColorTokens.heading,
        ),
        contentTextStyle: textTheme.bodyLarge,
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: AppColorTokens.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
        showDragHandle: true,
        dragHandleColor: AppColorTokens.borderStrong,
      ),
      listTileTheme: const ListTileThemeData(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.all(Radius.circular(12)),
        ),
        contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        minVerticalPadding: 12,
      ),
      chipTheme: ChipThemeData(
        backgroundColor: AppColorTokens.surfaceAlt,
        labelStyle: textTheme.labelMedium,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: AppColorTokens.petCarePrimary,
      ),
      checkboxTheme: CheckboxThemeData(
        fillColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return AppColorTokens.petCarePrimary;
          }
          return null;
        }),
      ),
      radioTheme: RadioThemeData(
        fillColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return AppColorTokens.petCarePrimary;
          }
          return AppColorTokens.muted;
        }),
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return AppColorTokens.inverse;
          }
          return AppColorTokens.surface;
        }),
        trackColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return AppColorTokens.petCarePrimary;
          }
          return AppColorTokens.border;
        }),
      ),
    );
  }
}
