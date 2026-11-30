import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_care/calendar/domain/entities/care_calendar.dart';
import 'package:pet_profile_app/features/pet_care/calendar/presentation/widgets/care_calendar_day_sheet.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_surface/care_action_row.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

class _NoEntries extends HealthEntriesNotifier {
  @override
  Future<List<HealthEntry>> build() async => const [];
}

typedef _DayRow = ({String petId, String petName, CareCalendarItem item});

Widget _host(List<_DayRow> rows) {
  return ProviderScope(
    overrides: [healthEntriesNotifierProvider.overrideWith(_NoEntries.new)],
    child: MaterialApp(
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        body: CareCalendarDaySheet(date: '2026-11-26', rows: rows),
      ),
    ),
  );
}

void main() {
  testWidgets(
    'a materialised day row uses the agenda row skin: family, cadence, status',
    (tester) async {
      await tester.pumpWidget(
        _host([
          (
            petId: 'pet-1',
            petName: 'Buddy',
            item: const CareCalendarItem(
              healthEntryId: 'entry-1',
              occurrenceId: 'occ-1',
              scheduledDate: '2026-11-26',
              scheduledTime: '09:00',
              displayStatus: 'due',
              source: 'materialised',
              name: 'Apoquel',
              careFamily: 'medication',
              recurrence: CareCalendarRecurrence(
                frequency: 'daily',
                interval: 1,
              ),
            ),
          ),
        ]),
      );
      await tester.pumpAndSettle();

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

  testWidgets('a projected row is informational: no Done tick', (tester) async {
    await tester.pumpWidget(
      _host([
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
      ]),
    );
    await tester.pumpAndSettle();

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
  });

  testWidgets('a materialised row without a loaded schedule shows no tick', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host([
        (
          petId: 'pet-1',
          petName: 'Buddy',
          item: const CareCalendarItem(
            healthEntryId: 'entry-3',
            occurrenceId: 'occ-3',
            scheduledDate: '2026-11-26',
            displayStatus: 'due',
            source: 'materialised',
            name: 'Heart tablet',
          ),
        ),
      ]),
    );
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('care_calendar_day_done_entry-3')),
      findsNothing,
    );
  });
}
