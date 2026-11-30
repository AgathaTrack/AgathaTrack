import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/pet_care/calendar/data/models/care_calendar_model.dart';

Map<String, dynamic> _payload(Map<String, dynamic>? recurrence) => {
  'pet_id': 'pet-1',
  'as_of': {'date': '2026-11-30', 'time': '08:00', 'timezone': 'UTC'},
  'starts_on': '2026-11-01',
  'ends_on': '2026-11-28',
  'projection_status': 'complete',
  'before_month': {'items': <Map<String, dynamic>>[]},
  'days': [
    {
      'date': '2026-11-26',
      'items': [
        {
          'health_entry_id': 'entry-1',
          'occurrence_id': null,
          'scheduled_date': '2026-11-26',
          'scheduled_time': '09:00',
          'display_status': 'coming_up',
          'source': 'projected',
          'name': 'Apoquel',
          'type': 'medication',
          'care_family': 'medication',
          'recurrence': ?recurrence,
        },
      ],
    },
  ],
};

void main() {
  test('parses the care item cadence onto the day item', () {
    final result = CareCalendarModel.fromJson(
      _payload({
        'frequency': 'monthly',
        'frequency_interval': 2,
        'repeat_end_date': '2027-03-31',
      }),
    );

    final item = result.days.single.items.single;
    expect(item.recurrence, isNotNull);
    expect(item.recurrence!.frequency, 'monthly');
    expect(item.recurrence!.interval, 2);
    expect(item.recurrence!.repeatEndDate, DateTime(2027, 3, 31));
  });

  test('leaves recurrence null when the wire omits it', () {
    final result = CareCalendarModel.fromJson(_payload(null));

    expect(result.days.single.items.single.recurrence, isNull);
  });

  test(
    'keeps an unrecognised frequency as sent and defaults interval to 1',
    () {
      final result = CareCalendarModel.fromJson(
        _payload({'frequency': 'fortnightly-ish', 'repeat_end_date': null}),
      );

      final recurrence = result.days.single.items.single.recurrence!;
      expect(recurrence.frequency, 'fortnightly-ish');
      expect(recurrence.interval, 1);
      expect(recurrence.repeatEndDate, isNull);
    },
  );
}
