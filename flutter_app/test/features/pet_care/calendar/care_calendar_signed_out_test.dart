import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/widgets/async_state/async_error_state.dart';
import 'package:pet_profile_app/features/pet_care/calendar/presentation/widgets/care_calendar_hub_section.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import '../care_context_signed_out_fakes.dart';

void main() {
  testWidgets(
    'signed-out calendar shows one calendar-level error and makes no calendar requests',
    (t) async {
      final repo = RecordingCareContextRepository();
      await t.pumpWidget(
        ProviderScope(
          overrides: signedOutCareContextOverrides(repo),
          child: MaterialApp(
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: const Scaffold(
              body: SingleChildScrollView(
                child: CareCalendarHubSection(
                  pets: [Pet(id: 'p', name: 'Buddy', species: 'dog')],
                  agenda: SizedBox.shrink(),
                  initialMode: CareHubViewMode.calendar,
                ),
              ),
            ),
          ),
        ),
      );
      await t.pumpAndSettle();

      expect(find.byType(AsyncErrorState), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(repo.calendarCalls, 0);
      expect(t.takeException(), isNull);
    },
  );
}
