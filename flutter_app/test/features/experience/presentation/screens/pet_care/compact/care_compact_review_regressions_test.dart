// Regressions from the #2991 review (#2976): remount, lost pets, Upcoming
// wording, and record then undo through the real completion flow.
import 'package:flutter/material.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_slots.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';

import 'care_compact_test_helpers.dart';

CareScope? _scope(WidgetTester tester) =>
    readProvider(tester, careScopeControllerProvider).scope;

Future<void> _resize(WidgetTester tester, double width) async {
  tester.view.physicalSize = Size(width, 1400);
  await tester.pumpAndSettle();
}

/// Answers Done with an undo token and records undo requests.
class _UndoService implements CareCompletionService {
  final List<String> undone = [];

  @override
  Future<CareOutcome<CareCommandResult>> complete(
    CareCompletionRequest request,
  ) async => CareSucceeded(
    CareCommandResult(
      entryId: request.entryId,
      occurrenceId: request.occurrenceId,
      undoToken: 'undo-${request.entryId}',
    ),
  );

  @override
  Future<CareOutcome<CareCommandResult>> undo({
    required String entryId,
    String? undoToken,
  }) async {
    undone.add(undoToken ?? entryId);
    return CareSucceeded(CareCommandResult(entryId: entryId));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      throw UnimplementedError('${invocation.memberName}');
}

void main() {
  group('a consumed link is not reapplied on remount', () {
    testWidgets('a removed linked pet stays removed after a resize', (
      tester,
    ) async {
      setViewport(tester, 599, height: 1400);
      await tester.pumpWidget(
        buildCompactCare(
          entries: allFixture(),
          initialLocation: '/pc/events?pet=${rex.id},${luna.id}',
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byKey(Key('active_filter_pet_pet:${luna.id}')),
          matching: find.byIcon(Icons.close),
        ),
      );
      await tester.pumpAndSettle();
      expect(_scope(tester), CareScope.all(listFilter: {rex.id}));

      await _resize(tester, 700);
      expect(find.byKey(const Key('care_compact_list')), findsNothing);
      await _resize(tester, 599);

      expect(find.byKey(const Key('care_compact_list')), findsOneWidget);
      expect(_scope(tester), CareScope.all(listFilter: {rex.id}));
      expect(find.byKey(Key('active_filter_pet_pet:${luna.id}')), findsNothing);
      expect(find.text('Flea drops'), findsNothing);
    });

    testWidgets('a later pet selection survives a resize', (tester) async {
      setViewport(tester, 599, height: 1400);
      await tester.pumpWidget(
        buildCompactCare(
          entries: allFixture(),
          initialLocation: '/pc/events?pet=${rex.id},${luna.id}',
        ),
      );
      await tester.pumpAndSettle();
      readProvider(
        tester,
        careScopeControllerProvider.notifier,
      ).select(CareScope.pet(milo.id));
      await tester.pumpAndSettle();

      await _resize(tester, 700);
      await _resize(tester, 599);

      expect(_scope(tester), CareScope.pet(milo.id));
    });
  });

  group('losing the last eligible pet clears the stale scope', () {
    Future<MutablePetListNotifier> pumpSelected(WidgetTester tester) async {
      setViewport(tester, 599, height: 1400);
      late MutablePetListNotifier pets;
      await tester.pumpWidget(
        buildCompactCare(
          entries: allFixture(),
          petsNotifierFactory: () => pets = MutablePetListNotifier(const [rex]),
          initialLocation: '/pc/events?pet=${rex.id}',
          slots: CareCompactSlots(
            dock: (context, dock) => Text(
              'dock ${dock.scope.kind.name} ${dock.scope.petId}',
              key: const Key('test_dock'),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(_scope(tester), CareScope.pet(rex.id));
      return pets;
    }

    testWidgets('when the pet is no longer accessible', (tester) async {
      final pets = await pumpSelected(tester);
      pets.replace(const []);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('care_compact_no_pets')), findsOneWidget);
      expect(_scope(tester), const CareScope.all());
      expect(find.text('dock all null'), findsOneWidget);
    });

    testWidgets('when the pet has passed away', (tester) async {
      final pets = await pumpSelected(tester);
      pets.replace([rex.copyWith(passedAway: true)]);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('care_compact_no_pets')), findsOneWidget);
      expect(_scope(tester), const CareScope.all());
    });
  });

  testWidgets('all clear does not point to Upcoming that filters hide', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1400);
    await tester.pumpWidget(
      buildCompactCare(
        entries: [
          scheduledEntry(
            id: 'later',
            petId: rex.id,
            name: 'Groom',
            dueInDays: 6,
          ),
          scheduledEntry(
            id: 'old',
            petId: rex.id,
            name: 'Antibiotics',
            entryStatus: 'closed',
            frequency: HealthFrequency.once,
            open: const [],
          ),
        ],
      ),
    );
    await tester.pumpAndSettle();
    expect(
      find.text('All clear for today. Upcoming care is below.'),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const Key('care_compact_filter_trigger')));
    await tester.pumpAndSettle();
    final oneTime = find.byKey(const Key('filter_sheet_recurring_oneTime'));
    await tester.ensureVisible(oneTime);
    await tester.pumpAndSettle();
    await tester.tap(oneTime);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('collection_filter_sheet_done')));
    await tester.pumpAndSettle();

    expect(upcomingToggle, findsNothing);
    expect(find.text('Closed care (1)'), findsOneWidget);
    expect(find.text('All clear for today'), findsOneWidget);
    expect(
      find.text('All clear for today. Upcoming care is below.'),
      findsNothing,
    );
  });

  testWidgets('record then undo refreshes twice and keeps the scope', (
    tester,
  ) async {
    setViewport(tester, 599, height: 1400);
    final service = _UndoService();
    final full = allFixture();
    final recorded = full.where((e) => e.id != 'rex-due').toList();
    late MutableEntriesNotifier entries;
    var refreshes = 0;
    await tester.pumpWidget(
      buildCompactCare(
        notifierFactory: () => entries = MutableEntriesNotifier(full),
        initialLocation: '/pc/events?pet=${rex.id}',
        completionFlow: CareCompletionFlow(service),
        onCareDataChanged: () async {
          refreshes++;
          entries.replace(refreshes.isOdd ? recorded : full);
        },
      ),
    );
    await tester.pumpAndSettle();
    final card = find.byKey(const Key('care_list_today_card_rex-due'));
    expect(card, findsOneWidget);

    await tester.tap(find.byKey(const Key('pet_care_action_done_rex-due')));
    await tester.pumpAndSettle();
    expect(refreshes, 1);
    expect(card, findsNothing);
    expect(_scope(tester), CareScope.pet(rex.id));

    await tester.tap(find.byKey(const Key('care_done_undo')));
    await tester.pumpAndSettle();
    expect(service.undone, ['undo-rex-due']);
    expect(refreshes, 2);
    expect(card, findsOneWidget);
    expect(_scope(tester), CareScope.pet(rex.id));
  });
}
