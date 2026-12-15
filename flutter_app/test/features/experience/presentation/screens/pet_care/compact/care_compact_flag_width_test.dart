// Flag and 599/600 width matrix for the compact Care composition (#2976).
import 'package:flutter/material.dart';

import 'care_compact_test_helpers.dart';

void _expectLegacy() {
  expect(find.byKey(const Key('global_events_list')), findsOneWidget);
  expect(find.byKey(const Key('care_compact_list')), findsNothing);
  expect(
    find.byKey(const Key('global_events_collection_filter_bar')),
    findsOneWidget,
  );
  expect(find.byKey(const Key('global_events_pet_chip_bar')), findsOneWidget);
}

void main() {
  testWidgets('flag off at 599 keeps the existing screen and footer', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(entries: allFixture(), flag: false),
    );
    await tester.pumpAndSettle();

    _expectLegacy();
    expect(find.byKey(const Key('global_events_add_footer')), findsOneWidget);
    expect(find.byKey(const Key('global_events_add_header')), findsNothing);
  });

  testWidgets('flag off at 599 keeps ?pet= as a list filter, not a scope', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        flag: false,
        initialLocation: '/pc/events?pet=${rex.id}',
      ),
    );
    await tester.pumpAndSettle();

    _expectLegacy();
    expect(find.text('Heartworm'), findsOneWidget);
    expect(find.text('Flea drops'), findsNothing);
  });

  testWidgets('flag on at 600 keeps the existing screen and header Add', (
    tester,
  ) async {
    setViewport(tester, 600);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    _expectLegacy();
    expect(find.byKey(const Key('global_events_add_header')), findsOneWidget);
    expect(find.byKey(const Key('global_events_add_footer')), findsNothing);
  });

  testWidgets('flag on at 599 renders the compact composition', (tester) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_list')), findsOneWidget);
    expect(find.byKey(const Key('global_events_list')), findsNothing);
    expect(find.byKey(const Key('global_events_pet_chip_bar')), findsNothing);
    expect(
      find.byKey(const Key('global_events_collection_filter_bar')),
      findsNothing,
    );
    expect(find.byKey(const Key('care_compact_selector')), findsOneWidget);
    expect(
      find.byKey(const Key('care_compact_filter_trigger')),
      findsOneWidget,
    );
    expect(find.byKey(const Key('global_events_add_footer')), findsNothing);
    expect(find.byKey(const Key('care_compact_add_care_fab')), findsOneWidget);
  });
}
