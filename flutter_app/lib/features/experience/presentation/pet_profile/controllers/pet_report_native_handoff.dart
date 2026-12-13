import 'dart:typed_data';

import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:printing/printing.dart';

import 'pet_report_generation.dart';

/// Result of a native share attempt.
enum PetReportShareOutcome { shared, unsupported, failed }

/// Native share when the platform reports support; never retries unsupported.
Future<PetReportShareOutcome> nativeSharePetReport({
  required Uint8List bytes,
  required Pet pet,
  PrintingInfo? printingInfo,
}) async {
  PrintingInfo? info = printingInfo;
  info ??= await Printing.info();
  if (info.canShare != true) return PetReportShareOutcome.unsupported;
  try {
    await sharePetReportPdf(bytes, pet);
    return PetReportShareOutcome.shared;
  } catch (_) {
    return PetReportShareOutcome.failed;
  }
}

/// Native print when supported. `cancelled` is user dismiss; `unsupported` skips
/// layout; `error` is a platform failure.
Future<PetReportPrintOutcome> nativePrintPetReport({
  required Uint8List bytes,
  required Pet pet,
  PrintingInfo? printingInfo,
}) async {
  PrintingInfo? info = printingInfo;
  info ??= await Printing.info();
  if (info.canPrint != true) return PetReportPrintOutcome.unsupported;
  try {
    final printed = await Printing.layoutPdf(
      onLayout: (_) async => bytes,
      name: petReportFilename(pet),
    );
    if (!printed) return PetReportPrintOutcome.cancelled;
    return PetReportPrintOutcome.printed;
  } catch (_) {
    return PetReportPrintOutcome.error;
  }
}

enum PetReportPrintOutcome { printed, cancelled, unsupported, error }

/// PDF preview / save dialog when share and print are unavailable.
Future<void> nativePreviewPetReport({
  required Uint8List bytes,
  required Pet pet,
}) => Printing.layoutPdf(
  onLayout: (_) async => bytes,
  name: petReportFilename(pet),
);
