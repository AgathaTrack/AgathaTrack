import 'package:flutter/material.dart';

/// Application-wide constants.
class AppConstants {
  AppConstants._();

  /// The key used to store pet data in SharedPreferences.
  static const String petsStorageKey = 'pets_data';

  /// The application title displayed in the app bar.
  static const String appTitle = 'AgathaTrack';

  /// List of supported pet species.
  static const List<String> species = [
    'Dog',
    'Cat',
    'Bird',
    'Fish',
    'Rabbit',
    'Hamster',
    'Ferret',
    'Horse / Poney',
    'Other',
  ];

  static const List<String> speciesWithoutNeutering = [
    'Bird',
    'Fish',
    'Hamster',
    'Ferret',
    'Horse / Poney',
  ];

  /// True when [species] is one of [AppConstants.species] (case-insensitive).
  /// Null, blank and unrecognised values are not known, so callers can show a
  /// neutral fallback instead of guessing.
  static bool isKnownSpecies(String? species) =>
      canonicalSpecies(species) != null;

  /// The entry of [AppConstants.species] matching [species] ignoring case and
  /// surrounding whitespace (`'dog'` → `'Dog'`), or null when unrecognised.
  static String? canonicalSpecies(String? species) {
    final key = species?.trim().toLowerCase();
    if (key == null || key.isEmpty) return null;
    for (final s in AppConstants.species) {
      if (s.toLowerCase() == key) return s;
    }
    return null;
  }

  static IconData speciesIcon(String species) {
    switch (species.toLowerCase()) {
      case 'dog':
        return Icons.pets;
      case 'cat':
        return Icons.catching_pokemon;
      case 'bird':
        return Icons.flutter_dash;
      case 'fish':
        return Icons.water;
      case 'rabbit':
        return Icons.cruelty_free;
      case 'hamster':
        return Icons.cruelty_free;
      case 'ferret':
        return Icons.pets;
      case 'horse / poney':
        return Icons.pets;
      default:
        return Icons.pets;
    }
  }

  static Widget _speciesEmojiWidget(String emoji, {required double size}) {
    return SizedBox(
      width: size,
      height: size,
      child: Center(
        child: Text(
          emoji,
          style: TextStyle(fontSize: size * 0.75, height: 1),
          textAlign: TextAlign.center,
        ),
      ),
    );
  }

  static Widget speciesIconWidget(
    String species, {
    double size = 32,
    Color? color,
  }) {
    switch (species.toLowerCase()) {
      case 'dog':
        return _speciesEmojiWidget('🐕', size: size);
      case 'cat':
        return _speciesEmojiWidget('🐱', size: size);
      case 'horse / poney':
        return _speciesEmojiWidget('🐴', size: size);
      default:
        return Icon(speciesIcon(species), size: size, color: color);
    }
  }
}
