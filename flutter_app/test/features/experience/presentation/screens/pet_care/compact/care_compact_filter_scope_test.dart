// Deep links, scope changes and list filters on compact Care (#2976).
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_events_screen.dart';

import 'care_compact_test_helpers.dart';

Finder _chip(String dimension, String choice) =>
    find.byKey(Key('active_filter_${dimension}_$choice'));

CareScopeState _scope(WidgetTester tester) =>
    readProvider(tester, careScopeControllerProvider);

Uri _location(WidgetTester tester) => GoRouter.of(
  tester.element(find.byType(PetCareEventsScreen)),
).routerDelegate.currentConfiguration.uri;

Future<void> _openFilters(WidgetTester tester) async {
  await tester.tap(find.byKey(const Key('care_compact_filter_trigger')));
  await tester.pumpAndSettle();
}

Future<void> _closeFilters(WidgetTester tester) async {
  await tester.tap(find.byKey(const Key('collection_filter_sheet_done')));
  await tester.pumpAndSettle();
}

Future<void> _pump(
  WidgetTester tester, {
  String location = '/pc/events',
}) async {
  setViewport(tester, 599, height: 1400);
  await tester.pumpWidget(
    buildCompactCare(entries: allFixture(), initialLocation: location),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('a single valid linked pet selects that pet', (tester) async {
    await _pump(tester, location: '/pc/events?pet=${rex.id}');

    expect(_scope(tester).scope, CareScope.pet(rex.id));
    expect(find.text('Heartworm'), findsOneWidget);
    expect(find.text('Flea drops'), findsNothing);

    await _openFilters(tester);
    expect(find.text('Pets shown in list'), findsNothing);
    expect(find.byKey(Key('filter_sheet_pet_pet:${rex.id}')), findsNothing);
    expect(find.byKey(const Key('filter_sheet_cohort_myPets')), findsNothing);
    expect(
      find.byKey(const Key('filter_sheet_family_medication')),
      findsOneWidget,
    );
  });

  testWidgets('a multi-pet link opens All with a visible pets filter', (
    tester,
  ) async {
    await _pump(tester, location: '/pc/events?pet=${rex.id},${luna.id}');

    final state = _scope(tester);
    expect(state.scope?.kind, CareScopeKind.all);
    expect(state.scope?.listFilter, {rex.id, luna.id});
    expect(_chip('pet', 'pet:${rex.id}'), findsNothing);
    expect(_chip('pet', 'pet:${luna.id}'), findsNothing);
    expect(find.text('Filters 2'), findsOneWidget);
    expect(find.text('Flea drops'), findsOneWidget);
    // Milo's future care is the only Upcoming row, so the list has none.
    expect(upcomingToggle, findsNothing);

    await _openFilters(tester);
    expect(find.text('Pets shown in list'), findsOneWidget);
  });

  testWidgets('removing a pet on the rail narrows the linked list', (
    tester,
  ) async {
    await _pump(tester, location: '/pc/events?pet=${rex.id},${luna.id}');

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
    await tester.pumpAndSettle();

    expect(_scope(tester).scope, CareScope.pet(rex.id));
    expect(_location(tester).queryParameters['pet'], rex.id);
    expect(find.text('Filters 1'), findsNothing);
    expect(find.text('Flea drops'), findsNothing);
  });

  testWidgets(
    'clearing a linked multi-pet filter leaves All and drops the link',
    (tester) async {
      await _pump(tester, location: '/pc/events?pet=${rex.id},${luna.id}');

      await _openFilters(tester);
      await tester.tap(find.byKey(Key('filter_sheet_pet_pet:${rex.id}')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(Key('filter_sheet_pet_pet:${luna.id}')));
      await tester.pumpAndSettle();
      await _closeFilters(tester);

      final state = _scope(tester);
      expect(state.scope, const CareScope.all());
      expect(state.linkedSeedConsumed, isTrue);
      expect(_location(tester).queryParameters.containsKey('pet'), isFalse);
      expect(
        find.byKey(const Key('care_compact_active_filters')),
        findsNothing,
      );
      expect(find.text('Filters'), findsOneWidget);
      await tester.tap(upcomingToggle);
      await tester.pumpAndSettle();
      expect(find.text('Groom'), findsOneWidget);
    },
  );

  testWidgets('filter count, removal and reset in the sheet', (tester) async {
    await _pump(tester);

    await _openFilters(tester);
    await tester.tap(find.byKey(const Key('filter_sheet_family_dental')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(Key('filter_sheet_pet_pet:${milo.id}')));
    await tester.pumpAndSettle();
    expect(find.text('Filters 2'), findsWidgets);
    await _closeFilters(tester);

    expect(_chip('family', 'dental'), findsOneWidget);
    expect(_chip('pet', 'pet:${milo.id}'), findsNothing);
    expect(_scope(tester).scope, CareScope.all(listFilter: {milo.id}));
    expect(_location(tester).queryParameters.containsKey('pet'), isFalse);
    // The rail shows Milo as the only selected card, so that panel shows.
    expect(
      find.byKey(Key('care_compact_view_profile_${milo.id}')),
      findsOneWidget,
    );
    expect(
      find.byKey(const Key('care_compact_filtered_empty')),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const Key('care_compact_reset_filters')));
    await tester.pumpAndSettle();
    expect(_scope(tester).scope, const CareScope.all());
    expect(find.byKey(const Key('care_compact_filtered_empty')), findsNothing);
    expect(find.text('Heartworm'), findsOneWidget);
  });

  testWidgets('filters never switch the selected pet', (tester) async {
    await _pump(tester, location: '/pc/events?pet=${rex.id}');

    await _openFilters(tester);
    await tester.tap(find.byKey(const Key('filter_sheet_family_dental')));
    await tester.pumpAndSettle();
    await _closeFilters(tester);

    expect(_scope(tester).scope, CareScope.pet(rex.id));
    expect(
      find.byKey(const Key('care_compact_filtered_empty')),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const Key('care_compact_clear_filters')));
    await tester.pumpAndSettle();
    expect(_scope(tester).scope, CareScope.pet(rex.id));
    expect(find.text('Heartworm'), findsOneWidget);
  });

  testWidgets('switching scope keeps applicable non-pet filters', (
    tester,
  ) async {
    await _pump(tester);

    await _openFilters(tester);
    await tester.tap(find.byKey(const Key('filter_sheet_family_medication')));
    await tester.pumpAndSettle();
    await _closeFilters(tester);
    expect(_chip('family', 'medication'), findsOneWidget);

    readProvider(
      tester,
      careScopeControllerProvider.notifier,
    ).select(CareScope.pet(luna.id));
    await tester.pumpAndSettle();

    expect(_chip('family', 'medication'), findsOneWidget);
    expect(find.text('Flea drops'), findsOneWidget);
    expect(find.text('Heartworm'), findsNothing);

    readProvider(
      tester,
      careScopeControllerProvider.notifier,
    ).select(const CareScope.all());
    await tester.pumpAndSettle();
    expect(_chip('family', 'medication'), findsOneWidget);
    expect(find.text('Heartworm'), findsOneWidget);
  });

  testWidgets('an invalid-only link falls back to All', (tester) async {
    await _pump(tester, location: '/pc/events?pet=unknown');

    expect(_scope(tester).scope, const CareScope.all());
    expect(find.byKey(const Key('care_compact_active_filters')), findsNothing);
  });
}
