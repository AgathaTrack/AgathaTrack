import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_actions_dock.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/widgets/health_entry_form/health_entry_eligible_pets.dart';
import 'package:pet_profile_app/features/pet_profile/data/models/pet_model.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import '../../../../helpers/fakes.dart';

const _mine = Pet(id: 'mine', name: 'Rex', species: 'dog');
const _logOnly = Pet(
  id: 'log-only',
  name: 'Mia',
  species: 'cat',
  isShared: true,
  canManageCareItems: false,
);

void main() {
  test('reads the server permission and survives a round trip', () {
    Map<String, dynamic> json(Object? allowed) => {
      'id': 'p1',
      'name': 'Mia',
      if (allowed != null) 'can_manage_care_items': allowed,
    };
    expect(PetModel.fromJson(json(false)).toEntity().canManageCareItems, false);
    expect(PetModel.fromJson(json(true)).toEntity().canManageCareItems, true);
    expect(PetModel.fromJson(json(null)).toEntity().canManageCareItems, true);
    expect(PetModel.fromEntity(_logOnly).canManageCareItems, false);
    expect(_logOnly.copyWith(name: 'Mimi').canManageCareItems, false);
  });

  test(
    'provider answers per pet and leaves unknown pets to the server',
    () async {
      final container = ProviderContainer(
        overrides: [
          petListProvider.overrideWith(() => TestPetListNotifier([_mine])),
          allPetsIncludingOrgProvider.overrideWith((ref) async => [_logOnly]),
        ],
      );
      addTearDown(container.dispose);
      await container.read(petListProvider.future);
      await container.read(allPetsIncludingOrgProvider.future);

      expect(container.read(canManageCareItemsProvider('mine')), isTrue);
      expect(container.read(canManageCareItemsProvider('log-only')), isFalse);
      expect(container.read(canManageCareItemsProvider('unknown')), isTrue);
    },
  );

  test('the add form offers only pets the person may add care for', () {
    expect(healthEntryEligiblePets([_mine, _logOnly]), [_mine]);
  });

  test('Add care follows the pets in scope', () {
    const all = CareScope.all();
    expect(canAddCareInScope(all, const []), isTrue);
    expect(canAddCareInScope(all, [_mine, _logOnly]), isTrue);
    expect(canAddCareInScope(all, [_logOnly]), isFalse);
    expect(
      canAddCareInScope(const CareScope.pet('log-only'), [_mine, _logOnly]),
      isFalse,
    );
  });
}
