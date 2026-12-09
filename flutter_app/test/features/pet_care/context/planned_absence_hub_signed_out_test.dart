import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/widgets/async_state/async_error_state.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/screens/planned_absence_hub_screen.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import '../../../helpers/fakes.dart';
import '../care_context_signed_out_fakes.dart';

void main() {
  testWidgets(
    'signed-out Away hub shows the error state, not the empty planning prompt',
    (t) async {
      final repo = RecordingCareContextRepository();
      final router = GoRouter(
        initialLocation: '/pc/away',
        routes: [
          GoRoute(
            path: '/pc/away',
            builder: (c, s) => const PlannedAbsenceHubScreen(),
          ),
        ],
      );
      await t.pumpWidget(
        ProviderScope(
          overrides: [
            ...signedOutCareContextOverrides(repo),
            petListProvider.overrideWith(
              () => TestPetListNotifier(const [
                Pet(id: 'p', name: 'Buddy', species: 'dog'),
              ]),
            ),
          ],
          child: MaterialApp.router(
            routerConfig: router,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
          ),
        ),
      );
      await t.pumpAndSettle();

      final l = AppLocalizations.of(
        t.element(find.byType(PlannedAbsenceHubScreen)),
      )!;
      expect(find.byType(AsyncErrorState), findsOneWidget);
      expect(find.text(l.careContextAwayPreviewError), findsOneWidget);
      expect(find.text(l.careContextAwayEntryTitle), findsNothing);
      expect(repo.plannedAbsenceListCalls, 0);
      expect(t.takeException(), isNull);
    },
  );
}
