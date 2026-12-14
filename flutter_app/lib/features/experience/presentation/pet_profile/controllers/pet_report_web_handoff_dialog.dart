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

bool petReportMayHandoff(
  WidgetRef ref,
  Pet pet,
  PetReportSessionBinding binding,
) =>
    petReportSessionValid(ref, binding) &&
    ref
        .read(petDetailViewerContextProvider(pet.id))
        .can(PetDetailAction.downloadReport);

bool watchPetReportMayHandoff(
  WidgetRef ref,
  Pet pet,
  PetReportSessionBinding binding,
) {
  ref.watch(careScopeAccountIdProvider);
  ref.watch(careScopeSessionEpochProvider);
  final ctx = ref.watch(petDetailViewerContextProvider(pet.id));
  return petReportSessionValid(ref, binding) &&
      ctx.can(PetDetailAction.downloadReport);
}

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
    builder: (ctx) => _PetReportWebHandoffDialog(
      hostContext: context,
      dialogContext: ctx,
      pet: pet,
      binding: binding,
      handoff: handoff,
      actionLabel: actionLabel,
      l: l,
    ),
  );

  ref.read(petReportPreparedHandoffProvider.notifier).clearIf(handoff);
}

class _PetReportWebHandoffDialog extends ConsumerStatefulWidget {
  const _PetReportWebHandoffDialog({
    required this.hostContext,
    required this.dialogContext,
    required this.pet,
    required this.binding,
    required this.handoff,
    required this.actionLabel,
    required this.l,
  });

  final BuildContext hostContext;
  final BuildContext dialogContext;
  final Pet pet;
  final PetReportSessionBinding binding;
  final PetReportPreparedHandoff handoff;
  final String actionLabel;
  final AppLocalizations l;

  @override
  ConsumerState<_PetReportWebHandoffDialog> createState() =>
      _PetReportWebHandoffDialogState();
}

class _PetReportWebHandoffDialogState
    extends ConsumerState<_PetReportWebHandoffDialog> {
  bool _discardedHandoff = false;

  @override
  Widget build(BuildContext context) {
    final allowed = watchPetReportMayHandoff(
      ref,
      widget.pet,
      widget.binding,
    );
    if (!allowed && !_discardedHandoff) {
      _discardedHandoff = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        ref
            .read(petReportPreparedHandoffProvider.notifier)
            .clearIf(widget.handoff);
      });
    }
    return AlertDialog(
      title: Text(widget.actionLabel),
      content: Text(widget.l.careDockOpenPetReportBody(widget.pet.name)),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(widget.dialogContext),
          child: Text(widget.l.cancel),
        ),
        FilledButton(
          onPressed: allowed && !_discardedHandoff
              ? () => _retryOpen(
                  widget.dialogContext,
                  widget.hostContext,
                  ref,
                  widget.handoff,
                  widget.binding,
                  widget.l,
                )
              : null,
          child: Text(widget.actionLabel),
        ),
      ],
    );
  }
}

Future<void> _retryOpen(
  BuildContext dialogContext,
  BuildContext hostContext,
  WidgetRef ref,
  PetReportPreparedHandoff handoff,
  PetReportSessionBinding binding,
  AppLocalizations l,
) async {
  if (!petReportMayHandoff(ref, handoff.pet, binding)) {
    ref.read(petReportPreparedHandoffProvider.notifier).clearIf(handoff);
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
