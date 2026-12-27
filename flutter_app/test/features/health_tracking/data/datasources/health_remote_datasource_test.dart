import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:pet_profile_app/features/health_tracking/data/datasources/health_remote_datasource.dart';
import 'package:pet_profile_app/features/health_tracking/data/models/health_entry_model.dart';
import 'package:pet_profile_app/features/health_tracking/domain/health_remote_exception.dart';

void main() {
  const baseUrl = 'http://localhost:5000';
  const token = 'test-jwt-token';

  final testEntryJson = {
    'id': 'he-1',
    'pet_id': 'pet-1',
    'name': 'Heartgard',
    'type': 'medication',
    'frequency': 'monthly',
    'start_date': '2025-01-01T00:00:00.000',
    'next_due_date': '2025-02-01T00:00:00.000',
  };

  HealthRemoteDataSourceImpl makeDatasource(
    http.Client client, {
    String? authToken = token,
  }) {
    final ds = HealthRemoteDataSourceImpl(baseUrl: baseUrl, client: client);
    ds.authToken = authToken;
    return ds;
  }

  group('transport headers (AuthHttpClient owns Authorization)', () {
    test(
      'getEntries does not attach Authorization in the data layer',
      () async {
        final client = MockClient((request) async {
          expect(request.headers.containsKey('Authorization'), isFalse);
          return http.Response(json.encode([testEntryJson]), 200);
        });
        await makeDatasource(client).getEntries();
      },
    );

    test('createEntry sends JSON content type without Authorization', () async {
      final client = MockClient((request) async {
        expect(request.method, 'POST');
        expect(request.headers.containsKey('Authorization'), isFalse);
        expect(request.headers['Content-Type'], contains('application/json'));
        return http.Response(json.encode(testEntryJson), 200);
      });
      final entry = HealthEntryModel.fromJson(testEntryJson);
      await makeDatasource(client).createEntry(entry);
    });

    test('updateEntry sends JSON content type without Authorization', () async {
      final client = MockClient((request) async {
        expect(request.method, 'PUT');
        expect(request.headers.containsKey('Authorization'), isFalse);
        expect(request.headers['Content-Type'], contains('application/json'));
        return http.Response(json.encode(testEntryJson), 200);
      });
      final entry = HealthEntryModel.fromJson(testEntryJson);
      await makeDatasource(client).updateEntry(entry);
    });

    test('updateEntry sends the loaded version and keeps the code', () async {
      late Map<String, dynamic> sent;
      final client = MockClient((request) async {
        sent = json.decode(request.body) as Map<String, dynamic>;
        return http.Response(
          json.encode({'error': 'changed', 'code': 'care_item_changed'}),
          409,
        );
      });
      final entry = HealthEntryModel.fromJson({
        ...testEntryJson,
        'version': 'v1',
      });
      await expectLater(
        makeDatasource(client).updateEntry(entry),
        throwsA(
          isA<HealthRemoteException>().having(
            (e) => e.code,
            'code',
            'care_item_changed',
          ),
        ),
      );
      expect(sent['version'], 'v1');
    });

    test('unmarkDone posts schedule undo without Authorization', () async {
      final client = MockClient((request) async {
        expect(
          request.url.toString(),
          '$baseUrl/api/health-entries/he-1/schedule/undo',
        );
        expect(request.method, 'POST');
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response(json.encode({'entry': testEntryJson}), 200);
      });
      await makeDatasource(client).unmarkDone('he-1');
    });

    test('deleteEntry omits Authorization header', () async {
      final client = MockClient((request) async {
        expect(request.method, 'DELETE');
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response('', 200);
      });
      await makeDatasource(client).deleteEntry('he-1');
    });

    test('getEntry omits Authorization header', () async {
      final client = MockClient((request) async {
        expect(request.method, 'GET');
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response(json.encode(testEntryJson), 200);
      });
      await makeDatasource(client).getEntry('he-1');
    });

    test('getHistory omits Authorization header', () async {
      final client = MockClient((request) async {
        expect(
          request.url.toString(),
          '$baseUrl/api/health-entries/he-1/history',
        );
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response(json.encode([]), 200);
      });
      await makeDatasource(client).getHistory('he-1');
    });

    test('exportCsv omits Authorization header', () async {
      final client = MockClient((request) async {
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response('id,name\n', 200);
      });
      await makeDatasource(client).exportCsv();
    });

    test('getPhotos omits Authorization header', () async {
      final client = MockClient((request) async {
        expect(
          request.url.toString(),
          '$baseUrl/api/health-entries/he-1/photos',
        );
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response(json.encode([]), 200);
      });
      await makeDatasource(client).getPhotos('he-1');
    });

    test('uploadPhoto multipart omits Authorization header', () async {
      final client = MockClient((request) async {
        expect(request.method, 'POST');
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response(
          json.encode({'id': 1, 'event_id': 'he-1', 'photo_path': '/p.jpg'}),
          200,
        );
      });
      await makeDatasource(
        client,
      ).uploadPhoto('he-1', Uint8List.fromList([1, 2, 3]), 'p.jpg');
    });

    test('deletePhoto omits Authorization header', () async {
      final client = MockClient((request) async {
        expect(request.method, 'DELETE');
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response('', 200);
      });
      await makeDatasource(client).deletePhoto('he-1', '1');
    });
  });

  group('occurrence transport', () {
    test(
      'rescheduleOccurrence posts scheduled_date and parses response',
      () async {
        final occJson = {
          'id': 'occ-1',
          'health_entry_id': 'he-1',
          'scheduled_date': '2026-09-10',
          'status': 'pending',
          'missed': false,
        };
        final client = MockClient((request) async {
          expect(
            request.url.toString(),
            '$baseUrl/api/health-entries/he-1/occurrences/occ-1/reschedule',
          );
          expect(request.method, 'POST');
          final body = json.decode(request.body) as Map<String, dynamic>;
          expect(body['scheduled_date'], '2026-09-10');
          expect(body['reason_code'], 'away_planner');
          return http.Response(
            json.encode({
              'occurrence': occJson,
              'warnings': [
                {
                  'code': 'interval_changed',
                  'previous_gap_days': 40,
                  'usual_gap_days': 30,
                },
              ],
              'next_due_date': '2026-09-10',
            }),
            200,
          );
        });
        final result = await makeDatasource(client).rescheduleOccurrence(
          'he-1',
          'occ-1',
          DateTime(2026, 9, 10),
          reasonCode: 'away_planner',
        );
        expect(result.occurrence.id, 'occ-1');
        expect(result.warnings, hasLength(1));
        expect(result.nextDueDate, DateTime(2026, 9, 10));
      },
    );

    test('getOpenOccurrences fetches pending occurrences', () async {
      final occJson = {
        'id': 'occ-1',
        'health_entry_id': 'he-1',
        'scheduled_date': '2026-09-02',
        'scheduled_time': '08:00',
        'status': 'pending',
        'missed': false,
      };
      final client = MockClient((request) async {
        expect(
          request.url.toString(),
          '$baseUrl/api/health-entries/he-1/occurrences?status=open',
        );
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response(json.encode([occJson]), 200);
      });
      final list = await makeDatasource(client).getOpenOccurrences('he-1');
      expect(list, hasLength(1));
      expect(list.first.id, 'occ-1');
      expect(list.first.scheduledTime, '08:00');
    });
  });
}
