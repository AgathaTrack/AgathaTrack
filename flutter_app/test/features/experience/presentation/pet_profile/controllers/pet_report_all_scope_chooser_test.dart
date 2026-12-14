import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/domain/entities/app_experience.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/controllers/pet_report_export_controller.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/controllers/report_sections_dialog.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_weight_entry_launch.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet_viewer_role.dart';
import 'package:pet_profile_app/features/pet_profile/domain/services/pet_detail_actions.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_detail_viewer_context_provider.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

Pet _pet(String id, String name) => Pet(id: id, name: name, species: 'dog');

class _FixedEpoch extends CareScopeSessionEpoch {
  @override
  int build() => 1;
}

PetDetailContext _canReport(String petId) => PetDetailContext(
  experience: AppExperience.petCare,
  role: PetViewerRole.guardian,
  actions: const {PetDetailAction.downloadReport},
  isPolicyResolved: true,
);

void main() {
  testWidgets('report pet picker returns chosen pet when sheet closes', (
    tester,
  ) async {
    Pet? picked;
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Builder(
          builder: (context) {
            return Scaffold(
              body: ElevatedButton(
                onPressed: () async {
                  final pet = await showPetPickerForReport(
                    context,
                    pets: [_pet('p1', 'Ada'), _pet('p2', 'Rex')],
                    onSelected: (p) => picked = p,
                  );
                  expect(pet?.id, 'p2');
                },
                child: const Text('open'),
              ),
            );
          },
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Rex'));
    await tester.pumpAndSettle();
    expect(picked?.id, 'p2');
  });

  testWidgets('All-scope chooser opens report sections dialog for chosen pet', (
    tester,
  ) async {
    final pets = [_pet('p1', 'Ada'), _pet('p2', 'Rex')];

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          careScopeAccountIdProvider.overrideWith((ref) => 'acct'),
          careScopeSessionEpochProvider.overrideWith(_FixedEpoch.new),
          petDetailViewerContextProvider(
            'p1',
          ).overrideWithValue(_canReport('p1')),
          petDetailViewerContextProvider(
            'p2',
          ).overrideWithValue(_canReport('p2')),
        ],
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Consumer(
            builder: (context, ref, _) {
              return Scaffold(
                body: ElevatedButton(
                  onPressed: () async {
                    final controller = PetReportExportController(ref);
                    await controller.runWithPetChooser(
                      context,
                      eligiblePetIds: const ['p1', 'p2'],
                      shellPets: pets,
                      preferShare: true,
                    );
                  },
                  child: const Text('export'),
                ),
              );
            },
          ),
        ),
      ),
    );

    await tester.tap(find.text('export'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Rex'));
    await tester.pumpAndSettle();

    expect(find.byType(ReportSectionsDialog), findsOneWidget);
    expect(find.textContaining('Rex'), findsWidgets);

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(find.byType(ReportSectionsDialog), findsNothing);
  });
}
