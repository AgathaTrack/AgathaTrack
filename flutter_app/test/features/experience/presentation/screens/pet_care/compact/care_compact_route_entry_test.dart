// Route entry vs remount for compact Care deep links (#2976, #2991 review).
//
// A `?pet=` link is consumed per route entry (the Care page's Navigator route),
// not per session: a remount keeps the held scope, while navigating away and
// opening the same link again resolves it afresh.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_filters.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_events_screen.dart';

import 'care_compact_test_helpers.dart';

const dino = Pet(id: 'pet-dino', name: 'Dino', species: 'Dog', breed: '');
const poppy = Pet(id: 'pet-poppy', name: 'Poppy', species: 'Cat', breed: '');

final _dinoLink = '/pc/events?pet=${dino.id}';
final _bothLink = '/pc/events?pet=${dino.id},${poppy.id}';

List<HealthEntry> _entries() => [
  scheduledEntry(id: 'dino-due', petId: dino.id, name: 'Walk', dueInDays: 0),
  scheduledEntry(id: 'poppy-due', petId: poppy.id, name: 'Brush', dueInDays: 0),
];

CareScopeState _state(WidgetTester tester) =>
    readProvider(tester, careScopeControllerProvider);

GoRouter _router(WidgetTester tester) => GoRouter.of(
  tester.element(find.byType(PetCareEventsScreen, skipOffstage: false)),
);

Finder _petChip(Pet pet) => find.byKey(Key('active_filter_pet_pet:${pet.id}'));

Future<void> _openFilters(WidgetTester tester) async {
  await tester.tap(find.byKey(const Key('care_compact_filter_trigger')));
  await tester.pumpAndSettle();
}

Future<void> _closeFilters(WidgetTester tester) async {
  await tester.tap(find.byKey(const Key('collection_filter_sheet_done')));
  await tester.pumpAndSettle();
}

Future<void> _clearPetsInFilterSheet(
  WidgetTester tester,
  List<Pet> pets,
) async {
  await _openFilters(tester);
  for (final pet in pets) {
    await tester.tap(find.byKey(Key('filter_sheet_pet_pet:${pet.id}')));
    await tester.pumpAndSettle();
  }
  await _closeFilters(tester);
}

Future<void> _pump(WidgetTester tester, String location) async {
  setViewport(tester, 599, height: 1400);
  await tester.pumpWidget(
    buildCompactCare(
      pets: const [dino, poppy],
      entries: _entries(),
      initialLocation: location,
    ),
  );
  await tester.pumpAndSettle();
}

/// Leaves Care for another root, then opens [location] again: a new route
/// entry, as from a notification, a profile link or the address bar.
Future<void> _leaveAndReopen(WidgetTester tester, String location) async {
  final router = _router(tester);
  router.go('/pc/home');
  await tester.pumpAndSettle();
  expect(find.byType(PetCareEventsScreen), findsNothing);
  router.go(location);
  await tester.pumpAndSettle();
}

Future<void> _resize(WidgetTester tester, double width) async {
  tester.view.physicalSize = Size(width, 1400);
  await tester.pumpAndSettle();
}

void _select(WidgetTester tester, CareScope scope) =>
    readProvider(tester, careScopeControllerProvider.notifier).select(scope);

class _Account extends Notifier<String?> {
  @override
  String? build() => 'account-1';
  void set(String? id) => state = id;
}

final _accountProvider = NotifierProvider<_Account, String?>(_Account.new);

class _Epoch extends CareScopeSessionEpoch {
  @override
  int build() => 0;
  void advance() => state = state + 1;
}

void main() {
  group('a fresh navigation reapplies a link consumed earlier', () {
    testWidgets('reopening Dino\'s link after selecting Poppy selects Dino', (
      tester,
    ) async {
      await _pump(tester, _dinoLink);
      expect(_state(tester).scope, CareScope.pet(dino.id));

      _select(tester, CareScope.pet(poppy.id));
      await tester.pumpAndSettle();
      expect(_state(tester).scope, CareScope.pet(poppy.id));

      await _leaveAndReopen(tester, _dinoLink);

      expect(_state(tester).scope, CareScope.pet(dino.id));
      expect(find.text('Walk'), findsOneWidget);
      expect(find.text('Brush'), findsNothing);
    });

    testWidgets('reopening a multi-pet link seeds its list filter again', (
      tester,
    ) async {
      await _pump(tester, _bothLink);
      expect(
        _state(tester).scope,
        CareScope.all(listFilter: {dino.id, poppy.id}),
      );

      // Removing Poppy keeps `?pet=` in the URL: the link stays consumed.
      await tester.tap(
        find.byKey(Key('care_compact_selector_pet_${poppy.id}')),
      );
      await tester.pumpAndSettle();
      expect(_state(tester).scope, CareScope.pet(dino.id));

      await _leaveAndReopen(tester, _bothLink);

      expect(
        _state(tester).scope,
        CareScope.all(listFilter: {dino.id, poppy.id}),
      );
      expect(_petChip(dino), findsNothing);
      expect(_petChip(poppy), findsNothing);
      expect(find.text('Brush'), findsOneWidget);
    });

    testWidgets('reopening a multi-pet link after clearing it seeds again', (
      tester,
    ) async {
      await _pump(tester, _bothLink);
      await _clearPetsInFilterSheet(tester, const [dino, poppy]);
      expect(_state(tester).linkedSeedConsumed, isTrue);

      await _leaveAndReopen(tester, _bothLink);

      final state = _state(tester);
      expect(state.scope, CareScope.all(listFilter: {dino.id, poppy.id}));
      expect(state.linkedSeedConsumed, isFalse);
    });
    testWidgets('reopening plain Care after selecting a pet opens on All', (
      tester,
    ) async {
      await _pump(tester, '/pc/events');
      _select(tester, CareScope.pet(poppy.id));
      await tester.pumpAndSettle();

      await _leaveAndReopen(tester, '/pc/events');

      expect(_state(tester).scope, const CareScope.all());
      expect(find.text('Walk'), findsOneWidget);
      expect(find.text('Brush'), findsOneWidget);
    });
  });

  group('the same route entry keeps the resolved scope', () {
    testWidgets('returning from a pushed profile keeps the selection', (
      tester,
    ) async {
      await _pump(tester, _dinoLink);
      _select(tester, CareScope.pet(poppy.id));
      await tester.pumpAndSettle();

      _router(tester).push('/pet/${poppy.id}?returnTo=%2Fpc%2Fevents');
      await tester.pumpAndSettle();
      expect(find.textContaining('Pet ${poppy.id}'), findsOneWidget);
      _router(tester).pop();
      await tester.pumpAndSettle();

      expect(_state(tester).scope, CareScope.pet(poppy.id));
      expect(find.text('Brush'), findsOneWidget);
    });

    testWidgets('a cleared linked filter is not reseeded by a remount', (
      tester,
    ) async {
      await _pump(tester, _bothLink);
      await _clearPetsInFilterSheet(tester, const [dino, poppy]);

      await _resize(tester, 700);
      expect(find.byKey(const Key('care_compact_list')), findsNothing);
      await _resize(tester, 599);

      final state = _state(tester);
      expect(state.scope, const CareScope.all());
      expect(state.linkedSeedConsumed, isTrue);
      expect(_petChip(dino), findsNothing);
      expect(_petChip(poppy), findsNothing);
    });

    testWidgets('a different link in the same route entry is applied', (
      tester,
    ) async {
      await _pump(tester, _dinoLink);
      _select(tester, const CareScope.all());
      await tester.pumpAndSettle();

      _router(tester).go('/pc/events?pet=${poppy.id}');
      await tester.pumpAndSettle();

      expect(_state(tester).scope, CareScope.pet(poppy.id));
    });
  });

  group('consumed links are cleared with the session', () {
    ProviderContainer container() {
      final c = ProviderContainer(
        overrides: [
          careScopeAccountIdProvider.overrideWith(
            (ref) => ref.watch(_accountProvider),
          ),
          careScopeSessionEpochProvider.overrideWith(_Epoch.new),
        ],
      );
      addTearDown(c.dispose);
      return c;
    }

    final entry = Object();

    test('on account switch', () {
      final c = container();
      c.read(careCompactLinkEntriesProvider).consume(entry, 'pet-dino');
      expect(
        c.read(careCompactLinkEntriesProvider).consumedIn(entry),
        'pet-dino',
      );

      c.read(_accountProvider.notifier).set('account-2');

      expect(c.read(careCompactLinkEntriesProvider).consumedIn(entry), isNull);
    });

    test('on a new session for the same account', () {
      final c = container();
      c.read(careCompactLinkEntriesProvider).consume(entry, 'pet-dino');

      (c.read(careScopeSessionEpochProvider.notifier) as _Epoch).advance();

      expect(c.read(careCompactLinkEntriesProvider).consumedIn(entry), isNull);
    });
  });
}
