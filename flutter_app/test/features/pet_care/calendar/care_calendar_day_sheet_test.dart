import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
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

/// The service is never reached: [_FakeFlow] replaces the whole `done` path.
class _NoService implements CareCompletionService {
  @override
  dynamic noSuchMethod(Invocation invocation) =>
      throw UnimplementedError('${invocation.memberName}');
}

/// Mirrors the real flow's contract: reload after any outcome, success-only
/// callback on success. [succeed] picks the outcome.
class _FakeFlow extends CareCompletionFlow {
  _FakeFlow({required this.succeed}) : super(_NoService());

  final bool succeed;
  final List<String> calls = [];

  @override
  Future<void> done(
    BuildContext context, {
    required CareItemSchedule schedule,
    required CareChanged onChanged,
    required CareCommandSource source,
    OpenOccurrence? occurrence,
    bool onOccurrenceScreen = false,
    CompletionInputs inputs = const CompletionInputs(),
    DateTime? completedOn,
    WidgetRef? ref,
    CareChanged? onSucceeded,
  }) async {
    calls.add('${source.name}:${occurrence?.id}');
    await onChanged();
    calls.add('reloaded');
    if (succeed) {
      await onSucceeded?.call();
      calls.add('succeeded');
    }
  }
}

typedef _DayRow = ({String petId, String petName, CareCalendarItem item});

const _sheetKey = Key('open_sheet');

Widget _host({
  required List<_DayRow> rows,
  CareCompletionFlow? flow,
  List<HealthEntry> entries = const [],
  Map<String, DateTime> asOfByPetId = const {},
}) {
  return ProviderScope(
    overrides: [
      healthEntriesNotifierProvider.overrideWith(() => _Entries(entries)),
      careCompletionFlowProvider.overrideWithValue(
        flow ?? _FakeFlow(succeed: true),
      ),
    ],
    child: MaterialApp(
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        body: Builder(
          builder: (context) => Center(
            child: ElevatedButton(
              key: _sheetKey,
              onPressed: () => showModalBottomSheet<void>(
                context: context,
                builder: (_) => CareCalendarDaySheet(
                  date: '2026-11-26',
                  rows: rows,
                  asOfByPetId: asOfByPetId,
                ),
              ),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ),
  );
}

Future<void> _openSheet(WidgetTester tester) async {
  await tester.tap(find.byKey(_sheetKey));
  await tester.pumpAndSettle();
}

/// A health entry with a loaded schedule, so the Done tick is shown.
HealthEntry _entryWithSchedule({required String id, required String name}) {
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
      isFixedSchedule: true,
      status: 'active',
      openOccurrences: [
        OpenOccurrence(
          id: 'occ-1',
          date: DateTime(2026, 11, 26),
          time: '09:00',
          status: CareOccurrenceStatus.due,
          origin: CareOccurrenceOrigin.schedule,
        ),
      ],
      asOf: asOf,
    ),
  );
}

_DayRow _materialised({String id = 'entry-1', String status = 'due'}) => (
  petId: 'pet-1',
  petName: 'Buddy',
  item: CareCalendarItem(
    healthEntryId: id,
    occurrenceId: 'occ-1',
    scheduledDate: '2026-11-26',
    scheduledTime: '09:00',
    displayStatus: status,
    source: 'materialised',
    name: 'Apoquel',
    careFamily: 'medication',
    recurrence: const CareCalendarRecurrence(frequency: 'daily', interval: 1),
  ),
);

void main() {
  testWidgets(
    'a materialised day row uses the agenda row skin: family, cadence, status',
    (tester) async {
      await tester.pumpWidget(_host(rows: [_materialised()]));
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
      _host(
        rows: [_materialised()],
        asOfByPetId: {'pet-1': DateTime(2026, 11, 26)},
      ),
    );
    await _openSheet(tester);

    final row = find.byKey(const Key('care_calendar_day_row_entry-1'));
    expect(
      find.descendant(of: row, matching: find.text('Due · 09:00')),
      findsOneWidget,
    );
  });

  testWidgets('a projected row is informational: no tick, no opens hint', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(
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
      find.descendant(of: row, matching: find.text('Coming up · 02 Dec 26')),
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
    await tester.pumpWidget(_host(rows: [_materialised()]));
    await _openSheet(tester);

    expect(
      find.byKey(const Key('care_calendar_day_done_entry-1')),
      findsNothing,
    );
  });

  testWidgets(
    'Done with a loaded schedule runs the flow and closes on success',
    (tester) async {
      final flow = _FakeFlow(succeed: true);
      await tester.pumpWidget(
        _host(
          rows: [_materialised()],
          flow: flow,
          entries: [_entryWithSchedule(id: 'entry-1', name: 'Apoquel')],
        ),
      );
      await _openSheet(tester);

      final tick = find.byKey(const Key('care_calendar_day_done_entry-1'));
      expect(tick, findsOneWidget);
      await tester.tap(tick);
      await tester.pumpAndSettle();

      expect(flow.calls, ['careCalendar:occ-1', 'reloaded', 'succeeded']);
      expect(
        find.byKey(const Key('care_calendar_day_row_entry-1')),
        findsNothing,
      );
    },
  );

  testWidgets('a failed Done reloads but keeps the sheet open', (tester) async {
    final flow = _FakeFlow(succeed: false);
    await tester.pumpWidget(
      _host(
        rows: [_materialised()],
        flow: flow,
        entries: [_entryWithSchedule(id: 'entry-1', name: 'Apoquel')],
      ),
    );
    await _openSheet(tester);

    await tester.tap(find.byKey(const Key('care_calendar_day_done_entry-1')));
    await tester.pumpAndSettle();

    expect(flow.calls, ['careCalendar:occ-1', 'reloaded']);
    expect(
      find.byKey(const Key('care_calendar_day_row_entry-1')),
      findsOneWidget,
    );
  });
}
