import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_origin_pending_provider.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';

void main() {
  test('care origin pending clears on take', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);

    const saved = CareReturnState(
      scope: CareScope.all(listFilter: {'pet-1'}),
      accountId: 'acct',
      sessionEpoch: 0,
    );
    container.read(careOriginPendingProvider.notifier).capture(saved);
    expect(container.read(careOriginPendingProvider), saved);
    expect(container.read(careOriginPendingProvider.notifier).take(), saved);
    expect(container.read(careOriginPendingProvider), isNull);
  });
}
