import 'package:flutter/material.dart';

import '../branding/logo_assets.dart';
import '../theme/app_color_tokens.dart';

/// How the canonical AgathaTrack care mark is framed on its parent surface.
enum CareMarkFrame {
  /// Transparent mark only — parent surface shows through.
  none,

  /// Landing/marketing lockup: `landingSurface` fill with `landingLine` border.
  landingSurfaceBordered,
}

/// Canonical dual-colour care mark (plum + teal arch) for light surfaces.
///
/// Surround colours such as `petCareSoft` or `landingTealSoft` are not applied
/// here; see `docs/design/tokens.md` § Logo usage.
class CareMark extends StatelessWidget {
  const CareMark({
    super.key,
    required this.size,
    this.frame = CareMarkFrame.none,
    this.onDarkBackground = false,
    this.borderRadius = 16,
    this.framePadding = 5,
    this.semanticLabel,
  });

  final double size;
  final CareMarkFrame frame;
  final bool onDarkBackground;
  final double borderRadius;
  final double framePadding;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final assetPath = LogoAssets.careMarkPng(onDarkBackground: onDarkBackground);
    final mark = Image.asset(
      assetPath,
      width: size,
      height: size,
      fit: BoxFit.contain,
      excludeFromSemantics: semanticLabel == null,
      semanticLabel: semanticLabel,
    );

    if (frame == CareMarkFrame.none) {
      return mark;
    }

    final outer = size + framePadding * 2;
    return SizedBox(
      width: outer,
      height: outer,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: AppColorTokens.landingSurface,
          borderRadius: BorderRadius.circular(borderRadius),
          border: Border.all(color: AppColorTokens.landingLine),
        ),
        child: Padding(
          padding: EdgeInsets.all(framePadding),
          child: mark,
        ),
      ),
    );
  }
}