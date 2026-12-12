// All care parity on the compact Care list (#2976, 02A P2).
import 'package:flutter/material.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';

import 'care_compact_test_helpers.dart';

List<HealthEntry> _withNotRecorded() => [
  ...allFixture(),
  scheduledEntry(
    id: 'milo-missed',
    petId: milo.id,
    name: 'Insulin',
    dueInDays: -1,
    fixed: true,
    status: CareOccurrenceStatus.notRecorded,
  ),
];

void main() {
  testWidgets('All shows Today, Upcoming, Paused and Closed with pet names', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1600);
    await tester.pumpWidget(buildCompactCare(entries: _withNotRecorded()));
    await tester.pumpAndSettle();

    // Attention first: overdue and not recorded lead Today.
    final overdue = find.byKey(const Key('care_list_today_card_luna-overdue'));
    final due = find.byKey(const Key('care_list_today_card_rex-due'));
    expect(overdue, findsOneWidget);
    expect(due, findsOneWidget);
    expect(topOf(tester, overdue), lessThan(topOf(tester, due)));

    // Pet identification in All.
    expect(
      find.descendant(of: overdue, matching: find.textContaining('Luna')),
      findsWidgets,
    );

    // Fixed-schedule Not recorded stays on Today, recordable.
    final missed = find.byKey(const Key('care_list_today_card_milo-missed'));
    expect(missed, findsOneWidget);
    expect(
      find.descendant(
        of: missed,
        matching: find.textContaining('not recorded'),
      ),
      findsOneWidget,
    );
    expect(
      find.byKey(const Key('pet_care_action_done_milo-missed')),
      findsOneWidget,
    );

    // Upcoming disclosure, collapsed Paused and Closed with counts.
    expect(upcomingToggle, findsOneWidget);
    expect(find.text('Paused care (1)'), findsOneWidget);
    expect(find.text('Closed care (1)'), findsOneWidget);
    expect(find.byKey(const Key('global_events_row_rex-paused')), findsNothing);
    await tester.tap(find.byKey(const Key('global_events_paused_care_toggle')));
    await tester.pumpAndSettle();
    expect(
      find.byKey(const Key('global_events_row_rex-paused')),
      findsOneWidget,
    );
  });

  testWidgets('Paused and Closed counts follow the visible list', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1600);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        initialLocation: '/pc/events?pet=${luna.id}',
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Closed care (1)'), findsOneWidget);
    expect(find.textContaining('Paused care'), findsNothing);
  });

  testWidgets('a row opens its details and history', (tester) async {
    setViewport(tester, 599, height: 1600);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('care_list_today_card_rex-due')));
    await tester.pumpAndSettle();
    expect(find.text('View rex-due'), findsOneWidget);
  });

  testWidgets('record refreshes the list without resetting the scope', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1600);
    final flow = RecordingCompletionFlow();
    late MutableEntriesNotifier notifier;
    var refreshes = 0;
    await tester.pumpWidget(
      buildCompactCare(
        notifierFactory: () => notifier = MutableEntriesNotifier(allFixture()),
        initialLocation: '/pc/events?pet=${luna.id}',
        completionFlow: flow,
        onCareDataChanged: () async {
          refreshes++;
          notifier.replace(
            allFixture().where((e) => e.id != 'luna-overdue').toList(),
          );
        },
      ),
    );
    await tester.pumpAndSettle();
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.pet(luna.id),
    );

    await tester.tap(
      find.byKey(const Key('pet_care_action_done_luna-overdue')),
    );
    await tester.pumpAndSettle();

    expect(flow.doneEntryIds, ['luna-overdue']);
    expect(refreshes, 1);
    expect(
      find.byKey(const Key('care_list_today_card_luna-overdue')),
      findsNothing,
    );
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.pet(luna.id),
    );
  });
}
