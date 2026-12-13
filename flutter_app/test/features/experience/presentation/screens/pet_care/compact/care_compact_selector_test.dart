import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'care_compact_test_helpers.dart';

void main() {
  testWidgets('selector mounts at 599 with flag on and scopes on pet tap', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_selector')), findsOneWidget);
    expect(find.byKey(const Key('care_compact_scope_all')), findsOneWidget);
    expect(
      find.byKey(const Key('care_compact_view_profile')),
      findsNothing,
    );

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${rex.id}')));
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('care_compact_view_profile')),
      findsOneWidget,
    );
  });

  testWidgets('flag off at 599 does not mount the selector', (tester) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(entries: allFixture(), flag: false),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_selector')), findsNothing);
  });

  testWidgets('flag on at 600 does not mount the compact list or selector', (
    tester,
  ) async {
    setViewport(tester, 600);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_selector')), findsNothing);
    expect(find.byKey(const Key('care_compact_list')), findsNothing);
  });
}