import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/controllers/pet_report_export_controller.dart';

void main() {
  test('export guard blocks concurrent requests', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);

    const binding = PetReportSessionBinding(accountId: 'a', sessionEpoch: 1);
    final guard = container.read(petReportExportGuardProvider.notifier);

    expect(guard.tryStartChooser(binding), isTrue);
    expect(guard.tryStartPet(binding, 'p1'), isFalse);
    expect(guard.tryStartChooser(binding), isFalse);

    guard.clear();
    expect(guard.tryStartPet(binding, 'p1'), isTrue);
  });

  test('progress ticket dismisses only matching dialog', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);

    const binding = PetReportSessionBinding(accountId: 'a', sessionEpoch: 1);
    final guard = container.read(petReportExportGuardProvider.notifier);
    guard.tryStartPet(binding, 'p1');

    final t1 = guard.markProgressOpen();
    final t2 = guard.markProgressOpen();
    expect(t2, isNot(equals(t1)));

    guard.markProgressClosed(t1);
    expect(container.read(petReportExportGuardProvider)?.progressOpen, isTrue);

    guard.markProgressClosed(t2);
    expect(container.read(petReportExportGuardProvider)?.progressOpen, isFalse);
  });
}
