import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/widgets/pet_care_extended_fab_icons.dart';

void main() {
  testWidgets('Add care and Away plan FAB icons mount', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: Row(
            children: [
              PetCareAddCareFabIcon(),
              PetCareAwayPlanFabIcon(),
            ],
          ),
        ),
      ),
    );
    expect(find.byIcon(Icons.favorite_border), findsOneWidget);
    expect(find.byIcon(Icons.flight_takeoff), findsOneWidget);
    expect(find.byIcon(Icons.add_circle), findsWidgets);
  });
}