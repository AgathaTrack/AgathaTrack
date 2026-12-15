import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_actions_dock.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_slots.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';

import 'care_compact_test_helpers.dart';

void main() {
  testWidgets('compact care shows Add care FAB and more-actions menu', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        flag: true,
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_add_care_fab')), findsOneWidget);
    expect(find.text('Add care'), findsOneWidget);
    expect(find.byKey(const Key('global_events_add_footer')), findsNothing);
    expect(find.byKey(const Key('care_compact_dock')), findsNothing);

    await tester.tap(find.byKey(const Key('care_dock_more_actions')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_dock_record_weight')), findsOneWidget);
  });

  testWidgets('pet link scope does not show All care dock label', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        flag: true,
        initialLocation: '/pc/events?pet=pet-rex',
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('All care'), findsNothing);
    expect(find.text('Rex'), findsWidgets);
  });

  testWidgets('legacy dock slot override still mounts in-column dock', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        flag: true,
        slots: CareCompactSlots(
          dock: (context, dock) =>
              const SizedBox(key: Key('test_dock'), height: 120),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_dock')), findsOneWidget);
    expect(find.byKey(const Key('care_compact_add_care_fab')), findsNothing);
  });
}