import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_item/data/care_item_wire.dart';

void main() {
  test(
    'occurrenceDetailFromJson parses schedule when entry has open_occurrences',
    () {
      final detail = occurrenceDetailFromJson({
        'occurrence': {
          'id': 'occ-b',
          'scheduled_date': '2026-06-12',
          'status': 'pending',
          'occurrence_status': 'due',
          'origin': 'computed',
        },
        'entry': {
          'id': 'entry-1',
          'pet_id': 'pet-1',
          'name': 'Flea',
          'care_family': 'parasite_prevention',
          'frequency': 'monthly',
          'frequency_interval': 1,
          'recurrence_anchor': 'from_completion',
          'status': 'active',
          'next_due_date': '2026-06-05',
          'open_occurrences': [
            {
              'id': 'occ-a',
              'scheduled_date': '2026-06-05',
              'status': 'overdue',
              'origin': 'computed',
            },
            {
              'id': 'occ-b',
              'scheduled_date': '2026-06-12',
              'status': 'coming_up',
              'origin': 'computed',
            },
          ],
          'as_of': {
            'date': '2026-06-10',
            'time': '09:00',
            'timezone': 'Europe/Paris',
          },
          'estimated_next': null,
        },
        'last_action': null,
      });

      expect(detail.schedule, isNotNull);
      expect(detail.schedule!.openOccurrences, hasLength(2));
      expect(detail.schedule!.intervalDays, 30);
    },
  );

  test('occurrenceDetailFromJson parses dose context from entry', () {
    final detail = occurrenceDetailFromJson({
      'occurrence': {
        'id': 'occ-1',
        'scheduled_date': '2026-06-10',
        'status': 'pending',
        'occurrence_status': 'due',
        'origin': 'computed',
      },
      'entry': {
        'id': 'entry-1',
        'pet_id': 'pet-1',
        'name': 'Meds',
        'care_family': 'medication',
        'dosage': '1 tablet',
        'care_blocks': {
          'product_dose': {'strength': '10 mg', 'form': 'tablet'},
        },
        'status': 'active',
        'as_of': {'date': '2026-06-10', 'time': '09:00', 'timezone': 'UTC'},
      },
    });

    expect(detail.item.doseLine, '1 tablet');
    expect(detail.item.strengthFormLine, '10 mg · tablet');
  });

  test('occurrenceDetailFromJson parses neighbour summaries', () {
    final detail = occurrenceDetailFromJson({
      'occurrence': {
        'id': 'occ-mid',
        'scheduled_date': '2026-06-10',
        'status': 'pending',
        'occurrence_status': 'due',
        'origin': 'computed',
      },
      'entry': {
        'id': 'entry-1',
        'pet_id': 'pet-1',
        'name': 'Flea',
        'status': 'active',
        'as_of': {'date': '2026-06-10', 'time': '09:00', 'timezone': 'UTC'},
      },
      'previous_occurrence': {
        'id': 'occ-prev',
        'scheduled_date': '2026-06-05',
        'occurrence_status': 'done',
        'completed_on': '2026-06-05',
      },
      'next_occurrence': {
        'id': 'occ-next',
        'scheduled_date': '2026-06-15',
        'scheduled_time': '08:00',
        'occurrence_status': 'coming_up',
      },
    });

    expect(detail.previousOccurrence?.id, 'occ-prev');
    expect(detail.nextOccurrence?.scheduledTime, '08:00');
  });

  test('occurrenceDetailFromJson parses marked_at and marked_by_name', () {
    final detail = occurrenceDetailFromJson({
      'occurrence': {
        'id': 'occ-1',
        'scheduled_date': '2026-06-10',
        'status': 'completed',
        'occurrence_status': 'done',
        'marked_at': '2026-11-03T22:07:00.000Z',
        'marked_by_name': 'Frederique Prevost',
        'origin': 'computed',
      },
      'entry': {
        'id': 'entry-1',
        'pet_id': 'pet-1',
        'name': 'Meds',
        'status': 'active',
        'as_of': {'date': '2026-06-10', 'time': '09:00', 'timezone': 'UTC'},
      },
    });

    expect(detail.occurrence.markedByName, 'Frederique Prevost');
    expect(detail.occurrence.markedAt, isNotNull);
    expect(detail.occurrence.showsRecordedAttribution, isTrue);
  });

  test('Undo and item management follow the server permissions', () {
    Map<String, dynamic> json({Object? item, Object? date}) => {
      'occurrence': {
        'id': 'occ-1',
        'scheduled_date': '2026-06-10',
        'status': 'completed',
        'occurrence_status': 'done',
        'origin': 'computed',
      },
      'entry': {
        'id': 'entry-1',
        'pet_id': 'pet-1',
        'name': 'Flea',
        'frequency': 'monthly',
        'status': 'active',
        'as_of': {'date': '2026-06-10', 'time': '09:00', 'timezone': 'UTC'},
        if (item != null) 'permissions': item,
      },
      'last_action': {'type': 'completed', 'occurrence_id': 'occ-1'},
      if (date != null) 'permissions': date,
    };

    final refused = occurrenceDetailFromJson(
      json(
        item: {'can_manage': false, 'can_close': false, 'can_delete': false},
        date: {'can_undo_last_action': false, 'can_change_completed_on': false},
      ),
    );
    expect(refused.item.permissions.canManage, isFalse);
    expect(refused.canUndoHere, isFalse);
    expect(refused.lastActionIsHere, isTrue);
    expect(refused.canChangeCompletedOn, isFalse);

    final unsaid = occurrenceDetailFromJson(json());
    expect(unsaid.item.permissions.canManage, isTrue);
    expect(unsaid.canUndoHere, isTrue);
    expect(unsaid.canChangeCompletedOn, isTrue);
  });
}
