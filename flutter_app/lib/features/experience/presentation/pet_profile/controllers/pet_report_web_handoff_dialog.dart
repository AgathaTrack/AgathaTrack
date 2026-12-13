import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/core/files/pdf_browser_user_agent.dart';
import 'package:pet_profile_app/core/files/pdf_download_user_agent.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../screens/pet_care/contracts/care_scope_state.dart';
import 'pet_report_export_session.dart';
import 'pet_report_generation.dart';
import 'pet_report_prepared_handoff.dart';

bool petReportWebOpensNewTab() =>
    shouldOpenPdfInNewBrowserTab(browserUserAgent());

String petReportWebActionLabel(AppLocalizations l) => petReportWebOpensNewTab()
    ? l.careDockOpenPetReport
    : l.careDockDownloadPetReport;

Future<void> showPetReportWebHandoffDialog(
  BuildContext context,
  WidgetRef ref, {
  required Pet pet,
  required Uint8List bytes,
  required PetReportSessionBinding binding,
}) async {
  final l = AppLocalizations.of(context)!;
  final actionLabel = petReportWebActionLabel(l);
  final handoff = PetReportPreparedHandoff(
    bytes: bytes,
    pet: pet,
    accountId: binding.accountId,
    sessionEpoch: binding.sessionEpoch,
  );
  ref.read(petReportPreparedHandoffProvider.notifier).store(handoff);

  await showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(actionLabel),
      content: Text(l.careDockOpenPetReportBody(pet.name)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l.cancel)),
        FilledButton(
          onPressed: () => _retryOpen(ctx, context, ref, handoff, l),
          child: Text(actionLabel),
        ),
      ],
    ),
  );

  ref.read(petReportPreparedHandoffProvider.notifier).clearIf(handoff);
}

Future<void> _retryOpen(
  BuildContext dialogContext,
  BuildContext hostContext,
  WidgetRef ref,
  PetReportPreparedHandoff handoff,
  AppLocalizations l,
) async {
  final liveAccount = ref.read(careScopeAccountIdProvider);
  final liveEpoch = ref.read(careScopeSessionEpochProvider);
  if (!handoff.sessionMatches(liveAccount, liveEpoch)) {
    if (dialogContext.mounted) Navigator.pop(dialogContext);
    return;
  }
  try {
    await sharePetReportPdf(handoff.bytes, handoff.pet);
    if (dialogContext.mounted) Navigator.pop(dialogContext);
    if (hostContext.mounted) {
      ScaffoldMessenger.of(
        hostContext,
      ).showSnackBar(SnackBar(content: Text(l.reportGenerated)));
    }
  } catch (_) {
    if (dialogContext.mounted) {
      ScaffoldMessenger.of(
        dialogContext,
      ).showSnackBar(SnackBar(content: Text(l.careDockReportHandoffFailed)));
    }
  }
}
