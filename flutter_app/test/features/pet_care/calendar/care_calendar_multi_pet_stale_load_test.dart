import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:pet_profile_app/features/auth/application/auth_providers.dart';
import 'package:pet_profile_app/features/pet_care/calendar/domain/entities/care_calendar.dart';
import 'package:pet_profile_app/features/pet_care/calendar/presentation/care_calendar_multi_pet_loader.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/providers/care_context_providers.dart';
import '../care_context_signed_out_fakes.dart';

const _scopeKey = 'p:Buddy';

/// Holds each care-calendar request open until the test completes it, so the
/// test controls the order in which superseded and newer loads finish.
class _GatedCareContextRepository extends RecordingCareContextRepository {
  final List<
    ({
      String petId,
      String startsOn,
      String endsOn,
      Completer<CareCalendarResult> gate,
    })
  >
  requests = [];

  @override
  Future<CareCalendarResult> getCareCalendar({
    required String petId,
    required String startsOn,
    required String endsOn,
    String view = 'month',
    http.Client? httpClient,
  }) {
    calendarCalls++;
    final gate = Completer<CareCalendarResult>();
    requests.add((
      petId: petId,
      startsOn: startsOn,
      endsOn: endsOn,
      gate: gate,
    ));
    return gate.future;
  }
}

/// A calendar result whose [projectionStatus] marks which load produced it.
CareCalendarResult _calendarResult({
  required String petId,
  required String startsOn,
  required String endsOn,
  required String marker,
}) {
  // Keep the as-of date inside the requested month so no realignment runs.
  final anchor = DateTime.parse(startsOn).add(const Duration(days: 7));
  final asOf =
      '${anchor.year.toString().padLeft(4, '0')}-'
      '${anchor.month.toString().padLeft(2, '0')}-'
      '${anchor.day.toString().padLeft(2, '0')}';
  return CareCalendarResult(
    petId: petId,
    asOf: CareCalendarAsOf(date: asOf, time: '12:00', timezone: 'UTC'),
    startsOn: startsOn,
    endsOn: endsOn,
    projectionStatus: marker,
    beforeMonthItems: const [],
    days: const [],
  );
}

Future<void> _settle() =>
    Future<void>.delayed(const Duration(milliseconds: 20));

void main() {
  test(
    'a load waiting on session bootstrap issues one request set once the session is ready',
    () async {
      // Releasing the session gate rebuilds the provider (ensureCareContextAuthReady
      // watches authProvider), so the superseded waiter is dropped and the live
      // notifier performs the only request set.
      final repo = RecordingCareContextRepository();
      late ControllableAuthNotifier auth;
      final container = ProviderContainer(
        overrides: [
          authProvider.overrideWith((ref) {
            auth = ControllableAuthNotifier(const AuthState(isLoading: true));
            return auth;
          }),
          careContextRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);
      container.listen(
        careCalendarMultiPetProvider(_scopeKey),
        (_, __) {},
        fireImmediately: true,
      );

      auth.state = const AuthState(accessToken: 'token');
      await Future<void>.delayed(const Duration(milliseconds: 100));

      final state = container.read(careCalendarMultiPetProvider(_scopeKey));
      expect(repo.calendarCalls, 1);
      expect(state.loadError, isNull);
      expect(state.perPet.single.data, isNotNull);
      expect(state.isLoading, isFalse);
    },
  );

  test(
    'a load waiting on session readiness publishes nothing after the notifier is disposed',
    () async {
      final repo = RecordingCareContextRepository();
      late ControllableAuthNotifier auth;
      final container = ProviderContainer(
        overrides: [
          authProvider.overrideWith((ref) {
            auth = ControllableAuthNotifier(const AuthState(isLoading: true));
            return auth;
          }),
          careContextRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);
      final sub = container.listen(
        careCalendarMultiPetProvider(_scopeKey),
        (_, __) {},
        fireImmediately: true,
      );
      sub.close();
      container.invalidate(careCalendarMultiPetProvider(_scopeKey));

      auth.state = const AuthState(accessToken: 'token');
      await Future<void>.delayed(const Duration(milliseconds: 100));

      expect(repo.calendarCalls, 0);
    },
  );

  test(
    'a fetch that finishes after a newer month was requested publishes nothing',
    () async {
      final repo = _GatedCareContextRepository();
      final container = ProviderContainer(
        overrides: [
          authProvider.overrideWith(
            (ref) =>
                ControllableAuthNotifier(const AuthState(accessToken: 'token')),
          ),
          careContextRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);
      container.listen(
        careCalendarMultiPetProvider(_scopeKey),
        (_, __) {},
        fireImmediately: true,
      );
      await _settle();
      expect(repo.requests, hasLength(1));

      final now = DateTime.now();
      final nextMonth = DateTime(now.year, now.month + 1);
      final notifier = container.read(
        careCalendarMultiPetProvider(_scopeKey).notifier,
      );
      final switching = notifier.setMonth(nextMonth);
      await _settle();
      expect(repo.requests, hasLength(2));

      // The newer month's fetch finishes first, then the superseded fetch
      // finishes with data that must not replace it.
      final newer = repo.requests[1];
      newer.gate.complete(
        _calendarResult(
          petId: newer.petId,
          startsOn: newer.startsOn,
          endsOn: newer.endsOn,
          marker: 'newer-month',
        ),
      );
      await _settle();

      final superseded = repo.requests[0];
      superseded.gate.complete(
        _calendarResult(
          petId: superseded.petId,
          startsOn: superseded.startsOn,
          endsOn: superseded.endsOn,
          marker: 'superseded-month',
        ),
      );
      await switching;
      await _settle();

      final state = container.read(careCalendarMultiPetProvider(_scopeKey));
      expect(state.month, nextMonth);
      expect(state.perPet.single.data?.projectionStatus, 'newer-month');
    },
  );

  test(
    'a signed-out load records a calendar-level session error and makes no requests',
    () async {
      final repo = RecordingCareContextRepository();
      final container = ProviderContainer(
        overrides: signedOutCareContextOverrides(repo),
      );
      addTearDown(container.dispose);
      container.listen(
        careCalendarMultiPetProvider(_scopeKey),
        (_, __) {},
        fireImmediately: true,
      );
      await Future<void>.delayed(const Duration(milliseconds: 20));

      final state = container.read(careCalendarMultiPetProvider(_scopeKey));
      expect(state.loadError, isA<StateError>());
      expect(state.isLoading, isFalse);
      expect(repo.calendarCalls, 0);
    },
  );
}
