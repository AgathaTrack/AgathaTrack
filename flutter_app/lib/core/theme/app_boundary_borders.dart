import 'package:flutter/material.dart';

import 'app_color_tokens.dart';

/// Shared shapes for interactive boundaries (inputs, bordered cards).
///
/// See `docs/design/system.md` §6.3 and `docs/design/tokens.md` §Boundary tokens.
abstract final class AppBoundaryBorders {
  static const double inputRadius = 12;
  static const double cardRadius = 16;
  static const double focusBorderWidth = 2;
  static const double focusHaloSpread = 3;

  static BorderRadius get inputBorderRadius =>
      BorderRadius.circular(inputRadius);

  static BorderRadius get cardBorderRadius => BorderRadius.circular(cardRadius);

  static OutlineInputBorder inputRest() => OutlineInputBorder(
    borderRadius: inputBorderRadius,
    borderSide: const BorderSide(color: AppColorTokens.boundaryInputRest),
  );

  static OutlineInputBorder inputHover() => OutlineInputBorder(
    borderRadius: inputBorderRadius,
    borderSide: const BorderSide(color: AppColorTokens.boundaryInputHover),
  );

  static OutlineInputBorder inputFocused() => OutlineInputBorder(
    borderRadius: inputBorderRadius,
    borderSide: const BorderSide(
      color: AppColorTokens.boundaryInputFocus,
      width: focusBorderWidth,
    ),
  );

  static OutlineInputBorder inputError() => OutlineInputBorder(
    borderRadius: inputBorderRadius,
    borderSide: const BorderSide(
      color: AppColorTokens.boundaryInputError,
      width: focusBorderWidth,
    ),
  );

  static RoundedRectangleBorder cardOnCanvas() => RoundedRectangleBorder(
    borderRadius: cardBorderRadius,
    side: const BorderSide(color: AppColorTokens.boundaryCard),
  );

  /// Outer halo for focused fields — pairs with [inputFocused] on the control.
  static List<BoxShadow> focusHalo() => const [
    BoxShadow(
      color: AppColorTokens.boundaryFocusRing,
      spreadRadius: focusHaloSpread,
      blurRadius: 0,
    ),
  ];
}
