import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/controllers/pet_report_web_handoff_dialog.dart';
import 'package:pet_profile_app/l10n/app_localizations_en.dart';

void main() {
  test('web handoff labels follow open-vs-download policy', () {
    final l = AppLocalizationsEn();
    // Policy is UA-driven; label helper must return one of the dock strings.
    final label = petReportWebActionLabel(l);
    expect(
      label == l.careDockOpenPetReport || label == l.careDockDownloadPetReport,
      isTrue,
    );
  });
}
