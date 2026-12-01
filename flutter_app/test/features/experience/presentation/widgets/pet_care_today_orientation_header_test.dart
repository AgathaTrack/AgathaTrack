import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/utils/pet_care_dashboard_helpers.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_today_orientation_header.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

HealthEntry _entry(String id, String petId, DateTime dueDate) => HealthEntry(
  id: id,
  petId: petId,
  name: id,
  type: HealthEntryType.other,
  frequency: HealthFrequency.daily,
  startDate: dueDate.subtract(const Duration(days: 1)),
  nextDueDate: dueDate,
  remindDaysBefore: 2,
);

void main() {
  Widget wrap({
    required PetCareTodayOrientationHeader header,
    Locale locale = const Locale('en'),
  }) {
    return MaterialApp(
      locale: locale,
      theme: AppTheme.lightTheme,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(body: header),
    );
  }

  PetCareTodayCareSummary summaryWith({int overdue = 0, int dueToday = 0}) {
    final now = DateTime(2026, 6, 15);
    final pets = [const Pet(id: 'p1', name: 'Miso', species: 'Cat')];
    final entries = <HealthEntry>[
      if (overdue > 0)
        _entry('e-overdue', 'p1', now.subtract(const Duration(days: 2))),
      if (dueToday > 0) _entry('e-today', 'p1', now),
    ];
    return PetCareTodayCareSummary.forPets(
      entries: entries,
      pets: pets,
      now: now,
    );
  }

  testWidgets('no pets uses first-use copy, not all clear', (tester) async {
    await tester.pumpWidget(
      wrap(
        header: const PetCareTodayOrientationHeader(
          careSummary: null,
          hasActivePets: false,
          hasPlannedCare: false,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Today'), findsOneWidget);
    expect(find.text('Everything is on track.'), findsNothing);
    expect(
      find.text('Add your first pet to start keeping track of their care.'),
      findsOneWidget,
    );
  });

  testWidgets('pet without planned care avoids false reassurance', (
    tester,
  ) async {
    await tester.pumpWidget(
      wrap(
        header: PetCareTodayOrientationHeader(
          careSummary: summaryWith(),
          hasActivePets: true,
          hasPlannedCare: false,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Everything is on track.'), findsNothing);
    expect(find.text('No care planned'), findsOneWidget);
  });

  testWidgets('planned care with attention shows factual counts', (
    tester,
  ) async {
    await tester.pumpWidget(
      wrap(
        header: PetCareTodayOrientationHeader(
          careSummary: summaryWith(overdue: 1, dueToday: 1),
          hasActivePets: true,
          hasPlannedCare: true,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('1 overdue'), findsOneWidget);
    expect(find.textContaining('1 due today'), findsOneWidget);
  });

  testWidgets('planned and caught up shows all clear in French', (
    tester,
  ) async {
    final now = DateTime(2026, 6, 15);
    final pets = [const Pet(id: 'p1', name: 'Miso', species: 'Cat')];
    final entries = [_entry('e1', 'p1', now.add(const Duration(days: 14)))];
    final summary = PetCareTodayCareSummary.forPets(
      entries: entries,
      pets: pets,
      now: now,
    );
    await tester.pumpWidget(
      wrap(
        locale: const Locale('fr'),
        header: PetCareTodayOrientationHeader(
          careSummary: summary,
          hasActivePets: true,
          hasPlannedCare: true,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Tout est en ordre.'), findsOneWidget);
  });
}
