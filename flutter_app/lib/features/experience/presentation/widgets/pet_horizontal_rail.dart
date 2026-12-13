import 'package:flutter/material.dart';

import 'horizontal_carousel_controls.dart';

/// Shared horizontal pet rail: [ListView] inside [HorizontalCarouselControls].
///
/// Dashboard and the compact Care selector pass different [itemBuilder]
/// implementations and [scrollStep] values; layout and chevron behaviour stay
/// identical.
class PetHorizontalRail extends StatelessWidget {
  const PetHorizontalRail({
    super.key,
    required this.height,
    required this.itemCount,
    required this.itemBuilder,
    required this.scrollStep,
    this.scrollController,
    this.padding = const EdgeInsets.only(bottom: 4),
    this.separatorWidth = 12,

    /// When set, builds every tile for focus traversal (compact selector).
    this.cacheExtent,
  });

  final double height;
  final int itemCount;
  final IndexedWidgetBuilder itemBuilder;
  final double scrollStep;
  final ScrollController? scrollController;
  final EdgeInsets padding;
  final double separatorWidth;
  final double? cacheExtent;

  @override
  Widget build(BuildContext context) {
    return HorizontalCarouselControls(
      height: height,
      scrollStep: scrollStep,
      builder: (carouselController) {
        final controller = scrollController ?? carouselController;
        return ListView.separated(
          controller: controller,
          scrollDirection: Axis.horizontal,
          padding: padding,
          cacheExtent: cacheExtent ?? 0,
          itemCount: itemCount,
          separatorBuilder: (_, __) => SizedBox(width: separatorWidth),
          itemBuilder: itemBuilder,
        );
      },
    );
  }
}
