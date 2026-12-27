import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_pet_picker.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_events_screen.dart';

import 'care_compact_test_helpers.dart';

const _pickerKey = Key('care_compact_pet_picker');

Finder _inside(Finder parent, Finder child) =>
    find.descendant(of: parent, matching: child);

Finder _assetImage(String asset) => find.byWidgetPredicate(
  (widget) =>
      widget is Image &&
      widget.image is AssetImage &&
      (widget.image as AssetImage).assetName == asset,
);

void main() {
  testWidgets('picker and rail share selection, URL and household reset', (
    tester,
  ) async {
    setViewport(tester, 375);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    final picker = find.byKey(_pickerKey);
    final pickerWidget = find.byType(CareCompactPetPicker);
    final router = GoRouter.of(
      tester.element(find.byType(PetCareEventsScreen)),
    );
    String? petQuery() =>
        router.routerDelegate.currentConfiguration.uri.queryParameters['pet'];
    Future<void> select(String item) async {
      await tester.tap(picker);
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(Key('care_compact_pet_picker_$item')));
      await tester.pumpAndSettle();
    }

    expect(tester.getSize(picker).height, greaterThanOrEqualTo(48));
    expect(_inside(picker, find.text('All pets')), findsOneWidget);
    expect(
      tester
          .widget<Material>(_inside(pickerWidget, find.byType(Material)).first)
          .color,
      AppColorTokens.compactCarePetSelector,
    );

    await select(rex.id);
    expect(_inside(picker, find.text(rex.name)), findsOneWidget);
    expect(
      _inside(picker, _assetImage('assets/care_pet_portraits/dog.webp')),
      findsOneWidget,
    );
    expect(petQuery(), rex.id);

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
    await tester.pumpAndSettle();
    expect(_inside(picker, find.text('2 pets')), findsOneWidget);
    expect(petQuery()!.split(','), [luna.id, rex.id]);

    await select(rex.id);
    expect(_inside(picker, find.text(luna.name)), findsOneWidget);
    expect(petQuery(), luna.id);

    await select('all');
    expect(_inside(picker, find.text('All pets')), findsOneWidget);
    expect(petQuery(), isNull);
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      const CareScope.all(),
    );
  });

  testWidgets('picker is its own labelled button for assistive technology', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    setViewport(tester, 375);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        initialLocation: '/pc/events?pet=${rex.id}',
      ),
    );
    await tester.pumpAndSettle();

    final node = tester.getSemantics(find.byKey(_pickerKey));
    expect(
      node,
      isSemantics(
        identifier: 'care_compact_pet_picker',
        label: rex.name,
        isButton: true,
        hasExpandedState: true,
        isExpanded: false,
        hasTapAction: true,
      ),
    );
    expect(node.rect.size, tester.getSize(find.byKey(_pickerKey)));
    expect(
      tester.getSemantics(find.byKey(const Key('care_compact_selector'))),
      isSemantics(identifier: 'care_compact_selector', hasTapAction: false),
    );
    semantics.dispose();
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
    await tester.runAsync(() async {
      await precacheImage(
        const AssetImage(photo),
        tester.element(find.byKey(_pickerKey)),
      );
    });
    await tester.pumpAndSettle();

    Finder tile(Pet pet) =>
        find.byKey(Key('care_compact_selector_pet_${pet.id}'));
    expect(_inside(tile(rex), _assetImage(photo)), findsOneWidget);
    expect(_inside(find.byKey(_pickerKey), _assetImage(photo)), findsOneWidget);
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

  testWidgets('Filter shares the picker row and stacks when space is short', (
    tester,
  ) async {
    final picker = find.byKey(_pickerKey);
    final filter = find.byKey(const Key('care_compact_filter_trigger'));

    setViewport(tester, 375, height: 667);
    await tester.pumpWidget(
      buildCompactCare(entries: allFixture(), locale: const Locale('fr')),
    );
    await tester.pumpAndSettle();
    expect(filter, findsOneWidget);
    expect(tester.getCenter(filter).dy, tester.getCenter(picker).dy);
    expect(tester.getRect(filter).right, 375 - 16);
    expect(
      tester.getRect(picker).right,
      lessThanOrEqualTo(tester.getRect(filter).left - 8),
    );

    await tester.pumpWidget(const SizedBox());
    setViewport(tester, 320, height: 667);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();
    expect(filter, findsOneWidget);
    expect(
      tester.getRect(filter).top,
      greaterThan(tester.getRect(picker).bottom),
    );
    expect(tester.takeException(), isNull);
  });
}
