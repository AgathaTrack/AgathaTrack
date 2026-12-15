// P1 composition seams for compact Care (#2976, 02A).
import 'package:flutter/material.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_slots.dart';

import 'care_compact_test_helpers.dart';

Widget _selector(BuildContext context, CareCompactSeamContext seam) {
  return Padding(
    key: const Key('test_selector'),
    padding: const EdgeInsets.all(8),
    child: TextButton(
      key: const Key('test_selector_filter'),
      onPressed: seam.filter.open,
      child: Text('Filter ${seam.filter.activeCount} ${seam.scope.kind.name}'),
    ),
  );
}

Widget _contextual(BuildContext context, CareCompactSeamContext seam) =>
    const Padding(
      key: Key('care_compact_contextual_slot'),
      padding: EdgeInsets.zero,
      child: SizedBox(key: Key('test_contextual'), height: 40),
    );

void main() {
  testWidgets('compact flag off keeps the Filter trigger and Add footer', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        flag: false,
        slots: const CareCompactSlots(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_list')), findsNothing);
    expect(find.byKey(const Key('global_events_add_footer')), findsOneWidget);
    expect(find.byKey(const Key('care_compact_selector_slot')), findsNothing);
    expect(contextualSlot, findsNothing);
    expect(find.byKey(const Key('care_compact_dock')), findsNothing);
    expect(find.byKey(const Key('care_compact_add_care_fab')), findsNothing);
  });

  testWidgets('compact flag on uses shell Add care FAB', (tester) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(entries: allFixture(), slots: const CareCompactSlots()),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_add_care_fab')), findsOneWidget);
    expect(find.byKey(const Key('global_events_add_footer')), findsNothing);
    expect(find.byKey(const Key('care_compact_dock')), findsNothing);
  });

  testWidgets('a mounted selector owns the only Filter trigger', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        slots: const CareCompactSlots(selector: _selector),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('test_selector')), findsOneWidget);
    expect(find.text('Filter 0 all'), findsOneWidget);
    expect(find.byKey(const Key('care_compact_filter_trigger')), findsNothing);
    expect(
      find.byKey(const Key('collection_filter_mobile_trigger')),
      findsNothing,
    );
    expect(
      topOf(tester, find.byKey(const Key('test_selector'))),
      lessThan(topOf(tester, todayHeader)),
    );

    await tester.tap(find.byKey(const Key('test_selector_filter')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('care_compact_filter_sheet')), findsOneWidget);
  });

  group('contextual slot sits between Today and Upcoming', () {
    Future<void> pump(WidgetTester tester, List<HealthEntry> entries) async {
      setViewport(tester, 599, height: 1400);
      await tester.pumpWidget(
        buildCompactCare(
          entries: entries,
          slots: const CareCompactSlots(contextual: _contextual),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('with Today rows and Upcoming collapsed', (tester) async {
      await pump(tester, allFixture());
      expect(contextualSlot, findsOneWidget);
      final slotTop = topOf(tester, contextualSlot);
      expect(
        topOf(tester, find.byKey(const Key('care_list_today_card_rex-due'))),
        lessThan(slotTop),
      );
      expect(slotTop, lessThan(topOf(tester, upcomingToggle)));
    });

    testWidgets('with Upcoming expanded the slot stays outside it', (
      tester,
    ) async {
      await pump(tester, allFixture());
      await tester.tap(upcomingToggle);
      await tester.pumpAndSettle();
      final upcomingCard = find.byKey(
        const Key('care_list_upcoming_card_milo-later'),
      );
      expect(
        topOf(tester, contextualSlot),
        lessThan(topOf(tester, upcomingCard)),
      );
      expect(
        topOf(tester, contextualSlot),
        lessThan(topOf(tester, upcomingToggle)),
      );
    });

    testWidgets('when Today has no rows', (tester) async {
      await pump(tester, [
        scheduledEntry(id: 'later', petId: rex.id, name: 'Groom', dueInDays: 5),
      ]);
      expect(find.byKey(const Key('care_list_nothing_today')), findsOneWidget);
      final slotTop = topOf(tester, contextualSlot);
      expect(topOf(tester, todayHeader), lessThan(slotTop));
      expect(slotTop, lessThan(topOf(tester, upcomingToggle)));
    });

    testWidgets('when Upcoming is absent', (tester) async {
      await pump(tester, [
        scheduledEntry(id: 'now', petId: rex.id, name: 'Walk', dueInDays: 0),
      ]);
      expect(upcomingToggle, findsNothing);
      expect(contextualSlot, findsOneWidget);
      expect(
        topOf(tester, todayHeader),
        lessThan(topOf(tester, contextualSlot)),
      );
    });

    testWidgets('when the list has no active plan', (tester) async {
      await pump(tester, const []);
      expect(
        find.byKey(const Key('care_compact_no_active_plan')),
        findsOneWidget,
      );
      expect(contextualSlot, findsOneWidget);
    });
  });

  testWidgets('a mounted dock replaces the Add footer and receives Add', (
    tester,
  ) async {
    setViewport(tester, 599);
    CareCompactDockContext? received;
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        slots: CareCompactSlots(
          dock: (context, dock) {
            received = dock;
            return const SizedBox(key: Key('test_dock'), height: 120);
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_dock')), findsOneWidget);
    expect(find.byKey(const Key('test_dock')), findsOneWidget);
    expect(find.byKey(const Key('global_events_add_footer')), findsNothing);
    expect(received?.onAddEvent, isNotNull);
    expect(received?.scope.kind.name, 'all');
  });

  testWidgets('with a dock and large text the last row is reachable', (
    tester,
  ) async {
    setViewport(tester, 599, height: 667);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        textScale: 2.0,
        slots: CareCompactSlots(
          dock: (context, dock) =>
              const SizedBox(key: Key('test_dock'), height: 160),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final closed = find.byKey(const Key('global_events_closed_care_toggle'));
    await tester.scrollUntilVisible(
      closed,
      200,
      scrollable: find
          .descendant(
            of: find.byKey(const Key('care_compact_scroll')),
            matching: find.byType(Scrollable),
          )
          .first,
    );
    await tester.pumpAndSettle();
    final dockTop = topOf(tester, find.byKey(const Key('care_compact_dock')));
    expect(tester.getBottomLeft(closed).dy, lessThanOrEqualTo(dockTop));
  });

  group('no-pets seam', () {
    testWidgets('shows Add a pet only with a callback', (tester) async {
      setViewport(tester, 599);
      var added = 0;
      await tester.pumpWidget(
        buildCompactCare(
          pets: const [],
          slots: CareCompactSlots(onAddPet: (_) => added++),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('care_compact_no_pets')), findsOneWidget);
      await tester.tap(find.byKey(const Key('care_compact_add_pet')));
      expect(added, 1);
    });

    testWidgets('without a callback has no Add a pet button', (tester) async {
      setViewport(tester, 599);
      await tester.pumpWidget(
        buildCompactCare(pets: const [], slots: const CareCompactSlots()),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('care_compact_no_pets')), findsOneWidget);
      expect(find.byKey(const Key('care_compact_add_pet')), findsNothing);
      expect(find.text('No pets yet'), findsOneWidget);
    });
  });
}
