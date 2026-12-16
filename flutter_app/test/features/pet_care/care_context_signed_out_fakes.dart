import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/features/auth/application/auth_providers.dart';
import 'package:pet_profile_app/features/auth/data/token_store.dart';
import 'package:pet_profile_app/features/pet_care/calendar/domain/entities/care_calendar.dart';
import 'package:http/http.dart' as http;
import 'package:pet_profile_app/features/pet_care/context/domain/entities/planned_absence.dart';
import 'package:pet_profile_app/features/pet_care/context/domain/repositories/care_context_repository.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/providers/care_context_providers.dart';

import '../../helpers/fakes.dart';

/// Auth notifier whose state the test controls directly (no session restore).
class ControllableAuthNotifier extends AuthNotifier {
  ControllableAuthNotifier(AuthState initial)
    : super(FakeAuthRepository(), PrefsTokenStore(FakePrefs())) {
    state = initial;
  }
}

/// Counts care-context HTTP-facing calls. Methods not overridden here fail
/// loudly through [noSuchMethod] if a screen unexpectedly reaches them.
class RecordingCareContextRepository implements CareContextRepository {
  int plannedAbsenceListCalls = 0;
  int calendarCalls = 0;

  @override
  Future<List<PlannedAbsence>> listPlannedAbsences({String? scope}) async {
    plannedAbsenceListCalls++;
    return const [];
  }

  @override
  Future<CareCalendarResult> getCareCalendar({
    required String petId,
    required String startsOn,
    required String endsOn,
    String view = 'month',
    http.Client? httpClient,
  }) async {
    calendarCalls++;
    // The grid starts up to six days before the 1st; a day one week in keeps
    // the as-of date inside the requested month so no month realignment runs.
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
      projectionStatus: 'complete',
      beforeMonthItems: const [],
      days: const [],
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Overrides shared by the signed-out screen tests.
List<Override> signedOutCareContextOverrides(
  RecordingCareContextRepository repo,
) => [
  authProvider.overrideWith(
    (ref) => ControllableAuthNotifier(const AuthState()),
  ),
  careContextRepositoryProvider.overrideWithValue(repo),
];
