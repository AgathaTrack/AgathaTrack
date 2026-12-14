import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/domain/entities/app_experience.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/controllers/pet_report_export_session.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/controllers/pet_report_web_handoff_dialog.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet_viewer_role.dart';
import 'package:pet_profile_app/features/pet_profile/domain/services/pet_detail_actions.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_detail_viewer_context_provider.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/l10n/app_localizations_en.dart';

class _FixedEpoch extends CareScopeSessionEpoch {
  @override
  int build() => 1;
}

Pet _pet() => const Pet(id: 'p1', name: 'Rex', species: 'dog');

PetDetailContext _ctx({bool canDownload = true}) => PetDetailContext(
  experience: AppExperience.petCare,
  role: PetViewerRole.guardian,
  actions: canDownload
      ? const {PetDetailAction.downloadReport}
      : const <PetDetailAction>{},
  isPolicyResolved: true,
);

void main() {
  testWidgets('web handoff open action disabled when report access denied', (
    tester,
  ) async {
    const binding = PetReportSessionBinding(accountId: 'a', sessionEpoch: 1);
    final pet = _pet();
    final bytes = Uint8List.fromList(const [0x25, 0x50, 0x44, 0x46]);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          careScopeAccountIdProvider.overrideWith((ref) => 'a'),
          careScopeSessionEpochProvider.overrideWith(_FixedEpoch.new),
          petDetailViewerContextProvider(
            'p1',
          ).overrideWithValue(_ctx(canDownload: false)),
        ],
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Consumer(
            builder: (context, ref, _) {
              return Scaffold(
                body: ElevatedButton(
                  onPressed: () => showPetReportWebHandoffDialog(
                    context,
                    ref,
                    pet: pet,
                    bytes: bytes,
                    binding: binding,
                  ),
                  child: const Text('show'),
                ),
              );
            },
          ),
        ),
      ),
    );

    await tester.tap(find.text('show'));
    await tester.pumpAndSettle();

    final l = AppLocalizationsEn();
    final open = find.widgetWithText(FilledButton, petReportWebActionLabel(l));
    expect(tester.widget<FilledButton>(open).onPressed, isNull);
  });

  testWidgets('web handoff open action disabled after eligibility is revoked', (
    tester,
  ) async {
    const binding = PetReportSessionBinding(accountId: 'a', sessionEpoch: 1);
    final pet = _pet();
    final bytes = Uint8List.fromList(const [0x25, 0x50, 0x44, 0x46]);
    final canDownload = StateProvider<bool>((ref) => true);
    late ProviderContainer container;

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container = ProviderContainer(
          overrides: [
            careScopeAccountIdProvider.overrideWith((ref) => 'a'),
            careScopeSessionEpochProvider.overrideWith(_FixedEpoch.new),
            petDetailViewerContextProvider('p1').overrideWith((ref) {
              final allowed = ref.watch(canDownload);
              return _ctx(canDownload: allowed);
            }),
          ],
        ),
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Consumer(
            builder: (context, ref, _) {
              return Scaffold(
                body: ElevatedButton(
                  onPressed: () => showPetReportWebHandoffDialog(
                    context,
                    ref,
                    pet: pet,
                    bytes: bytes,
                    binding: binding,
                  ),
                  child: const Text('show'),
                ),
              );
            },
          ),
        ),
      ),
    );
    addTearDown(container.dispose);

    await tester.tap(find.text('show'));
    await tester.pumpAndSettle();

    final l = AppLocalizationsEn();
    final open = find.widgetWithText(FilledButton, petReportWebActionLabel(l));
    expect(tester.widget<FilledButton>(open).onPressed, isNotNull);

    container.read(canDownload.notifier).state = false;
    await tester.pumpAndSettle();

    final openAfter = find.widgetWithText(
      FilledButton,
      petReportWebActionLabel(l),
    );
    expect(tester.widget<FilledButton>(openAfter).onPressed, isNull);
  });
}
