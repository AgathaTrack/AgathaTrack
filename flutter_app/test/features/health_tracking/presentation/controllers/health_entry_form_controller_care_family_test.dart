import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_taxonomy/domain/care_importance.dart';
import 'package:pet_profile_app/features/care_taxonomy/domain/care_setting.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/repositories/health_repository.dart';
import 'package:pet_profile_app/features/health_tracking/domain/usecases/create_health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/usecases/get_health_entries.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/controllers/health_entry_form_controller.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/controllers/health_entry_form_outcomes.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/care_family.dart';

class _CapturingHealthRepository implements HealthRepository {
  HealthEntry? created;

  @override
  Future<HealthEntry> createEntry(HealthEntry entry) async {
    created = entry;
    return entry.copyWith(id: 'created-1');
  }

  @override
  Future<List<HealthEntry>> getEntries({
    String? petId,
    HealthEntryType? type,
  }) async => [];

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('create requires care family before submit succeeds', () async {
    final repository = _CapturingHealthRepository();
    final container = ProviderContainer(
      overrides: [
        healthRepositoryProvider.overrideWithValue(repository),
        createHealthEntryProvider.overrideWithValue(
          CreateHealthEntry(repository),
        ),
        getHealthEntriesProvider.overrideWithValue(
          GetHealthEntries(repository),
        ),
      ],
    );

    final params = const HealthEntryFormParams(petId: 'p1');
    final controller = container.read(
      healthEntryFormControllerProvider(params).notifier,
    );

    controller.setName('Evening pill');
    controller.setDueDate(DateTime(2025, 9, 1));

    final blocked = await controller.submit();
    expect(blocked, isA<HealthEntrySubmitValidationFailed>());

    controller.setCareFamily(CareFamily.medication);
    final success = await controller.submit(skipMarkCompletedCheck: true);
    expect(success, isA<HealthEntrySubmitSuccess>());
    expect(repository.created?.careFamily, CareFamily.medication);
    expect(repository.created?.careSetting, CareSetting.home);
    expect(repository.created?.careImportance, CareImportance.essential);
    expect(repository.created?.importanceOverridden, isFalse);

    container.dispose();
  });
}
