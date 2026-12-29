import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_attention_summary.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_events_screen.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_tile_view_profile_button.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'care_compact_test_helpers.dart';

Uri _location(WidgetTester tester) => GoRouter.of(
  tester.element(find.byType(PetCareEventsScreen)),
).routerDelegate.currentConfiguration.uri;

Finder _profilePanel(Pet pet) =>
    find.byKey(Key('care_compact_view_profile_${pet.id}'));

List<Pet> _manyPets(int count) => List.generate(
  count,
  (i) => Pet(id: 'pet-$i', name: 'Pet $i', species: 'Dog', breed: ''),
);

void main() {
  testWidgets('selector mounts at 599 with flag on and scopes on pet tap', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_selector')), findsOneWidget);
    expect(find.byKey(const Key('care_compact_scope_all')), findsNothing);
    expect(find.byKey(const Key('care_compact_add_pet')), findsOneWidget);
    expect(find.byType(PetTileViewProfileButton), findsNWidgets(3));

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${rex.id}')));
    await tester.pumpAndSettle();

    expect(find.byType(PetTileViewProfileButton), findsOneWidget);
    expect(_profilePanel(rex), findsOneWidget);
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

  testWidgets('keyboard arrows and End reach every pet on a wide household', (
    tester,
  ) async {
    const count = 8;
    final pets = _manyPets(count);
    setViewport(tester, 375, height: 667);
    await tester.pumpWidget(
      buildCompactCare(
        pets: pets,
        entries: [
          scheduledEntry(
            id: 'entry-0',
            petId: pets.first.id,
            name: 'Med',
            dueInDays: 0,
          ),
        ],
      ),
    );
    await tester.pumpAndSettle();

    final firstKey = Key('care_compact_selector_pet_${pets.first.id}');
    await tester.tap(find.byKey(firstKey));
    await tester.pumpAndSettle();
    final firstFocus = tester.widget<Focus>(
      find
          .ancestor(of: find.byKey(firstKey), matching: find.byType(Focus))
          .first,
    );
    firstFocus.focusNode!.requestFocus();
    await tester.pump();

    await tester.sendKeyDownEvent(LogicalKeyboardKey.arrowRight);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.arrowRight);
    await tester.pumpAndSettle();
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.pet(pets.first.id),
    );

    await tester.sendKeyDownEvent(LogicalKeyboardKey.end);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.end);
    await tester.pumpAndSettle();

    final lastId = pets.last.id;
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.pet(pets.first.id),
    );
    expect(
      find.byKey(Key('care_compact_selector_pet_$lastId')),
      findsOneWidget,
    );
  });

  testWidgets('view profile pushes pet detail with returnTo', (tester) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${rex.id}')));
    await tester.pumpAndSettle();
    await tester.tap(_profilePanel(rex));
    await tester.pumpAndSettle();

    expect(find.textContaining('Pet ${rex.id}?returnTo='), findsOneWidget);
    final routeCtx = tester.element(find.textContaining('Pet ${rex.id}'));
    expect(GoRouter.of(routeCtx).canPop(), isTrue);
  });

  for (final key in [LogicalKeyboardKey.enter, LogicalKeyboardKey.space]) {
    testWidgets('${key.keyLabel} on the profile panel opens that profile', (
      tester,
    ) async {
      setViewport(tester, 599);
      await tester.pumpWidget(buildCompactCare(entries: allFixture()));
      await tester.pumpAndSettle();

      final icon = find.descendant(
        of: _profilePanel(luna),
        matching: find.byType(Icon),
      );
      Focus.of(tester.element(icon)).requestFocus();
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(key);
      await tester.pumpAndSettle();

      expect(find.textContaining('Pet ${luna.id}?returnTo='), findsOneWidget);
    });
  }

  testWidgets('profile panels name their pet and leave the status uncovered', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    setViewport(tester, 375, height: 667);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    expect(
      tester
          .getSemantics(
            find.descendant(
              of: _profilePanel(luna),
              matching: find.byType(InkWell),
            ),
          )
          .label,
      'View profile: ${luna.name}',
    );
    final panel = tester.getRect(_profilePanel(luna));
    final name = tester.getRect(
      find.descendant(
        of: find.byKey(Key('care_compact_selector_pet_${luna.id}')),
        matching: find.text(luna.name),
      ),
    );
    expect(panel.width, greaterThanOrEqualTo(48));
    expect(panel.height, greaterThanOrEqualTo(48));
    expect(panel.bottom, lessThanOrEqualTo(name.top));
    handle.dispose();
  });

  testWidgets('French layout at 375×667 with long names and no photos', (
    tester,
  ) async {
    const longName = 'Maximilien de la Rochefoucauld-Châteauneuf-sur-Loire';
    final pet = Pet(id: 'pet-long', name: longName, species: 'Dog', breed: '');
    setViewport(tester, 375, height: 667);
    await tester.pumpWidget(
      buildCompactCare(
        pets: [pet, rex],
        entries: allFixture(),
        locale: const Locale('fr'),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text(longName), findsOneWidget);
    expect(find.byType(Icon), findsWidgets);
  });

  testWidgets('selector at 200% text scale keeps controls reachable', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1400);
    await tester.pumpWidget(
      buildCompactCare(entries: allFixture(), textScale: 2.0),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_compact_scope_all')), findsNothing);
    expect(
      find.byKey(const Key('care_compact_filter_trigger')),
      findsOneWidget,
    );
    await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
    await tester.pumpAndSettle();
    expect(_profilePanel(luna), findsOneWidget);
  });

  testWidgets('mark done keeps scope and rail scroll offset', (tester) async {
    setViewport(tester, 599, height: 1400);
    final flow = RecordingCompletionFlow();
    late MutableEntriesNotifier notifier;
    await tester.pumpWidget(
      buildCompactCare(
        notifierFactory: () => notifier = MutableEntriesNotifier(allFixture()),
        initialLocation: '/pc/events?pet=${luna.id}',
        completionFlow: flow,
        onCareDataChanged: () async {
          notifier.replace(
            allFixture().where((e) => e.id != 'luna-overdue').toList(),
          );
        },
      ),
    );
    await tester.pumpAndSettle();

    await tester.drag(railScrollable(tester), const Offset(-180, 0));
    await tester.pumpAndSettle();
    final before = railScrollPixels(tester);

    await tester.tap(
      find.byKey(const Key('pet_care_action_done_luna-overdue')),
    );
    await tester.pumpAndSettle();

    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.pet(luna.id),
    );
    expect(railScrollPixels(tester), closeTo(before, 1));
  });

  testWidgets('household summary shows muted qualifier on the widget', (
    tester,
  ) async {
    final l = lookupAppLocalizations(const Locale('en'));
    const snapshot = CareAttentionResolved(
      eligiblePets: [],
      household: CareHouseholdAttention(
        units: CareAttentionUnits.none,
        mutedOmittedPetCount: 2,
      ),
      petStatus: {},
      petAttention: {},
    );
    setViewport(tester, 599);
    await tester.pumpWidget(
      buildCompactCare(entries: allFixture(), attentionSnapshot: snapshot),
    );
    await tester.pumpAndSettle();

    expect(find.text(l.careCompactMutedAttentionQualifier(2)), findsOneWidget);
  });

  testWidgets('list filters do not change per-pet badge on the selector rail', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1400);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    final rexTile = find.byKey(Key('care_compact_selector_pet_${rex.id}'));
    final before = tester.getSemantics(rexTile).label;

    await tester.tap(find.byKey(const Key('care_compact_filter_trigger')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(Key('filter_sheet_pet_pet:${luna.id}')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('collection_filter_sheet_done')));
    await tester.pumpAndSettle();

    expect(tester.getSemantics(rexTile).label, before);
    expect(find.text('Heartworm'), findsNothing);
    expect(find.text('Flea drops'), findsOneWidget);
  });

  testWidgets('pinned add pet includes returnTo for compact Care', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('care_compact_add_pet')));
    await tester.pumpAndSettle();

    expect(find.textContaining('returnTo='), findsOneWidget);
  });

  testWidgets('muted summary and qualifier stay visible at large text scale', (
    tester,
  ) async {
    final l = lookupAppLocalizations(const Locale('en'));
    const snapshot = CareAttentionResolved(
      eligiblePets: [],
      household: CareHouseholdAttention(
        units: CareAttentionUnits(overdue: 1, dueToday: 1),
        mutedOmittedPetCount: 2,
      ),
      petStatus: {},
      petAttention: {},
    );
    setViewport(tester, 599, height: 1200);
    await tester.pumpWidget(
      buildCompactCare(
        entries: allFixture(),
        attentionSnapshot: snapshot,
        textScale: 2.0,
      ),
    );
    await tester.pumpAndSettle();

    const household = CareHouseholdAttention(
      units: CareAttentionUnits(overdue: 1, dueToday: 1),
      mutedOmittedPetCount: 2,
    );
    final summaryLine = careCompactHouseholdSummaryLine(l, household);
    expect(find.text(summaryLine), findsOneWidget);
    expect(summaryLine, contains(l.careCompactMutedAttentionQualifier(2)));
  });

  testWidgets('second pet tap adds to selection without clearing the first', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(Key('care_compact_selector_pet_${rex.id}')));
    await tester.pumpAndSettle();

    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.all(listFilter: {luna.id, rex.id}),
    );
    expect(_profilePanel(luna), findsOneWidget);
    expect(_profilePanel(rex), findsOneWidget);
    expect(_profilePanel(milo), findsNothing);
    expect(find.text('Heartworm'), findsOneWidget);
    expect(find.text('Flea drops'), findsOneWidget);
  });

  testWidgets(
    'tapping a selected pet in multi-select deselects only that pet',
    (tester) async {
      setViewport(tester, 599);
      await tester.pumpWidget(buildCompactCare(entries: allFixture()));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(Key('care_compact_selector_pet_${rex.id}')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
      await tester.pumpAndSettle();

      expect(
        readProvider(tester, careScopeControllerProvider).scope,
        CareScope.pet(rex.id),
      );
      expect(_profilePanel(rex), findsOneWidget);
      expect(_profilePanel(luna), findsNothing);
    },
  );

  testWidgets('tapping selected pet again clears scope to household all', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    final lunaKey = Key('care_compact_selector_pet_${luna.id}');
    await tester.tap(find.byKey(lunaKey));
    await tester.pumpAndSettle();
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.pet(luna.id),
    );

    await tester.tap(find.byKey(lunaKey));
    await tester.pumpAndSettle();
    expect(
      readProvider(tester, careScopeControllerProvider).scope,
      CareScope.all(),
    );
    expect(find.byType(PetTileViewProfileButton), findsNWidgets(3));
  });

  testWidgets('rail selection syncs comma-separated pet query', (tester) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(Key('care_compact_selector_pet_${rex.id}')));
    await tester.pumpAndSettle();

    final multi = _location(tester).queryParameters['pet'] ?? '';
    expect(multi.split(','), containsAll([luna.id, rex.id]));

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
    await tester.pumpAndSettle();
    expect(_location(tester).queryParameters['pet'], rex.id);

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${rex.id}')));
    await tester.pumpAndSettle();
    expect(_location(tester).queryParameters.containsKey('pet'), isFalse);
  });

  testWidgets('tile semantics include pet name, status and selection', (
    tester,
  ) async {
    setViewport(tester, 599);
    await tester.pumpWidget(buildCompactCare(entries: allFixture()));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(Key('care_compact_selector_pet_${luna.id}')));
    await tester.pumpAndSettle();

    expect(find.text('Luna'), findsWidgets);
    expect(
      find.byElementPredicate((element) {
        if (element.widget is! Semantics) return false;
        final properties = (element.widget as Semantics).properties;
        return properties.identifier == 'unified_pet_tile' &&
            properties.selected == true;
      }),
      findsOneWidget,
    );
    expect(
      find.bySemanticsLabel(RegExp('Luna,'), skipOffstage: false),
      findsWidgets,
    );
  });
}
