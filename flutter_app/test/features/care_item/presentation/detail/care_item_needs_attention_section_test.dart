import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/core/widgets/app_undo_snackbar.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/detail/care_item_bulk_selection_scope.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/detail/care_item_bulk_selection_sticky_bar.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/detail/care_item_needs_attention_section.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../../helpers/care_schedule_entries.dart';

class _Notifier extends HealthEntriesNotifier {
  @override
  Future<List<HealthEntry>> build() async => [];

  @override
  Future<void> refresh() async {}
}

Future<void> _pumpSection(WidgetTester tester, HealthEntry entry) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        careItemHttpClientProvider.overrideWithValue(
          MockClient((_) async => http.Response('{}', 200)),
        ),
        healthEntriesNotifierProvider.overrideWith(_Notifier.new),
      ],
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: SingleChildScrollView(
            child: CareItemNeedsAttentionSection(
              entry: entry,
              petName: 'Buddy',
              schedule: entry.schedule!,
              muted: false,
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  HealthEntry threeDates({bool canManage = true}) {
    final today = careToday();
    OpenOccurrence at(String id, int days) => OpenOccurrence(
      id: id,
      date: today.add(Duration(days: days)),
      status: days < 0
          ? CareOccurrenceStatus.overdue
          : CareOccurrenceStatus.comingUp,
      origin: CareOccurrenceOrigin.schedule,
    );
    return scheduledEntry(
      id: 'pill',
      name: 'Pill',
      fixed: true,
      open: [at('late', -2), at('next', 3), at('after', 9)],
    ).copyWith(permissions: CareItemPermissions(canManage: canManage));
  }

  testWidgets('Change date is offered on the leading date only', (
    tester,
  ) async {
    await _pumpSection(tester, threeDates());
    await tester.tap(find.byKey(const Key('care_item_change_date')));
    await tester.pumpAndSettle();
    expect(find.text('Pill · Buddy'), findsOneWidget);
    expect(find.byKey(const Key('change_date_scope_this')), findsOneWidget);
  });

  testWidgets('people who only log care cannot change the date', (
    tester,
  ) async {
    await _pumpSection(tester, threeDates(canManage: false));
    expect(find.byKey(const Key('care_item_change_date')), findsNothing);
    expect(
      find.byKey(const Key('care_item_occurrence_done_late')),
      findsOneWidget,
    );
  });

  testWidgets('bulk Mark 3 as done completes each started slot', (
    tester,
  ) async {
    final today = careToday();
    final entry = scheduledEntry(
      id: 'pill',
      name: 'Pill',
      fixed: true,
      frequency: HealthFrequency.daily,
      asOfTime: '14:00',
      open: [
        OpenOccurrence(
          id: 'slot-2',
          date: today.subtract(const Duration(days: 2)),
          status: CareOccurrenceStatus.notRecorded,
          origin: CareOccurrenceOrigin.schedule,
        ),
        OpenOccurrence(
          id: 'slot-1',
          date: today.subtract(const Duration(days: 1)),
          status: CareOccurrenceStatus.overdue,
          origin: CareOccurrenceOrigin.schedule,
        ),
        OpenOccurrence(
          id: 'slot-0',
          date: today,
          time: '08:00',
          status: CareOccurrenceStatus.due,
          origin: CareOccurrenceOrigin.schedule,
        ),
        OpenOccurrence(
          id: 'up-1',
          date: today,
          time: '20:00',
          status: CareOccurrenceStatus.due,
          origin: CareOccurrenceOrigin.schedule,
        ),
      ],
    );
    final requests = <http.Request>[];
    final client = MockClient((r) async {
      requests.add(r);
      return http.Response(
        json.encode({
          'undo_token': 'u',
          'given': ['slot-0', 'slot-1', 'slot-2'],
          'not_given': [],
          'ignored': [],
          'entry': {'id': 'pill', 'open_occurrences': []},
        }),
        200,
      );
    });
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          careItemHttpClientProvider.overrideWithValue(client),
          healthEntriesNotifierProvider.overrideWith(_Notifier.new),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: SingleChildScrollView(
              child: CareItemNeedsAttentionSection(
                entry: entry,
                petName: 'Buddy',
                schedule: entry.schedule!,
                muted: false,
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Mark 3 as done'), findsOneWidget);
    expect(find.text('Skip 3'), findsOneWidget);
    expect(find.text('Coming up'), findsOneWidget);
    expect(find.byKey(const Key('care_item_upcoming_up-1')), findsOneWidget);

    await tester.tap(find.byKey(const Key('care_item_bulk_mark_done')));
    await tester.pumpAndSettle();
    expect(requests, hasLength(1));
    expect(requests.single.url.path, endsWith('/occurrences/resolve-stack'));
    expect(requests.single.method, 'POST');
    final body = json.decode(requests.single.body) as Map<String, dynamic>;
    expect(body['given'], ['slot-0', 'slot-1', 'slot-2']);
    expect(body['not_given'], isEmpty);
    expect(find.text('3 marked done'), findsOneWidget);
    expect(find.byIcon(Icons.close), findsOneWidget);
    await tester.pump(kUndoSnackBarDuration);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('3 marked done'), findsNothing);
  });

  testWidgets('upcoming rows list soonest scheduled date first', (
    tester,
  ) async {
    final today = careToday();
    final entry = scheduledEntry(
      id: 'course',
      name: 'Weekly antibiotic course',
      fixed: true,
      frequency: HealthFrequency.daily,
      asOfTime: '10:00',
      open: [
        OpenOccurrence(
          id: 'later-week',
          date: today.add(const Duration(days: 7)),
          time: '20:00',
          status: CareOccurrenceStatus.comingUp,
          origin: CareOccurrenceOrigin.schedule,
        ),
        OpenOccurrence(
          id: 'later-today',
          date: today,
          time: '20:00',
          status: CareOccurrenceStatus.due,
          origin: CareOccurrenceOrigin.schedule,
        ),
        OpenOccurrence(
          id: 'next-week-am',
          date: today.add(const Duration(days: 7)),
          time: '08:00',
          status: CareOccurrenceStatus.comingUp,
          origin: CareOccurrenceOrigin.schedule,
        ),
      ],
    );
    await _pumpSection(tester, entry);

    final laterToday = tester.getTopLeft(
      find.byKey(const Key('care_item_upcoming_later-today')),
    );
    final nextWeekAm = tester.getTopLeft(
      find.byKey(const Key('care_item_upcoming_next-week-am')),
    );
    final laterWeek = tester.getTopLeft(
      find.byKey(const Key('care_item_upcoming_later-week')),
    );
    expect(laterToday.dy, lessThan(nextWeekAm.dy));
    expect(nextWeekAm.dy, lessThan(laterWeek.dy));
  });

  testWidgets('started rows list newest scheduled date first', (tester) async {
    final today = careToday();
    final entry = scheduledEntry(
      id: 'pill',
      name: 'Pill',
      fixed: true,
      frequency: HealthFrequency.daily,
      asOfTime: '14:00',
      open: [
        OpenOccurrence(
          id: 'slot-2',
          date: today.subtract(const Duration(days: 2)),
          status: CareOccurrenceStatus.notRecorded,
          origin: CareOccurrenceOrigin.schedule,
        ),
        OpenOccurrence(
          id: 'slot-1',
          date: today.subtract(const Duration(days: 1)),
          status: CareOccurrenceStatus.overdue,
          origin: CareOccurrenceOrigin.schedule,
        ),
        OpenOccurrence(
          id: 'slot-0',
          date: today,
          time: '08:00',
          status: CareOccurrenceStatus.due,
          origin: CareOccurrenceOrigin.schedule,
        ),
      ],
    );
    await _pumpSection(tester, entry);

    final newest = tester.getTopLeft(
      find.byKey(const Key('care_item_occurrence_slot-0')),
    );
    final middle = tester.getTopLeft(
      find.byKey(const Key('care_item_occurrence_slot-1')),
    );
    final oldest = tester.getTopLeft(
      find.byKey(const Key('care_item_occurrence_slot-2')),
    );
    expect(newest.dy, lessThan(middle.dy));
    expect(middle.dy, lessThan(oldest.dy));
  });

  testWidgets('not recorded pill uses grey Not recorded label', (tester) async {
    final today = careToday();
    final entry = scheduledEntry(
      id: 'pill',
      name: 'Pill',
      fixed: true,
      frequency: HealthFrequency.daily,
      open: [
        OpenOccurrence(
          id: 'slot-1',
          date: today.subtract(const Duration(days: 1)),
          status: CareOccurrenceStatus.notRecorded,
          origin: CareOccurrenceOrigin.schedule,
        ),
      ],
    );
    await _pumpSection(tester, entry);
    expect(find.text('Not recorded'), findsOneWidget);
    expect(find.text('Not recorded (open)'), findsNothing);
  });

  testWidgets(
    'AID-10 estimated next is subtitle only, not an actionable upcoming row',
    (tester) async {
      final today = careToday();
      final schedule = CareItemSchedule(
        entryId: 'flea',
        petId: 'pet-1',
        name: 'Flea',
        careFamily: 'parasite_prevention',
        isFixedSchedule: false,
        status: 'active',
        openOccurrences: [
          OpenOccurrence(
            id: 'overdue-1',
            date: today.subtract(const Duration(days: 2)),
            status: CareOccurrenceStatus.overdue,
            origin: CareOccurrenceOrigin.computed,
          ),
        ],
        asOf: careAsOfNow(),
        estimatedNext: EstimatedNext(
          date: today.add(const Duration(days: 30)),
          basis: 'done_today',
        ),
      );
      final entry = scheduledEntry(
        id: 'flea',
        name: 'Flea',
        fixed: false,
        open: schedule.openOccurrences,
      ).copyWith(schedule: schedule);
      await _pumpSection(tester, entry);

      expect(find.byKey(const Key('care_item_estimated_next')), findsOneWidget);
      expect(
        find.byKey(const Key('care_item_upcoming_overdue-1')),
        findsNothing,
      );
      expect(find.byKey(const Key('care_item_bulk_mark_done')), findsNothing);
    },
  );

  testWidgets(
    'selection mode sends only checked started ids to resolve-stack',
    (tester) async {
      final today = careToday();
      final entry = scheduledEntry(
        id: 'pill',
        name: 'Pill',
        fixed: true,
        frequency: HealthFrequency.daily,
        asOfTime: '14:00',
        open: [
          OpenOccurrence(
            id: 'slot-a',
            date: today.subtract(const Duration(days: 2)),
            status: CareOccurrenceStatus.notRecorded,
            origin: CareOccurrenceOrigin.schedule,
          ),
          OpenOccurrence(
            id: 'slot-b',
            date: today.subtract(const Duration(days: 1)),
            status: CareOccurrenceStatus.overdue,
            origin: CareOccurrenceOrigin.schedule,
          ),
          OpenOccurrence(
            id: 'slot-c',
            date: today,
            time: '08:00',
            status: CareOccurrenceStatus.due,
            origin: CareOccurrenceOrigin.schedule,
          ),
        ],
      );
      final requests = <http.Request>[];
      final client = MockClient((r) async {
        requests.add(r);
        return http.Response(
          json.encode({
            'undo_token': 'u',
            'given': ['slot-b', 'slot-c'],
            'not_given': [],
            'ignored': [],
            'entry': {'id': 'pill', 'open_occurrences': []},
          }),
          200,
        );
      });
      final selection = CareItemBulkSelection();
      addTearDown(selection.dispose);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            careItemHttpClientProvider.overrideWithValue(client),
            healthEntriesNotifierProvider.overrideWith(_Notifier.new),
          ],
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: Scaffold(
              body: Column(
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      child: CareItemBulkSelectionScope(
                        selection: selection,
                        child: CareItemNeedsAttentionSection(
                          entry: entry,
                          petName: 'Buddy',
                          schedule: entry.schedule!,
                          muted: false,
                        ),
                      ),
                    ),
                  ),
                  CareItemBulkSelectionStickyBar(selection: selection),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(
        find.byKey(const Key('care_item_bulk_selection_toggle')),
      );
      await tester.pumpAndSettle();
      expect(find.text('Mark 3 as done'), findsNothing);

      await tester.tap(find.byKey(const Key('care_item_select_slot-b')));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const Key('care_item_bulk_selection_sticky_bar')),
        findsNothing,
      );

      await tester.tap(find.byKey(const Key('care_item_select_slot-c')));
      await tester.pumpAndSettle();
      expect(find.text('Mark 2 as done'), findsOneWidget);

      await tester.tap(find.byKey(const Key('care_item_bulk_mark_done')));
      await tester.pumpAndSettle();
      expect(requests, hasLength(1));
      final body = json.decode(requests.single.body) as Map<String, dynamic>;
      expect(body['given'], ['slot-b', 'slot-c']);
      expect(find.byKey(const Key('care_item_select_slot-a')), findsNothing);
    },
  );

  testWidgets('single started row has no bulk bar', (tester) async {
    final today = careToday();
    final entry = scheduledEntry(
      id: 'groom',
      name: 'Grooming',
      fixed: true,
      frequency: HealthFrequency.monthly,
      open: [
        OpenOccurrence(
          id: 'slot-1',
          date: today.subtract(const Duration(days: 2)),
          status: CareOccurrenceStatus.overdue,
          origin: CareOccurrenceOrigin.schedule,
        ),
      ],
    );
    await _pumpSection(tester, entry);
    expect(find.byKey(const Key('care_item_bulk_mark_done')), findsNothing);
    expect(
      find.byKey(const Key('care_item_occurrence_done_slot-1')),
      findsOneWidget,
    );
    expect(
      find.byKey(const Key('care_item_occurrence_skip_slot-1')),
      findsOneWidget,
    );
  });
}
