import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/controllers/pet_report_prepared_handoff.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';

Pet _pet() => const Pet(id: 'p1', name: 'Ada', species: 'dog');

void main() {
  test('prepared handoff retains bytes for retry until cleared', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);

    final handoff = PetReportPreparedHandoff(
      bytes: Uint8List.fromList([1, 2, 3]),
      pet: _pet(),
      accountId: 'acct',
      sessionEpoch: 2,
    );
    container.read(petReportPreparedHandoffProvider.notifier).store(handoff);
    expect(container.read(petReportPreparedHandoffProvider)?.bytes.length, 3);
    expect(handoff.sessionMatches('acct', 2), isTrue);
    expect(handoff.sessionMatches('other', 2), isFalse);

    container.read(petReportPreparedHandoffProvider.notifier).clearIf(handoff);
    expect(container.read(petReportPreparedHandoffProvider), isNull);
  });
}
