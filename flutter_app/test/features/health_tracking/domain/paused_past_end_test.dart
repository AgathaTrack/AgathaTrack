import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/health_entry_series_closed.dart';

void main() {
  final entry = HealthEntry(
    id: 'e1',
    petId: 'p1',
    name: 'Heartworm',
    type: HealthEntryType.preventive,
    frequency: HealthFrequency.monthly,
    startDate: DateTime(2026, 1, 1),
    repeatEndDate: DateTime(2027, 1, 10),
  );
  final afterEnd = DateTime(2027, 1, 13);

  test('active care past its end date reads as closed', () {
    expect(isHealthEntrySeriesClosedAt(entry, afterEnd), isTrue);
  });

  test('paused care past its end date stays open for the owner to decide', () {
    final paused = entry.copyWith(status: 'paused');
    expect(isHealthEntrySeriesClosedAt(paused, afterEnd), isFalse);
  });
}
