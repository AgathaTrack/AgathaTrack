import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/core/files/pdf_browser_user_agent.dart';
import 'package:pet_profile_app/core/files/pdf_download_user_agent.dart';
import 'package:pet_profile_app/features/experience/data/pet_profile/services/pet_report_service.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:printing/printing.dart';
import '../../screens/pet_care/compact/care_origin_navigation.dart';
import '../../screens/pet_care/compact/care_weight_entry_launch.dart';
import '../../screens/pet_care/contracts/care_scope_state.dart';
import 'pet_report_generation.dart';
import 'report_sections_dialog.dart';

class PetReportSessionBinding {
  const PetReportSessionBinding({
    required this.accountId,
    required this.sessionEpoch,
  });

  final String accountId;
  final int sessionEpoch;
}

/// Active export request, including chooser phase (#2979).
class PetReportExportRequest {
  const PetReportExportRequest({
    required this.binding,
    this.petId,
    this.progressOpen = false,
  });

  final PetReportSessionBinding binding;
  final String? petId;
  final bool progressOpen;

  PetReportExportRequest copyWith({String? petId, bool? progressOpen}) =>
      PetReportExportRequest(
        binding: binding,
        petId: petId ?? this.petId,
        progressOpen: progressOpen ?? this.progressOpen,
      );
}

class PetReportExportGuard extends Notifier<PetReportExportRequest?> {
  @override
  PetReportExportRequest? build() => null;

  bool tryStartChooser(PetReportSessionBinding binding) {
    if (state != null) return false;
    state = PetReportExportRequest(binding: binding);
    return true;
  }

  bool tryStartPet(PetReportSessionBinding binding, String petId) {
    if (state != null) return false;
    state = PetReportExportRequest(binding: binding, petId: petId);
    return true;
  }

  void bindPet(String petId) {
    final current = state;
    if (current == null) return;
    state = current.copyWith(petId: petId);
  }

  void setProgressOpen(bool open) {
    final current = state;
    if (current == null) return;
    state = current.copyWith(progressOpen: open);
  }

  void clear() => state = null;
}

final petReportExportGuardProvider =
    NotifierProvider<PetReportExportGuard, PetReportExportRequest?>(
      PetReportExportGuard.new,
    );

class PetReportExportController {
  PetReportExportController(this.ref);

  final WidgetRef ref;

  PetReportSessionBinding? _binding() {
    final accountId = ref.read(careScopeAccountIdProvider);
    final sessionEpoch = ref.read(careScopeSessionEpochProvider);
    if (accountId == null) return null;
    return PetReportSessionBinding(
      accountId: accountId,
      sessionEpoch: sessionEpoch,
    );
  }

  bool _sessionValid(PetReportSessionBinding binding) {
    final live = _binding();
    return live != null &&
        live.accountId == binding.accountId &&
        live.sessionEpoch == binding.sessionEpoch;
  }

  bool _canDownload(String petId, PetReportSessionBinding binding) =>
      _sessionValid(binding) &&
      ref
          .read(petDetailViewerContextProvider(petId))
          .can(PetDetailAction.downloadReport);

  Future<void> runForPet(
    BuildContext context, {
    required Pet pet,
    required bool preferShare,
    PetReportSessionBinding? binding,
    bool guardHeld = false,
  }) async {
    final session = binding ?? _binding();
    if (session == null) return;
    if (!_canDownload(pet.id, session)) return;
    if (!guardHeld &&
        !ref
            .read(petReportExportGuardProvider.notifier)
            .tryStartPet(session, pet.id)) {
      return;
    }
    try {
      await _run(context, pet: pet, preferShare: preferShare, binding: session);
    } finally {
      if (!guardHeld) {
        ref.read(petReportExportGuardProvider.notifier).clear();
      }
    }
  }

  Future<void> runWithPetChooser(
    BuildContext context, {
    required List<String> eligiblePetIds,
    required List<Pet> shellPets,
    required bool preferShare,
  }) async {
    final session = _binding();
    if (session == null) return;
    final pets = shellPets.where((p) => eligiblePetIds.contains(p.id)).toList();
    if (pets.isEmpty) return;
    if (!ref
        .read(petReportExportGuardProvider.notifier)
        .tryStartChooser(session)) {
      return;
    }

    Pet? chosen;
    try {
      await showPetPickerForReport(
        context,
        pets: pets,
        onSelected: (pet) => chosen = pet,
      );
      final pet = chosen;
      if (pet != null && _canDownload(pet.id, session)) {
        ref.read(petReportExportGuardProvider.notifier).bindPet(pet.id);
        captureCareOrigin(ref);
        await _run(
          context,
          pet: pet,
          preferShare: preferShare,
          binding: session,
        );
      }
    } finally {
      ref.read(petReportExportGuardProvider.notifier).clear();
    }
  }

  Future<void> _run(
    BuildContext context, {
    required Pet pet,
    required bool preferShare,
    required PetReportSessionBinding binding,
  }) async {
    final l = AppLocalizations.of(context)!;
    if (!context.mounted || !_canDownload(pet.id, binding)) return;

    var sections = const ReportSections();
    final result = await showDialog<ReportSections>(
      context: context,
      builder: (ctx) =>
          ReportSectionsDialog(sections: sections, l: l, petName: pet.name),
    );
    if (result == null || !context.mounted) return;
    if (!_canDownload(pet.id, binding)) return;

    _openProgress(context);
    Uint8List? bytes;
    try {
      bytes = await generatePetReportPdf(
        ref: ref,
        pet: pet,
        sections: result,
        l: l,
      );
    } catch (e) {
      _dismissProgress(context);
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.reportFailed(e.toString()))));
      }
      return;
    }

    _dismissProgress(context);
    if (!context.mounted || !_canDownload(pet.id, binding)) return;

    try {
      if (preferShare) {
        await _handoffShare(context, pet, bytes, l, binding);
      } else {
        await _handoffPrint(context, pet, bytes, l, binding);
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.reportFailed(e.toString()))));
      }
    }
  }

  void _openProgress(BuildContext context) {
    final guard = ref.read(petReportExportGuardProvider.notifier);
    if (ref.read(petReportExportGuardProvider)?.progressOpen == true) return;
    guard.setProgressOpen(true);
    unawaited(
      showDialog<void>(
        context: context,
        barrierDismissible: false,
        useRootNavigator: true,
        builder: (_) => const Center(child: CircularProgressIndicator()),
      ).whenComplete(() => guard.setProgressOpen(false)),
    );
  }

  void _dismissProgress(BuildContext context) {
    final active = ref.read(petReportExportGuardProvider);
    if (active?.progressOpen != true || !context.mounted) return;
    Navigator.of(context, rootNavigator: true).pop();
    ref.read(petReportExportGuardProvider.notifier).setProgressOpen(false);
  }

  Future<void> _handoffShare(
    BuildContext context,
    Pet pet,
    Uint8List bytes,
    AppLocalizations l,
    PetReportSessionBinding binding,
  ) async {
    if (!_canDownload(pet.id, binding)) return;
    if (kIsWeb) {
      await _showWebHandoffDialog(context, pet, bytes, l, binding);
      return;
    }
    PrintingInfo? info;
    try {
      info = await Printing.info();
    } catch (_) {}
    if (!_canDownload(pet.id, binding)) return;
    if (info?.canShare == true) {
      await sharePetReportPdf(bytes, pet);
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.reportGenerated)));
      }
      return;
    }
    await _previewOrDownloadFallback(context, pet, bytes, l, binding);
  }

  Future<void> _handoffPrint(
    BuildContext context,
    Pet pet,
    Uint8List bytes,
    AppLocalizations l,
    PetReportSessionBinding binding,
  ) async {
    if (!_canDownload(pet.id, binding)) return;
    PrintingInfo? info;
    try {
      info = await Printing.info();
    } catch (_) {}
    if (!_canDownload(pet.id, binding)) return;
    if (info?.canPrint == true) {
      final printed = await Printing.layoutPdf(
        onLayout: (_) async => bytes,
        name: petReportFilename(pet),
      );
      if (!printed) return;
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.reportGenerated)));
      }
      return;
    }
    await _previewOrDownloadFallback(context, pet, bytes, l, binding);
  }

  Future<void> _previewOrDownloadFallback(
    BuildContext context,
    Pet pet,
    Uint8List bytes,
    AppLocalizations l,
    PetReportSessionBinding binding,
  ) async {
    if (!_canDownload(pet.id, binding)) return;
    if (kIsWeb) {
      await _showWebHandoffDialog(context, pet, bytes, l, binding);
      return;
    }
    try {
      await sharePetReportPdf(bytes, pet);
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.reportGenerated)));
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.careDockReportHandoffFailed)));
      }
    }
  }

  bool _webOpensNewTab() {
    if (!kIsWeb) return false;
    return shouldOpenPdfInNewBrowserTab(browserUserAgent());
  }

  Future<void> _showWebHandoffDialog(
    BuildContext context,
    Pet pet,
    Uint8List bytes,
    AppLocalizations l,
    PetReportSessionBinding binding,
  ) async {
    if (!context.mounted) return;
    final openInTab = _webOpensNewTab();
    final actionLabel = openInTab
        ? l.careDockOpenPetReport
        : l.careDockDownloadPetReport;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(actionLabel),
        content: Text(l.careDockOpenPetReportBody(pet.name)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(l.cancel),
          ),
          FilledButton(
            onPressed: () async {
              if (!_canDownload(pet.id, binding)) {
                if (ctx.mounted) Navigator.pop(ctx);
                return;
              }
              try {
                await sharePetReportPdf(bytes, pet);
                if (ctx.mounted) Navigator.pop(ctx);
                if (context.mounted) {
                  ScaffoldMessenger.of(
                    context,
                  ).showSnackBar(SnackBar(content: Text(l.reportGenerated)));
                }
              } catch (_) {
                if (ctx.mounted) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    SnackBar(content: Text(l.careDockReportHandoffFailed)),
                  );
                }
              }
            },
            child: Text(actionLabel),
          ),
        ],
      ),
    );
  }
}
