import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_events_screen.dart';

import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_attention_summary.dart';

import 'care_compact_test_helpers.dart';

Finder _assetImage(String asset) => find.byWidgetPredicate(
  (widget) =>
      widget is Image &&
      widget.image is AssetImage &&
      (widget.image as AssetImage).assetName == asset,
);

Finder _inside(Finder parent, Finder child) =>
    find.descendant(of: parent, matching: child);

int _selectedRailTileCount(WidgetTester tester) {
  final finder = find.byElementPredicate((element) {
    if (element.widget is! Semantics) return false;
    final properties = (element.widget as Semantics).properties;
    return properties.identifier == 'unified_pet_tile' &&
        properties.selected == true;
  });
  return finder.evaluate().length;
}

void main() {
  testWidgets(
    'household All shows every rail card selected with no pet query',
    (tester) async {
      setViewport(tester, 599);
      await tester.pumpWidget(buildCompactCare(entries: allFixture()));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('care_compact_pet_picker')), findsNothing);

      final router = GoRouter.of(
        tester.element(find.byType(PetCareEventsScreen)),
      );
      final petQuery =
          router.routerDelegate.currentConfiguration.uri.queryParameters['pet'];
      expect(petQuery, isNull);
      expect(
        readProvider(tester, careScopeControllerProvider).scope,
        const CareScope.all(),
      );
      expect(_selectedRailTileCount(tester), 3);
    },
  );

  testWidgets('rail toggle updates scope, URL and household reset', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    final router = GoRouter.of(
      tester.element(find.byType(PetCareEventsScreen)),
    );
    String? petQuery() =>
        router.routerDelegate.currentConfiguration.uri.queryParameters['pet'];

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${rex.id}')));
    await tester.pumpAndSettle();
    expect(petQuery()!.split(','), containsAll([luna.id, milo.id]));
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.all(listFilter: {luna.id, milo.id}),
    );
    expect(_selectedRailTileCount(tester), 2);

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
    await tester.pumpAndSettle();
    expect(petQuery(), milo.id);
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.pet(milo.id),
    );

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${milo.id}')));
    await tester.pumpAndSettle();
    expect(petQuery(), isNull);
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      const CareScope.all(),
    );
    expect(_selectedRailTileCount(tester), 3);
  });

  testWidgets('Care portraits preserve photos and handle unavailable images', (
    tester,
  ) async {
    const photo = 'assets/demo_pets/moss.jpg';
    const dogPortrait = 'assets/care_pet_portraits/dog.webp';
    const catPortrait = 'assets/care_pet_portraits/cat.webp';
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(
        pets: [
          rex.copyWith(photoPath: 'asset://$photo'),
          luna,
          milo.copyWith(photoPath: 'asset://missing.webp'),
        ],
        entries: allFixture(),
        initialLocation: '/pc/events?pet=${rex.id}',
      ),
    );
    await tester.pumpAndSettle();

    Finder tile(Pet pet) =>
        find.byKey(Key('care_compact_selector_pet_${pet.id}'));
    expect(_inside(tile(rex), _assetImage(photo)), findsOneWidget);
    expect(_inside(tile(rex), _assetImage(dogPortrait)), findsNothing);
    expect(_inside(tile(luna), _assetImage(catPortrait)), findsOneWidget);
    expect(_inside(tile(milo), _assetImage(dogPortrait)), findsOneWidget);
    expect(
      _inside(
        tile(luna),
        find.byWidgetPredicate(
          (widget) =>
              widget is ColoredBox &&
              widget.color == AppColorTokens.compactCarePetPortrait,
        ),
      ),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('Filter sits on the summary row beside overdue copy', (
    tester,
  ) async {
    final l = lookupAppLocalizations(const Locale('en'));
    const snapshot = CareAttentionResolved(
      eligiblePets: [],
      household: CareHouseholdAttention(
        units: CareAttentionUnits(overdue: 13, dueToday: 0),
        mutedOmittedPetCount: 0,
      ),
      petStatus: {},
      petAttention: {},
    );
    final summaryLine = careCompactHouseholdSummaryLine(l, snapshot.household);
    final selector = find.byKey(const Key('care_compact_selector'));
    final filter = find.byKey(const Key('care_compact_filter_trigger'));

    setViewport(tester, 375, height: 667);
    await tester.pumpWidget(
      buildCompactCare(entries: allFixture(), attentionSnapshot: snapshot),
    );
    await tester.pumpAndSettle();
    final summaryWide = find.descendant(
      of: selector,
      matching: find.text(summaryLine),
    );
    expect(filter, findsOneWidget);
    expect(summaryWide, findsOneWidget);
    expect(
      tester.getRect(filter).top,
      closeTo(tester.getRect(summaryWide).top, 4),
    );
    expect(tester.getRect(filter).right, 375 - 16);

    await tester.pumpWidget(const SizedBox());
    setViewport(tester, 320, height: 667);
    await tester.pumpWidget(
      buildCompactCare(entries: allFixture(), attentionSnapshot: snapshot),
    );
    await tester.pumpAndSettle();
    final summaryNarrow = find.descendant(
      of: selector,
      matching: find.text(summaryLine),
    );
    expect(filter, findsOneWidget);
    expect(
      tester.getRect(filter).top,
      greaterThan(tester.getRect(summaryNarrow).bottom),
    );
    expect(tester.takeException(), isNull);
  });
}
