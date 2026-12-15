import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_slots.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';

const _seam = CareCompactSeamContext(
  scope: CareScope.all(),
  eligiblePets: [],
  filter: CareCompactFilterHandle(
    activeCount: 0,
    activeLabels: [],
    open: _noop,
    clear: _noop,
  ),
);

void main() {
  test('production dock slot is null (shell FAB)', () {
    final container = ProviderContainer(
      overrides: [careFirstCompactEnabledProvider.overrideWithValue(true)],
    );
    addTearDown(container.dispose);
    expect(container.read(careCompactDockSlotProvider), isNull);
  });

  test('careCompactSlotsProvider merges independent slot registrations', () {
    final container = ProviderContainer(
      overrides: [
        careFirstCompactEnabledProvider.overrideWithValue(true),
        careCompactSelectorSlotProvider.overrideWith(
          (ref) =>
              (context, seam) => const Text('selector'),
        ),
        careCompactContextualSlotProvider.overrideWith(
          (ref) =>
              (context, seam) => const Text('contextual'),
        ),
        careCompactDockSlotProvider.overrideWith(
          (ref) =>
              (context, dock) => const Text('dock'),
        ),
        careCompactOnAddPetSlotProvider.overrideWithValue((_) {}),
      ],
    );
    addTearDown(container.dispose);

    final slots = container.read(careCompactSlotsProvider);
    expect(slots.selector, isNotNull);
    expect(slots.contextual, isNotNull);
    expect(slots.dock, isNotNull);
    expect(slots.onAddPet, isNotNull);
  });

  testWidgets('all four registered slot builders can coexist in one tree', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          careFirstCompactEnabledProvider.overrideWithValue(true),
          careCompactSelectorSlotProvider.overrideWith(
            (ref) =>
                (context, seam) => const Text('selector'),
          ),
          careCompactContextualSlotProvider.overrideWith(
            (ref) =>
                (context, seam) => const Text('contextual'),
          ),
          careCompactDockSlotProvider.overrideWith(
            (ref) =>
                (context, dock) => const Text('dock'),
          ),
          careCompactOnAddPetSlotProvider.overrideWithValue((_) {}),
        ],
        child: Consumer(
          builder: (context, ref, _) {
            final slots = ref.watch(careCompactSlotsProvider);
            return MaterialApp(
              home: Scaffold(
                body: Column(
                  children: [
                    slots.selector!(context, _seam),
                    slots.contextual!(context, _seam),
                    slots.dock!(
                      context,
                      const CareCompactDockContext(scope: CareScope.all()),
                    ),
                  ],
                ),
              ),
            );
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('selector'), findsOneWidget);
    expect(find.text('contextual'), findsOneWidget);
    expect(find.text('dock'), findsOneWidget);
  });
}

void _noop() {}
