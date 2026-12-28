import 'package:flutter/material.dart';

import '../../../../core/utils/constants.dart';
import '../../../../l10n/app_localizations.dart';
import '../utils/pet_species_display.dart';

/// Species-aware identity when no photo is available (UI/UX §13).
///
/// * Known [species] → the shared species illustration
///   (`AppConstants.speciesIconWidget`).
/// * Null, blank or unrecognised [species] → a neutral image icon. The species
///   is never guessed.
///
/// The artwork scales to the slot (30 px avatar through the profile header) and
/// carries its own "no photo" label — it is never announced as "Photo of …".
class PetPhotoPlaceholder extends StatelessWidget {
  const PetPhotoPlaceholder({
    super.key,
    this.fit = BoxFit.cover,
    this.species,
    this.petName,
    this.backgroundColor,
    this.artwork,
    this.artworkFraction = 0.55,
  });

  /// Kept for call-site symmetry with photos; the artwork always fits its slot.
  final BoxFit fit;
  final String? species;
  final String? petName;
  final Color? backgroundColor;
  final Widget? artwork;

  /// Share of the slot's shorter side the artwork occupies; the rest is padding
  /// so the art stays inside a circular clip.
  final double artworkFraction;
  static const _artworkBase = 48.0;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final canonical = AppConstants.canonicalSpecies(species);

    return Semantics(
      label: l == null ? null : _label(l, canonical),
      container: true,
      image: true,
      child: ColoredBox(
        color: backgroundColor ?? theme.colorScheme.surfaceContainerHighest,
        child: ExcludeSemantics(
          // Fractional box + FittedBox scales the artwork to the slot without
          // LayoutBuilder, which would break IntrinsicHeight ancestors (the
          // profile header).
          child: Center(
            child: FractionallySizedBox(
              widthFactor: artworkFraction,
              heightFactor: artworkFraction,
              child: FittedBox(
                fit: BoxFit.contain,
                child:
                    artwork ??
                    (canonical != null
                        ? AppConstants.speciesIconWidget(
                            canonical,
                            size: _artworkBase,
                            color: theme.colorScheme.primary,
                          )
                        : Icon(
                            Icons.image_outlined,
                            size: _artworkBase,
                            color: theme.colorScheme.onSurfaceVariant,
                          )),
              ),
            ),
          ),
        ),
      ),
    );
  }

  String _label(AppLocalizations l, String? canonical) {
    final name = petName?.trim() ?? '';
    if (name.isEmpty) return l.petPhotoPlaceholderGenericSemantics;
    if (canonical == null) return l.petPhotoPlaceholderNeutralSemantics(name);
    return l.petPhotoPlaceholderSemantics(
      name,
      localizedPetSpecies(l, canonical),
    );
  }
}
