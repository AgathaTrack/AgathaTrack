import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/entities/pet.dart';
import 'pet_providers.dart';

/// Whether the signed-in person may add and change Care Items for a pet
/// (PEOPLE-CARE-TEAM-R-053). An unknown pet reads as allowed: the server
/// decides, and the app only avoids offering what it would refuse.
final canManageCareItemsProvider = Provider.family<bool, String>((ref, petId) {
  bool? inList(AsyncValue<List<Pet>> pets) => pets.valueOrNull
      ?.where((pet) => pet.id == petId)
      .firstOrNull
      ?.canManageCareItems;
  return inList(ref.watch(petListProvider)) ??
      inList(ref.watch(allPetsIncludingOrgProvider)) ??
      true;
});

/// Whether "Add care" is worth offering across [pets]. With no pets yet, the
/// add flow explains what is missing.
bool canAddCareForAny(Iterable<Pet> pets) =>
    pets.isEmpty || pets.any((pet) => pet.canManageCareItems);
