import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

/// Pets that may be selected when creating a care entry.
///
/// Same custody scope as the Pet Care shell ([PetListController.guardianShellPets]),
/// excluding passed-away pets (aligned with away-plan pet pickers) and pets the
/// person may only log care for (PEOPLE-CARE-TEAM-R-053).
List<Pet> healthEntryEligiblePets(List<Pet> allPets) {
  return PetListController()
      .guardianShellPets(allPets)
      .where((pet) => !pet.passedAway && pet.canManageCareItems)
      .toList(growable: false);
}
