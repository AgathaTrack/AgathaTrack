import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_care/calendar/domain/entities/care_calendar.dart';
import 'package:pet_profile_app/features/pet_care/calendar/presentation/widgets/care_calendar_day_sheet.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_surface/care_action_row.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

class _Entries extends HealthEntriesNotifier {
  _Entries(this._entries);

  final List<HealthEntry> _entries;

  @override
  Future<List<HealthEntry>> build() async => _entries;
}

/// Records each completion request and answers with [outcome]. The real
/// [CareCompletionFlow] runs in front of it, so `decideDone` is exercised.
class _RecordingService implements CareCompletionService {
  _RecordingService({this.outcome});

  final CareOutcome<CareCommandResult>? outcome;
  final List<CareCompletionRequest> requests = [];

  @override
  Future<CareOutcome<CareCommandResult>> complete(
    CareCompletionRequest request,
  ) async {
    requests.add(request);
    return outcome ??
        CareSucceeded(
          CareCommandResult(
            entryId: request.entryId,
            occurrenceId: request.occurrenceId,
          ),
        );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      throw UnimplementedError('${invocation.memberName}');
}

typedef _DayRow = ({String petId, String petName, CareCalendarItem item});

const _openKey = Key('open_sheet');

/// The calendar is a GoRouter page, so a Done that redirects to the Care date
/// has a real route to reach. Any path under the root that is not the calendar
/// shows the occurrence stub.
Widget _app({
  required List<_DayRow> rows,
  required _RecordingService service,
  List<HealthEntry> entries = const [],
  Map<String, DateTime> asOfByPetId = const {},
}) {
  final router = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (context, state) => Scaffold(
          body: Center(
            child: ElevatedButton(
              key: _openKey,
              onPressed: () => showModalBottomSheet<bool>(
                context: context,
                builder: (_) => CareCalendarDaySheet(
                  date: '2026-11-30',
                  rows: rows,
                  asOfByPetId: asOfByPetId,
                  returnContext: context,
                ),
              ),
              child: const Text('open'),
            ),
          ),
        ),
      ),
      GoRoute(
        path: '/:rest(.*)',
        builder: (context, state) =>
            Scaffold(body: Center(child: Text('occurrence ${state.uri}'))),
      ),
    ],
  );
  return ProviderScope(
    overrides: [
      healthEntriesNotifierProvider.overrideWith(() => _Entries(entries)),
      careCompletionFlowProvider.overrideWithValue(CareCompletionFlow(service)),
    ],
    child: MaterialApp.router(
      routerConfig: router,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
    ),
  );
}

Future<void> _openSheet(WidgetTester tester) async {
  await tester.tap(find.byKey(_openKey));
  await tester.pumpAndSettle();
}

/// A health entry with a loaded schedule, so the Done tick is shown. The
/// occurrence is due on the as-of day, so the flow completes it in one tap
/// unless [careFamily] needs more input.
HealthEntry _entryWithSchedule({
  required String id,
  required String name,
  String? careFamily,
}) {
  final asOf = CareAsOf(
    date: DateTime(2026, 11, 30),
    time: '08:00',
    timezone: 'UTC',
  );
  return HealthEntry(
    id: id,
    petId: 'pet-1',
    name: name,
    type: HealthEntryType.medication,
    frequency: HealthFrequency.daily,
    startDate: DateTime(2026, 11, 1),
    schedule: CareItemSchedule(
      entryId: id,
      petId: 'pet-1',
      name: name,
      careFamily: careFamily,
      isFixedSchedule: true,
      status: 'active',
      openOccurrences: [
        OpenOccurrence(
          id: 'occ-1',
          date: DateTime(2026, 11, 30),
          time: '09:00',
          status: CareOccurrenceStatus.due,
          origin: CareOccurrenceOrigin.schedule,
        ),
      ],
      asOf: asOf,
    ),
  );
}

_DayRow _materialised({
  String id = 'entry-1',
  String status = 'due',
  String? careFamily = 'medication',
  String frequency = 'daily',
}) => (
  petId: 'pet-1',
  petName: 'Buddy',
  item: CareCalendarItem(
    healthEntryId: id,
    occurrenceId: 'occ-1',
    scheduledDate: '2026-11-30',
    scheduledTime: '09:00',
    displayStatus: status,
    source: 'materialised',
    name: 'Apoquel',
    careFamily: careFamily,
    recurrence: CareCalendarRecurrence(frequency: frequency, interval: 1),
  ),
);

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en_GB');
  });
  testWidgets(
    'a materialised day row uses the agenda row skin: family, cadence, status',
    (tester) async {
      await tester.pumpWidget(
        _app(rows: [_materialised()], service: _RecordingService()),
      );
      await _openSheet(tester);

      final row = find.byKey(const Key('care_calendar_day_row_entry-1'));
      expect(row, findsOneWidget);
      expect(find.byType(CareActionRow), findsOneWidget);
      expect(
        find.descendant(of: row, matching: find.text('Apoquel')),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: row,
          matching: find.text('Buddy · Medication · Every Day'),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(of: row, matching: find.textContaining('Due · ')),
        findsOneWidget,
      );
    },
  );

  testWidgets('omits the date when the row is on the pet\'s as-of day', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app(
        rows: [_materialised()],
        service: _RecordingService(),
        asOfByPetId: {'pet-1': DateTime(2026, 11, 30)},
      ),
    );
    await _openSheet(tester);

    final row = find.byKey(const Key('care_calendar_day_row_entry-1'));
    expect(
      find.descendant(of: row, matching: find.text('Due · 09:00')),
      findsOneWidget,
    );
  });

  testWidgets('shows the date when the pet has no as-of day', (tester) async {
    await tester.pumpWidget(
      _app(rows: [_materialised()], service: _RecordingService()),
    );
    await _openSheet(tester);

    final row = find.byKey(const Key('care_calendar_day_row_entry-1'));
    expect(
      find.descendant(of: row, matching: find.text('Due · 30 Nov · 09:00')),
      findsOneWidget,
    );
  });

  testWidgets('an unknown cadence is left out, not shown as one-time', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app(
        rows: [_materialised(frequency: 'fortnightly-ish')],
        service: _RecordingService(),
      ),
    );
    await _openSheet(tester);

    final row = find.byKey(const Key('care_calendar_day_row_entry-1'));
    expect(
      find.descendant(of: row, matching: find.text('Buddy · Medication')),
      findsOneWidget,
    );
  });

  testWidgets('a projected row is informational: no tick, no opens hint', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app(
        service: _RecordingService(),
        rows: [
          (
            petId: 'pet-1',
            petName: '',
            item: const CareCalendarItem(
              healthEntryId: 'entry-2',
              scheduledDate: '2026-12-02',
              displayStatus: 'coming_up',
              source: 'projected',
              name: 'NexGard',
              careFamily: 'parasite_prevention',
              recurrence: CareCalendarRecurrence(
                frequency: 'monthly',
                interval: 1,
              ),
            ),
          ),
        ],
      ),
    );
    await _openSheet(tester);

    final row = find.byKey(const Key('care_calendar_day_row_entry-2'));
    expect(row, findsOneWidget);
    expect(
      find.descendant(of: row, matching: find.text('Coming up · 2 Dec')),
      findsOneWidget,
    );
    expect(
      find.byKey(const Key('care_calendar_day_done_entry-2')),
      findsNothing,
    );
    final l = lookupAppLocalizations(const Locale('en'));
    final semantics = tester.widget<CareActionRow>(
      find.byKey(const Key('care_calendar_day_row_entry-2')),
    );
    expect(semantics.semanticLabel, isNot(contains(l.careRowOpensItem)));
  });

  testWidgets('a materialised row without a loaded schedule shows no tick', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app(rows: [_materialised()], service: _RecordingService()),
    );
    await _openSheet(tester);

    expect(
      find.byKey(const Key('care_calendar_day_done_entry-1')),
      findsNothing,
    );
  });

  testWidgets(
    'Done runs the real flow as a one-tap completion and closes the sheet',
    (tester) async {
      final service = _RecordingService();
      await tester.pumpWidget(
        _app(
          rows: [_materialised()],
          service: service,
          entries: [_entryWithSchedule(id: 'entry-1', name: 'Apoquel')],
        ),
      );
      await _openSheet(tester);

      await tester.tap(find.byKey(const Key('care_calendar_day_done_entry-1')));
      await tester.pumpAndSettle();

      expect(service.requests, hasLength(1));
      final request = service.requests.single;
      expect(request.occurrenceId, 'occ-1');
      expect(request.source, CareCommandSource.careCalendar);
      expect(request.path, CareCommandPath.oneTap);
      expect(
        find.byKey(const Key('care_calendar_day_row_entry-1')),
        findsNothing,
      );
    },
  );

  testWidgets(
    'Done on a family that needs input redirects to the Care date without completing',
    (tester) async {
      final service = _RecordingService();
      await tester.pumpWidget(
        _app(
          rows: [_materialised(careFamily: 'weight_monitoring')],
          service: service,
          entries: [
            _entryWithSchedule(
              id: 'entry-1',
              name: 'Apoquel',
              careFamily: 'weight_monitoring',
            ),
          ],
        ),
      );
      await _openSheet(tester);

      await tester.tap(find.byKey(const Key('care_calendar_day_done_entry-1')));
      await tester.pumpAndSettle();

      expect(service.requests, isEmpty);
      expect(
        find.byKey(const Key('care_calendar_day_row_entry-1')),
        findsNothing,
      );
      expect(find.textContaining('occurrence /'), findsOneWidget);
      expect(find.textContaining('occ-1'), findsOneWidget);
    },
  );

  testWidgets('a failed Done keeps the sheet open', (tester) async {
    final service = _RecordingService(
      outcome: const CareFailed(CareNetworkFailure()),
    );
    await tester.pumpWidget(
      _app(
        rows: [_materialised()],
        service: service,
        entries: [_entryWithSchedule(id: 'entry-1', name: 'Apoquel')],
      ),
    );
    await _openSheet(tester);

    await tester.tap(find.byKey(const Key('care_calendar_day_done_entry-1')));
    await tester.pumpAndSettle();

    expect(service.requests, hasLength(1));
    expect(
      find.byKey(const Key('care_calendar_day_row_entry-1')),
      findsOneWidget,
    );
  });
  testWidgets('an unparseable scheduled date shows no date and no Done tick', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app(
        service: _RecordingService(),
        entries: [_entryWithSchedule(id: 'entry-1', name: 'Apoquel')],
        rows: [
          (
            petId: 'pet-1',
            petName: 'Buddy',
            item: const CareCalendarItem(
              healthEntryId: 'entry-1',
              occurrenceId: 'occ-1',
              scheduledDate: 'not-a-date',
              scheduledTime: '09:00',
              displayStatus: 'due',
              source: 'materialised',
              name: 'Apoquel',
            ),
          ),
        ],
      ),
    );
    await _openSheet(tester);

    final row = find.byKey(const Key('care_calendar_day_row_entry-1'));
    expect(
      find.descendant(of: row, matching: find.text('Due · 09:00')),
      findsOneWidget,
    );
    expect(
      find.byKey(const Key('care_calendar_day_done_entry-1')),
      findsNothing,
    );
  });
}
