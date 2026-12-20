import 'package:http/http.dart' as http;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/features/auth/application/auth_providers.dart';
import 'package:pet_profile_app/features/pet_care/calendar/presentation/care_calendar_multi_pet_loader.dart';
import 'package:pet_profile_app/features/pet_care/calendar/presentation/widgets/care_calendar_hub_section.dart';
import 'package:pet_profile_app/features/pet_care/calendar/domain/entities/care_calendar.dart';
import 'package:pet_profile_app/features/pet_care/context/domain/entities/planned_absence.dart';
import 'package:pet_profile_app/features/pet_care/context/domain/repositories/care_context_repository.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/providers/care_context_providers.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/screens/planned_absence_hub_screen.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../helpers/fakes.dart';

class _RecordingRepo implements CareContextRepository {
  int absenceCalls = 0;
  int calendarCalls = 0;
  final windows = <String>[];

  @override
  Future<List<PlannedAbsence>> listPlannedAbsences({
    String scope = 'all',
  }) async {
    absenceCalls++;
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
    windows.add(startsOn);
    throw StateError('unexpected calendar request');
  }

  @override
  noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _SignedOutAuth extends FakeAuthNotifier {
  _SignedOutAuth() {
    state = const AuthState(isLoading: false);
  }
}

Widget _app(_RecordingRepo repo, Widget home) => ProviderScope(
  overrides: [
    authProvider.overrideWith((ref) => _SignedOutAuth()),
    careContextRepositoryProvider.overrideWithValue(repo),
    petListProvider.overrideWith(
      () => TestPetListNotifier(const [
        Pet(id: 'p', name: 'Buddy', species: 'dog'),
      ]),
    ),
  ],
  child: MaterialApp.router(
    routerConfig: GoRouter(
      initialLocation: '/pc/away',
      routes: [GoRoute(path: '/pc/away', builder: (_, __) => home)],
    ),
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
  ),
);

void main() {
  testWidgets('Away hub shows error, not empty state, when signed out', (
    t,
  ) async {
    final repo = _RecordingRepo();
    await t.pumpWidget(_app(repo, const PlannedAbsenceHubScreen()));
    await t.pumpAndSettle();
    final l = AppLocalizations.of(
      t.element(find.byType(PlannedAbsenceHubScreen)),
    )!;
    expect(find.text(l.careContextAwayPreviewError), findsOneWidget);
    expect(find.text(l.careContextAwayEntryTitle), findsNothing);
    expect(repo.absenceCalls, 0);
  });

  testWidgets('calendar shows one error, settles, makes no requests', (
    t,
  ) async {
    final repo = _RecordingRepo();
    await t.pumpWidget(
      _app(
        repo,
        Scaffold(
          body: CareCalendarHubSection(
            pets: const [Pet(id: 'p', name: 'Buddy', species: 'dog')],
            agenda: const SizedBox(),
            mode: CareHubViewMode.calendar,
            onModeChanged: (_) {},
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
    final l = AppLocalizations.of(
      t.element(find.byType(CareCalendarHubSection)),
    )!;
    expect(find.text(l.careCalendarLoadError), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(repo.calendarCalls, 0);
    expect(t.takeException(), isNull);
  });

  group('reload waiting on session readiness', () {
    final refProvider = Provider<Ref>((ref) => ref);

    (ProviderContainer, CareCalendarMultiPetNotifier) make(
      _RecordingRepo repo,
    ) {
      final container = ProviderContainer(
        overrides: [
          authProvider.overrideWith((ref) => FakeAuthNotifier()),
          careContextRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);
      return (
        container,
        CareCalendarMultiPetNotifier(container.read(refProvider), {
          'p': 'Buddy',
        }),
      );
    }

    test('older load cannot start requests after a newer load', () async {
      final repo = _RecordingRepo();
      final (_, notifier) = make(repo);
      // The constructor's load is still awaiting readiness when this starts.
      await notifier.setMonth(DateTime(2030, 2));
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(repo.windows, hasLength(1));
      expect(repo.windows.single, startsWith('2030-02'));
      notifier.dispose();
    });

    test('disposed notifier publishes nothing and makes no request', () async {
      final repo = _RecordingRepo();
      final (_, notifier) = make(repo);
      notifier.dispose();
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(repo.calendarCalls, 0);
    });
  });
}
