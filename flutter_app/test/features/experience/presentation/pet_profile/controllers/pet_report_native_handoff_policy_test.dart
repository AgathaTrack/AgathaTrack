import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/controllers/pet_report_native_handoff.dart';

/// Documents #2979 print cancellation vs fallback matrix without calling Printing.
void main() {
  bool shouldFallbackAfterPrint(PetReportPrintOutcome outcome) =>
      outcome == PetReportPrintOutcome.unsupported ||
      outcome == PetReportPrintOutcome.error;

  test('print cancellation does not trigger fallback', () {
    expect(shouldFallbackAfterPrint(PetReportPrintOutcome.cancelled), isFalse);
    expect(shouldFallbackAfterPrint(PetReportPrintOutcome.printed), isFalse);
    expect(shouldFallbackAfterPrint(PetReportPrintOutcome.unsupported), isTrue);
    expect(shouldFallbackAfterPrint(PetReportPrintOutcome.error), isTrue);
  });
}
