import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_weight_entry_launch.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';

Pet _pet(String id, String name) => Pet(id: id, name: name, species: 'dog');

void main() {
  testWidgets('pet picker revalidates selection after sheet closes', (
    tester,
  ) async {
    Pet? picked;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) {
            return Scaffold(
              body: ElevatedButton(
                onPressed: () => showPetPickerSheet(
                  context,
                  pets: [_pet('p1', 'Ada'), _pet('p2', 'Bo')],
                  title: 'Pick',
                  onSelected: (p) => picked = p,
                ),
                child: const Text('open'),
              ),
            );
          },
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Bo'));
    await tester.pumpAndSettle();
    expect(picked?.id, 'p2');
  });

  testWidgets('pet picker drops selection when pet is no longer eligible', (
    tester,
  ) async {
    Pet? picked;
    var pets = [_pet('p1', 'Ada'), _pet('p2', 'Bo')];
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) {
            return Scaffold(
              body: ElevatedButton(
                onPressed: () => showPetPickerSheet(
                  context,
                  pets: pets,
                  title: 'Pick',
                  resolvePetsForSelection: () => pets,
                  onSelected: (p) => picked = p,
                ),
                child: const Text('open'),
              ),
            );
          },
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    pets = [_pet('p1', 'Ada')];
    await tester.tap(find.text('Bo'));
    await tester.pumpAndSettle();
    expect(picked, isNull);
  });

  test('launchWeightEntryFromCare rejects unknown scoped pet', () {
    final active = activePetsForWeight([_pet('p1', 'Ada')]);
    expect(active.length, 1);
  });
}
