import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/core/widgets/care_mark_done_button.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_list/care_list_card.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../../../helpers/care_schedule_entries.dart';

CareAgendaRow<HealthEntry> _upcomingRow(HealthEntry entry) {
  final agenda = buildCareAgenda([entry], (e) => e.schedule);
  return agenda.upcoming.first;
}

void main() {
  testWidgets('coming up row: no Mark done affordance', (tester) async {
    final entry = scheduledEntry(id: 'later', name: 'Due later', dueInDays: 14);
    final row = _upcomingRow(entry);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: CareListUpcomingCard(
            row: row,
            onOpen: () {},
            onDone:
                row.status != null &&
                    careOccurrenceIsMarkDoneEligible(row.status!)
                ? () {}
                : null,
          ),
        ),
      ),
    );

    expect(find.byType(CareMarkDoneButton), findsNothing);
  });
}
