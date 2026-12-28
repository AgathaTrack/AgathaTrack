import 'package:flutter/material.dart';

import '../../../../../../core/theme/app_color_tokens.dart';
import '../../../../../../core/utils/constants.dart';
import '../../../../../pet_profile/pet_profile.dart';

/// Care-only fallback shared by compact Care pet cards.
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
