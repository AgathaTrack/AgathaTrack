import 'package:flutter/material.dart';

import '../../../../../../core/theme/app_color_tokens.dart';
import '../../../../../../core/utils/constants.dart';
import '../../../../../../l10n/app_localizations.dart';
import '../../../../../pet_profile/pet_profile.dart';

/// A shortcut to the same selection as the compact Care pet rail.
class CareCompactPetPicker extends StatelessWidget {
  const CareCompactPetPicker({
    super.key,
    required this.pets,
    required this.selectedIds,
    required this.onTogglePet,
    required this.onClear,
  });

  final List<Pet> pets;
  final Set<String> selectedIds;
  final ValueChanged<String> onTogglePet;
  final VoidCallback onClear;

  // Pet IDs are never empty. PopupMenuButton reserves null for dismissal.
  static const _allPets = '';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l = AppLocalizations.of(context)!;
    final pet = selectedIds.length == 1
        ? pets.where((pet) => selectedIds.contains(pet.id)).firstOrNull
        : null;
    final label =
        pet?.name ??
        (selectedIds.isEmpty ? l.allPets : l.petCount(selectedIds.length));
    const shape = StadiumBorder();

    // Own node: without the boundary the menu's tap and label merge into the
    // surrounding selector container.
    return Semantics(
      container: true,
      button: true,
      identifier: 'care_compact_pet_picker',
      child: Material(
        color: AppColorTokens.compactCarePetSelector,
        shape: shape,
        clipBehavior: Clip.antiAlias,
        child: PopupMenuButton<String>(
          key: const Key('care_compact_pet_picker'),
          tooltip: l.careCompactPetsShownInList,
          position: PopupMenuPosition.under,
          borderRadius: const BorderRadius.all(Radius.circular(24)),
          onSelected: (id) {
            if (id == _allPets) {
              onClear();
            } else {
              onTogglePet(id);
            }
          },
          itemBuilder: (context) => [
            CheckedPopupMenuItem(
              key: const Key('care_compact_pet_picker_all'),
              value: _allPets,
              checked: selectedIds.isEmpty,
              child: Text(l.allPets),
            ),
            for (final option in pets)
              CheckedPopupMenuItem(
                key: Key('care_compact_pet_picker_${option.id}'),
                value: option.id,
                checked: selectedIds.contains(option.id),
                child: Text(option.name),
              ),
          ],
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48, minWidth: 48),
            child: Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(12, 4, 10, 4),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ExcludeSemantics(child: _PickerAvatar(pet: pet)),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelLarge?.copyWith(
                        color: AppColorTokens.inverse,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  const Icon(
                    Icons.keyboard_arrow_down,
                    size: 20,
                    color: AppColorTokens.inverse,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PickerAvatar extends StatelessWidget {
  const _PickerAvatar({required this.pet});

  final Pet? pet;

  @override
  Widget build(BuildContext context) {
    final pet = this.pet;
    if (pet == null) {
      return const Icon(
        Icons.pets_outlined,
        size: 28,
        color: AppColorTokens.inverse,
      );
    }

    return SizedBox.square(
      dimension: 28,
      child: ClipOval(
        child: buildPetPhotoOrPlaceholder(
          photoPath: pet.photoPath,
          apiBaseUrl: resolveApiBaseUrlForPetPhoto(context),
          fit: BoxFit.cover,
          placeholder: CareCompactPetPortrait(pet: pet, isAvatar: true),
        ),
      ),
    );
  }
}

/// Care-only fallback shared by the card and the picker avatar.
class CareCompactPetPortrait extends StatelessWidget {
  const CareCompactPetPortrait({
    super.key,
    required this.pet,
    this.isAvatar = false,
  });

  final Pet pet;
  final bool isAvatar;

  @override
  Widget build(BuildContext context) {
    final asset = switch (AppConstants.canonicalSpecies(pet.species)) {
      'Dog' => 'assets/care_pet_portraits/dog.webp',
      'Cat' => 'assets/care_pet_portraits/cat.webp',
      _ => null,
    };
    return PetPhotoPlaceholder(
      petName: pet.name,
      species: pet.species,
      backgroundColor: isAvatar && asset != null
          ? Colors.transparent
          : AppColorTokens.compactCarePetPortrait,
      artworkFraction: isAvatar ? 0.8 : 0.64,
      artwork: asset == null ? null : Image.asset(asset, width: 96, height: 96),
    );
  }
}
