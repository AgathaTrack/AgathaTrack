import '../../../../l10n/app_localizations.dart';

/// Localized species label for pet identity surfaces (tiles, placeholders).
String localizedPetSpecies(AppLocalizations l, String species) {
  switch (species) {
    case 'Dog':
      return l.speciesDog;
    case 'Cat':
      return l.speciesCat;
    case 'Bird':
      return l.speciesBird;
    case 'Fish':
      return l.speciesFish;
    case 'Rabbit':
      return l.speciesRabbit;
    case 'Hamster':
      return l.speciesHamster;
    case 'Ferret':
      return l.speciesFerret;
    case 'Horse / Poney':
      return l.speciesHorsePoney;
    case 'Other':
      return l.speciesOther;
    default:
      return species.isEmpty ? l.speciesOther : species;
  }
}
