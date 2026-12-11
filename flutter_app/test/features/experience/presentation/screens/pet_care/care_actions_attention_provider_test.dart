import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/care_actions_attention_provider.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_providers.dart';

void main() {
  test(
    'the Care nav badge reads the household total of the shared snapshot',
    () {
      final container = ProviderContainer(
        overrides: [
          careAttentionSnapshotProvider.overrideWithValue(
            const CareAttentionResolved(
              eligiblePets: [],
              household: CareHouseholdAttention(
                units: CareAttentionUnits(overdue: 2, dueToday: 1),
                mutedOmittedPetCount: 1,
              ),
              petStatus: {},
              petAttention: {},
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      expect(container.read(careActionsAttentionCountProvider), 3);
    },
  );

  test('loading and unavailable snapshots read as 0 on the badge only', () {
    for (final snapshot in const [
      CareAttentionLoading(),
      CareAttentionUnavailable(),
    ]) {
      final container = ProviderContainer(
        overrides: [careAttentionSnapshotProvider.overrideWithValue(snapshot)],
      );
      addTearDown(container.dispose);

      expect(container.read(careActionsAttentionCountProvider), 0);
    }
  });
}
