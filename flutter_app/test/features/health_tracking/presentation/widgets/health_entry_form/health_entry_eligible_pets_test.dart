import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/widgets/health_entry_form/health_entry_eligible_pets.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';

void main() {
  test('healthEntryEligiblePets excludes org inventory and passed-away', () {
    final pets = [
      const Pet(id: '1', name: 'Owned', species: 'dog'),
      const Pet(
        id: '2',
        name: 'Shared',
        species: 'dog',
        isShared: true,
        petParentName: 'Alex',
      ),
      const Pet(
        id: '3',
        name: 'Org',
        species: 'dog',
        organizationId: 'org-1',
        organizationName: 'Shelter',
      ),
      const Pet(id: '4', name: 'Gone', species: 'dog', passedAway: true),
    ];

    final eligible = healthEntryEligiblePets(pets);

    expect(eligible.map((p) => p.id).toList(), ['1', '2']);
  });
}
