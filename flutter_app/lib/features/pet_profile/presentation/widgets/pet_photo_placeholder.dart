import 'package:flutter/material.dart';

import '../../../../core/utils/constants.dart';
import '../../../../l10n/app_localizations.dart';
import '../utils/pet_species_display.dart';

/// Bundled default art when a pet has no uploaded photo (legacy fallback).
abstract final class PetPhotoPlaceholderAssets {
  static const defaultPhoto = 'assets/pets/pet-photo-placeholder.jpg';
}

/// Species-aware identity when no photo is available (UI/UX §13).
class PetPhotoPlaceholder extends StatelessWidget {
  const PetPhotoPlaceholder({
    super.key,
    this.fit = BoxFit.cover,
    this.semanticLabel,
    this.species,
    this.petName,
    this.useSpeciesIdentity = true,
  });

  final BoxFit fit;
  final String? semanticLabel;

  /// When set with [useSpeciesIdentity], shows species icon instead of stock art.
  final String? species;
  final String? petName;
  final bool useSpeciesIdentity;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final label = semanticLabel ?? _defaultSemantics(l);
    if (useSpeciesIdentity &&
        species != null &&
        species!.trim().isNotEmpty &&
        l != null) {
      final theme = Theme.of(context);
      final speciesLabel = localizedPetSpecies(l, species!);
      return Semantics(
        label:
            label ??
            l.petPhotoPlaceholderSemantics(petName ?? '', speciesLabel),
        container: true,
        child: ColoredBox(
          color: theme.colorScheme.surfaceContainerHighest,
          child: Center(
            child: ExcludeSemantics(
              child: AppConstants.speciesIconWidget(
                species!,
                size: 48,
                color: theme.colorScheme.primary,
              ),
            ),
          ),
        ),
      );
    }

    return Image.asset(
      PetPhotoPlaceholderAssets.defaultPhoto,
      fit: fit,
      semanticLabel: label,
      errorBuilder: (_, __, ___) => const ColoredBox(color: Color(0xFFE8E1E3)),
    );
  }

  String? _defaultSemantics(AppLocalizations? l) {
    if (l == null || petName == null || species == null) return semanticLabel;
    if (species!.trim().isEmpty) return semanticLabel;
    return l.petPhotoPlaceholderSemantics(
      petName!,
      localizedPetSpecies(l, species!),
    );
  }
}
