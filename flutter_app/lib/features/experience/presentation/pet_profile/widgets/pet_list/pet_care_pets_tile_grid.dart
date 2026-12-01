import 'package:flutter/material.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import 'package:pet_profile_app/l10n/app_localizations.dart';
import '../../utils/pet_care_dashboard_helpers.dart';

/// Whether care-entry data for tile status lines has resolved.
enum CareSummaryResolution {
  /// Care entries have not loaded yet — omit status lines.
  loading,

  /// Care entries failed — omit false "all set" claims on tiles.
  unavailable,

  /// Care entries loaded; [careSummary] may still be null when the list is empty.
  ready,
}

/// Dashboard-aligned unified pet tiles in a responsive wrap grid for guardian list screens.
class PetCarePetsTileGrid extends StatelessWidget {
  const PetCarePetsTileGrid({
    super.key,
    required this.pets,
    required this.careSummary,
    required this.onPetTap,
    this.careEntries,
    this.careSummaryResolution = CareSummaryResolution.ready,
    this.selectionMode = false,
    this.selectedPetIds = const {},
    this.onToggleSelection,
  });

  final List<Pet> pets;
  final PetCareTodayCareSummary? careSummary;
  final List<HealthEntry>? careEntries;
  final CareSummaryResolution careSummaryResolution;
  final ValueChanged<Pet> onPetTap;
  final bool selectionMode;
  final Set<String> selectedPetIds;
  final ValueChanged<Pet>? onToggleSelection;

  static const double _spacing = 12;

  static int columnsForWidth(double width) {
    if (width >= 900) return 3;
    return 2;
  }

  static double tileWidthFor(double maxWidth) {
    final columns = columnsForWidth(maxWidth);
    final computed = (maxWidth - (columns - 1) * _spacing) / columns;
    final target = PetTileDimensions.widthFor(maxWidth);
    return computed.clamp(PetTileDimensions.minWidth, target);
  }

  @override
  Widget build(BuildContext context) {
    if (pets.isEmpty) return const SizedBox.shrink();

    final l = AppLocalizations.of(context)!;
    final sorted = [...pets];
    sortPetsByCreatedAt(sorted);
    final tileHeight = PetTileDimensions.heightFor(context);

    return LayoutBuilder(
      builder: (context, constraints) {
        final tileWidth = tileWidthFor(constraints.maxWidth);
        return Wrap(
          spacing: _spacing,
          runSpacing: _spacing,
          children: [
            for (final pet in sorted)
              SizedBox(
                width: tileWidth,
                child: _tileFor(
                  context,
                  pet: pet,
                  l: l,
                  tileWidth: tileWidth,
                  tileHeight: tileHeight,
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _tileFor(
    BuildContext context, {
    required Pet pet,
    required AppLocalizations l,
    required double tileWidth,
    required double tileHeight,
  }) {
    final theme = Theme.of(context);
    final PetTileStatusLineData? statusLine = switch (careSummaryResolution) {
      CareSummaryResolution.loading || CareSummaryResolution.unavailable =>
        const PetTileStatusLineData(label: ''),
      CareSummaryResolution.ready =>
        careSummary == null
            ? const PetTileStatusLineData(label: '')
            : resolvePetTileStatusLine(
                l: l,
                pet: pet,
                context: PetTileContext.petCare,
                careStatus: petCareStatusFor(pet, careSummary!),
                careSnapshot: careEntries != null
                    ? petTileCareSnapshotForPet(
                        pet: pet,
                        careSummary: careSummary!,
                        entries: careEntries!,
                      )
                    : null,
              ),
    };
    final selected = selectedPetIds.contains(pet.id);

    final tile = UnifiedPetTile(
      pet: pet,
      width: tileWidth,
      height: tileHeight,
      statusLine: statusLine,
      onTap: () {
        if (selectionMode) {
          onToggleSelection?.call(pet);
        } else {
          onPetTap(pet);
        }
      },
    );

    if (!selectionMode) return tile;

    return Semantics(
      selected: selected,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          tile,
          if (selected)
            Positioned.fill(
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: theme.colorScheme.primary,
                      width: 2,
                    ),
                  ),
                ),
              ),
            ),
          Positioned(
            top: 6,
            right: 6,
            child: CircleAvatar(
              radius: 12,
              backgroundColor: selected
                  ? theme.colorScheme.primary
                  : theme.colorScheme.surface.withValues(alpha: 0.92),
              foregroundColor: selected
                  ? theme.colorScheme.onPrimary
                  : theme.colorScheme.onSurfaceVariant,
              child: Icon(
                selected ? Icons.check : Icons.circle_outlined,
                size: 16,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
