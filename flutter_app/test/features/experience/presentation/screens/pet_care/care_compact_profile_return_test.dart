import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/screens/widgets/pet_care_global_events_filters.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/care_compact_profile_return.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_filters.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';

void main() {
  group('compact Care profile return', () {
    test('restoreReturn reapplies scope, filters, and link prime', () {
      final container = ProviderContainer(
        overrides: [
          careScopeAccountIdProvider.overrideWithValue('user-1'),
        ],
      );
      addTearDown(container.dispose);

      const saved = CareReturnState(
        scope: CareScope.pet('pet-ret-1'),
        accountId: 'user-1',
        sessionEpoch: 0,
      );
      container
          .read(careCompactProfileReturnHoldProvider.notifier)
          .capture(
            CareCompactProfileReturnSnapshot(
              careReturn: saved,
              listFilters: const PetCareGlobalEventsFilters(
                cohorts: {PetCareEventsCohortFilter.fosterPets},
              ),
              linkParam: 'pet-ret-1',
            ),
          );

      container.read(careScopeControllerProvider.notifier).select(
        const CareScope.all(),
      );
      expect(
        container.read(careScopeControllerProvider).scope,
        const CareScope.all(),
      );

      // Simulate handleShellBack restoring before context.go.
      final held = container.read(careCompactProfileReturnHoldProvider)!;
      container.read(careScopeControllerProvider.notifier).restoreReturn(
        held.careReturn,
      );
      container
          .read(careCompactListFiltersProvider.notifier)
          .set(held.listFilters);
      container
          .read(careCompactProfileReturnLinkPrimeProvider.notifier)
          .prime(held.linkParam);

      expect(
        container.read(careScopeControllerProvider).scope,
        CareScope.pet('pet-ret-1'),
      );
      expect(
        container.read(careCompactListFiltersProvider).cohorts,
        {PetCareEventsCohortFilter.fosterPets},
      );
      expect(
        container.read(careCompactProfileReturnLinkPrimeProvider),
        'pet-ret-1',
      );
    });
  });
}