import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/features/experience/data/pet_profile/services/pet_report_service.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'pet_report_export_controller.dart';
import 'pet_report_generation.dart';

class DownloadReportController {
  DownloadReportController(this.ref);

  final WidgetRef ref;

  Future<void> onDownloadReport(BuildContext context, Pet pet) async {
    final l = AppLocalizations.of(context)!;
    var sections = const ReportSections();
    final result = await showDialog<ReportSections>(
      context: context,
      builder: (ctx) => ReportSectionsDialog(
        sections: sections,
        l: l,
        petName: pet.name,
      ),
    );

    if (result == null || !context.mounted) return;

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => const Center(child: CircularProgressIndicator()),
    );

    try {
      final pdfBytes = await generatePetReportPdf(
        ref: ref,
        pet: pet,
        sections: result,
        l: l,
      );

      if (context.mounted) {
        Navigator.of(context).pop();
      }

      await sharePetReportPdf(pdfBytes, pet);

      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.reportGenerated)));
      }
    } catch (e) {
      if (context.mounted) {
        Navigator.of(context).pop();
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.reportFailed(e.toString()))));
      }
    }
  }
}