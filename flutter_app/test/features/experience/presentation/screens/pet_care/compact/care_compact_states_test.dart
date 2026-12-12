// Compact Care list states (#2976, 02A P2).
import 'package:flutter/material.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_contract.dart';
import 'package:pet_profile_app/features/pet_care/pet_care.dart';

import 'care_compact_test_helpers.dart';

const _stateKeys = [
  'care_compact_no_pets',
  'care_compact_no_active_plan',
  'care_compact_paused_only',
  'care_compact_all_clear',
  'care_compact_filtered_empty',
];

void _expectOnlyState(String? key) {
  for (final k in _stateKeys) {
    expect(
      find.byKey(Key(k)),
      k == key ? findsOneWidget : findsNothing,
      reason: k,
    );
  }
}

Future<void> _pump(
  WidgetTester tester, {
  List<Pet> pets = const [rex, luna, milo],
  List<HealthEntry> entries = const [],
  HealthEntriesNotifier Function()? notifierFactory,
  String location = '/pc/events',
}) async {
  setViewport(tester, 599, height: 1400);
  await tester.pumpWidget(
    buildCompactCare(
      pets: pets,
      entries: entries,
      notifierFactory: notifierFactory,
      initialLocation: location,
    ),
  );
}

void main() {
  testWidgets('initial load shows the skeleton and no empty state', (
    tester,
  ) async {
    await _pump(tester, notifierFactory: PendingEntriesNotifier.new);
    await tester.pump();
    await tester.pump();

    expect(find.byType(CareListSkeleton), findsOneWidget);
    _expectOnlyState(null);
  });

  testWidgets('a load error is retryable and comes before empty states', (
    tester,
  ) async {
    final notifier = RetryEntriesNotifier(allFixture());
    await _pump(tester, notifierFactory: () => notifier);
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('global_events_retry')), findsOneWidget);
    _expectOnlyState(null);

    await tester.tap(find.byKey(const Key('global_events_retry')));
    await tester.pumpAndSettle();
    expect(notifier.retries, 1);
    expect(find.byKey(const Key('global_events_retry')), findsNothing);
    expect(find.text('Heartworm'), findsOneWidget);
  });

  testWidgets('no pets after the pet set resolves empty', (tester) async {
    await _pump(tester, pets: const []);
    await tester.pumpAndSettle();
    _expectOnlyState('care_compact_no_pets');
  });

  testWidgets('no active plan keeps recorded history reachable', (
    tester,
  ) async {
    await _pump(
      tester,
      entries: [
        scheduledEntry(
          id: 'done',
          petId: rex.id,
          name: 'Antibiotics',
          entryStatus: 'closed',
          open: const [],
        ),
      ],
    );
    await tester.pumpAndSettle();

    _expectOnlyState('care_compact_no_active_plan');
    expect(find.text('Closed care (1)'), findsOneWidget);
    await tester.tap(find.byKey(const Key('global_events_closed_care_toggle')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('global_events_row_done')), findsOneWidget);
  });

  testWidgets('paused only lists the paused care', (tester) async {
    await _pump(
      tester,
      entries: [
        scheduledEntry(
          id: 'paused',
          petId: rex.id,
          name: 'Joint supplement',
          entryStatus: 'paused',
          open: const [],
        ),
      ],
    );
    await tester.pumpAndSettle();

    _expectOnlyState('care_compact_paused_only');
    expect(find.text('Paused care (1)'), findsOneWidget);
  });

  testWidgets('clear with Upcoming says so and keeps the disclosure', (
    tester,
  ) async {
    await _pump(
      tester,
      entries: [
        scheduledEntry(id: 'later', petId: rex.id, name: 'Groom', dueInDays: 6),
      ],
    );
    await tester.pumpAndSettle();

    _expectOnlyState('care_compact_all_clear');
    expect(
      find.text('All clear for today. Upcoming care is below.'),
      findsOneWidget,
    );
    expect(upcomingToggle, findsOneWidget);
  });

  testWidgets('filtered empty offers a reset', (tester) async {
    await _pump(tester, entries: allFixture());
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('care_compact_filter_trigger')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('filter_sheet_family_dental')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('collection_filter_sheet_done')));
    await tester.pumpAndSettle();

    _expectOnlyState('care_compact_filtered_empty');
    expect(find.text('No care matches these filters.'), findsOneWidget);

    await tester.tap(find.byKey(const Key('care_compact_reset_filters')));
    await tester.pumpAndSettle();
    _expectOnlyState(null);
    expect(find.text('Heartworm'), findsOneWidget);
  });

  testWidgets('an overdue muted pet stays visible and recordable', (
    tester,
  ) async {
    final entries = [
      scheduledEntry(
        id: 'luna-overdue',
        petId: luna.id,
        name: 'Flea drops',
        dueInDays: -1,
      ),
      scheduledEntry(
        id: 'rex-later',
        petId: rex.id,
        name: 'Groom',
        dueInDays: 4,
      ),
    ];
    // With Luna muted, the household aggregate is zero.
    final household = careHouseholdAttention<HealthEntry>(
      items: entries,
      scheduleOf: (e) => e.schedule,
      petIdOf: (e) => e.petId,
      eligiblePetIds: {rex.id, luna.id},
      mutedPetIds: {luna.id},
    );
    expect(household.units.isEmpty, isTrue);

    await _pump(tester, pets: const [rex, luna], entries: entries);
    await tester.pumpAndSettle();

    _expectOnlyState(null);
    expect(
      find.byKey(const Key('care_list_today_card_luna-overdue')),
      findsOneWidget,
    );
    expect(
      find.byKey(const Key('pet_care_action_done_luna-overdue')),
      findsOneWidget,
    );
  });
}
