import 'package:flutter/material.dart';
import '../../../../../../core/theme/app_color_tokens.dart';
import 'care_compact_add_pet_navigation.dart';
import '../../../../../../core/widgets/pet_care_dashboard_section_header.dart';
import '../../../../../../l10n/app_localizations.dart';
import '../../../widgets/pet_horizontal_rail.dart';

/// Trailing width for the pinned add-pet affordance on the compact Care rail.
double careCompactAddPetPeekWidth(double viewportWidth) {
  const minTouch = 48.0;
  final third = petCareDashboardPetCardWidth(viewportWidth) / 3;
  return third < minTouch ? minTouch : third;
}

/// Horizontal pet cards with a pinned add-pet peek on the trailing edge.
class CareCompactPinnedPetRail extends StatelessWidget {
  const CareCompactPinnedPetRail({
    super.key,
    required this.height,
    required this.tileWidth,
    required this.peekWidth,
    required this.itemCount,
    required this.itemBuilder,
    required this.scrollController,
    this.scrollStep,
    this.cacheExtent,
  });

  final double height;
  final double tileWidth;
  final double peekWidth;
  final int itemCount;
  final IndexedWidgetBuilder itemBuilder;
  final ScrollController scrollController;
  final double? scrollStep;
  final double? cacheExtent;

  @override
  Widget build(BuildContext context) {
    final step = scrollStep ?? tileWidth + 12;
    return SizedBox(
      height: height,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned.fill(
            right: peekWidth,
            child: PetHorizontalRail(
              height: height,
              scrollStep: step,
              scrollController: scrollController,
              cacheExtent: cacheExtent,
              itemCount: itemCount,
              itemBuilder: itemBuilder,
            ),
          ),
          Positioned(
            right: 0,
            top: 0,
            bottom: 0,
            width: peekWidth,
            child: CareCompactAddPetPeek(
              width: peekWidth,
              height: height,
              onPressed: () => openAddPetFromCompactCare(context),
            ),
          ),
        ],
      ),
    );
  }
}

/// Always-visible trailing slice that opens the add-pet flow.
class CareCompactAddPetPeek extends StatelessWidget {
  const CareCompactAddPetPeek({
    super.key,
    required this.width,
    required this.height,
    required this.onPressed,
  });

  final double width;
  final double height;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    return Semantics(
      button: true,
      identifier: 'care_compact_add_pet',
      label: l.addPet,
      child: Material(
        color: AppColorTokens.petCarePrimary,
        borderRadius: const BorderRadius.horizontal(left: Radius.circular(16)),
        elevation: 1,
        shadowColor: AppColorTokens.shadow,
        child: InkWell(
          key: const Key('care_compact_add_pet'),
          onTap: onPressed,
          borderRadius: const BorderRadius.horizontal(
            left: Radius.circular(16),
          ),
          child: SizedBox(
            width: width,
            height: height,
            child: Icon(
              Icons.add,
              color: AppColorTokens.inverse,
              size: theme.textTheme.titleLarge?.fontSize != null
                  ? theme.textTheme.titleLarge!.fontSize! + 4
                  : 28,
              semanticLabel: l.addPet,
            ),
          ),
        ),
      ),
    );
  }
}
