import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_actions_dock.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_slots.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';

import 'care_compact_test_helpers.dart';

void main() {
  testWidgets('dock shows New care and expands', (tester) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        flag: true,
        slots: CareCompactSlots(
          dock: (context, dock) => CareActionsDock(dock: dock),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_dock_new_care')), findsOneWidget);
    expect(find.byKey(const Key('global_events_add_footer')), findsNothing);

    await tester.tap(find.byKey(const Key('care_dock_expand')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_dock_record_weight')), findsOneWidget);
    expect(find.byKey(const Key('care_dock_close')), findsOneWidget);
  });

  testWidgets('pet link scope shows pet name in dock', (tester) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        flag: true,
        initialLocation: '/pc/events?pet=pet-rex',
        slots: CareCompactSlots(
          dock: (context, dock) => CareActionsDock(dock: dock),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Rex'), findsWidgets);
  });
}
