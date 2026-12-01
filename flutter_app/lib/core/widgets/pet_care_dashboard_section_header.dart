import 'package:flutter/material.dart';

import '../theme/app_color_tokens.dart';
import '../theme/app_product_typography.dart';

/// Top inset and title-to-content gap shared by pet detail section blocks.
const double kPetDetailSectionInsetTop = 16;
const double kPetDetailSectionTitleGap = 10;
const EdgeInsets kPetDetailSectionHorizontalPadding = EdgeInsets.symmetric(
  horizontal: 16,
);

/// Narrative titles vs compact uppercase eyebrows (system.md §2.3).
enum PetCareDashboardSectionTitleStyle { narrative, eyebrow }

/// Eyebrow title for dashboard sections.
class PetCareDashboardSectionHeader extends StatelessWidget {
  const PetCareDashboardSectionHeader({
    super.key,
    required this.title,
    this.style = PetCareDashboardSectionTitleStyle.narrative,
    this.titleColor,
    this.maxLines = 2,
  });

  final String title;
  final PetCareDashboardSectionTitleStyle style;
  final Color? titleColor;
  final int maxLines;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final textStyle = switch (style) {
      PetCareDashboardSectionTitleStyle.narrative =>
        AppProductTypography.sectionNarrativeTitle(
          theme.textTheme,
        ).copyWith(color: titleColor),
      PetCareDashboardSectionTitleStyle.eyebrow =>
        AppProductTypography.sectionEyebrow(
          theme.textTheme,
        ).copyWith(color: titleColor ?? AppColorTokens.muted),
    };
    return Semantics(
      container: true,
      header: true,
      child: Text(
        title,
        maxLines: maxLines,
        overflow: TextOverflow.ellipsis,
        style: textStyle,
      ),
    );
  }
}

/// Section header row: title + optional trailing "All …" action (48px target).
class PetCareDashboardSectionChrome extends StatelessWidget {
  const PetCareDashboardSectionChrome({
    super.key,
    this.title,
    this.titleStyle = PetCareDashboardSectionTitleStyle.narrative,
    this.titleColor,
    this.titleMaxLines = 2,
    this.linkLabel,
    this.onLinkPressed,
    this.linkKey,
  });

  final String? title;
  final PetCareDashboardSectionTitleStyle titleStyle;
  final Color? titleColor;
  final int titleMaxLines;
  final String? linkLabel;
  final VoidCallback? onLinkPressed;
  final Key? linkKey;

  @override
  Widget build(BuildContext context) {
    final showTitle = title != null && title!.isNotEmpty;
    final showLink = linkLabel != null && onLinkPressed != null;

    if (!showTitle && !showLink) return const SizedBox.shrink();

    final titleWidget = showTitle
        ? PetCareDashboardSectionHeader(
            title: title!,
            style: titleStyle,
            titleColor: titleColor,
            maxLines: titleMaxLines,
          )
        : const SizedBox.shrink();
    final linkWidget = showLink
        ? PetCareDashboardSectionLink(
            linkKey: linkKey,
            label: linkLabel!,
            onPressed: onLinkPressed!,
            alignEnd: true,
          )
        : const SizedBox.shrink();

    if (showTitle) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(child: titleWidget),
          if (showLink)
            Flexible(
              fit: FlexFit.loose,
              child: linkWidget,
            ),
        ],
      );
    }

    return Align(alignment: Alignment.centerRight, child: linkWidget);
  }
}

/// Trailing "All …" link for dashboard section chrome.
class PetCareDashboardSectionLink extends StatelessWidget {
  const PetCareDashboardSectionLink({
    super.key,
    required this.label,
    required this.onPressed,
    this.linkKey,
    this.alignEnd = false,
  });

  final String label;
  final VoidCallback onPressed;
  final Key? linkKey;
  final bool alignEnd;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: alignEnd ? Alignment.centerRight : Alignment.centerLeft,
      child: TextButton(
        key: linkKey,
        onPressed: onPressed,
        style: TextButton.styleFrom(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          minimumSize: const Size(48, 48),
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          visualDensity: VisualDensity.standard,
        ),
        child: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          softWrap: false,
        ),
      ),
    );
  }
}

/// Responsive width for compact pet selector cards in the dashboard rail.
double petCareDashboardPetCardWidth(double viewportWidth) {
  if (viewportWidth < 600) return 142;
  if (viewportWidth < 900) return 160;
  if (viewportWidth < 1200) return 170;
  return 172;
}

/// Responsive width for the add-pet tile in the dashboard rail.
double petCareDashboardAddPetTileWidth(double viewportWidth) {
  if (viewportWidth < 600) return 72;
  if (viewportWidth < 900) return 76;
  return 80;
}

/// Minimum card width for the guardian full pets list grid (slightly wider than dashboard rail).
double petCarePetsListCardMinWidth(double viewportWidth) {
  if (viewportWidth < 600) return 156;
  if (viewportWidth < 900) return 180;
  return 200;
}
