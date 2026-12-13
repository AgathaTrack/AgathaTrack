import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/features/experience/data/pet_profile/services/pet_report_service.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:printing/printing.dart';

import '../../screens/pet_care/compact/care_weight_entry_launch.dart';
import 'pet_report_export_session.dart';
import 'pet_report_generation.dart';
import 'pet_report_native_handoff.dart';
import 'pet_report_web_handoff_dialog.dart';
import 'report_sections_dialog.dart';

export 'pet_report_export_session.dart';

/// Active export request, including chooser phase (#2979).
class PetReportExportRequest {
  const PetReportExportRequest({
    required this.binding,
    this.petId,
    this.progressOpen = false,
    this.progressTicket = 0,
  });

  final PetReportSessionBinding binding;
  final String? petId;
  final bool progressOpen;
  final int progressTicket;

  PetReportExportRequest copyWith({
    String? petId,
    bool? progressOpen,
    int? progressTicket,
  }) => PetReportExportRequest(
    binding: binding,
    petId: petId ?? this.petId,
    progressOpen: progressOpen ?? this.progressOpen,
    progressTicket: progressTicket ?? this.progressTicket,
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

  int markProgressOpen() {
    final current = state;
    if (current == null) return 0;
    final ticket = DateTime.now().microsecondsSinceEpoch;
    state = current.copyWith(progressOpen: true, progressTicket: ticket);
    return ticket;
  }

  void markProgressClosed(int ticket) {
    final current = state;
    if (current == null || current.progressTicket != ticket) return;
    state = current.copyWith(progressOpen: false);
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

  bool _canDownload(String petId, PetReportSessionBinding binding) =>
      petReportSessionValid(ref, binding) &&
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
    final session = binding ?? readPetReportSessionBinding(ref);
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
    final session = readPetReportSessionBinding(ref);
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

    final sections = ReportSections();
    final result = await showDialog<ReportSections>(
      context: context,
      builder: (ctx) =>
          ReportSectionsDialog(sections: sections, l: l, petName: pet.name),
    );
    if (result == null || !context.mounted) return;
    if (!_canDownload(pet.id, binding)) return;

    final progressTicket = _openProgress(context);
    Uint8List? bytes;
    try {
      bytes = await generatePetReportPdf(
        ref: ref,
        pet: pet,
        sections: result,
        l: l,
      );
    } catch (e) {
      _dismissProgress(context, progressTicket);
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.reportFailed(e.toString()))));
      }
      return;
    }

    _dismissProgress(context, progressTicket);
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

  int _openProgress(BuildContext context) {
    final guard = ref.read(petReportExportGuardProvider.notifier);
    if (ref.read(petReportExportGuardProvider)?.progressOpen == true) {
      return ref.read(petReportExportGuardProvider)!.progressTicket;
    }
    final ticket = guard.markProgressOpen();
    unawaited(
      showDialog<void>(
        context: context,
        barrierDismissible: false,
        useRootNavigator: true,
        builder: (_) => const Center(child: CircularProgressIndicator()),
      ).whenComplete(
        () => ref
            .read(petReportExportGuardProvider.notifier)
            .markProgressClosed(ticket),
      ),
    );
    return ticket;
  }

  void _dismissProgress(BuildContext context, int ticket) {
    final active = ref.read(petReportExportGuardProvider);
    if (active?.progressOpen != true || active?.progressTicket != ticket) {
      return;
    }
    if (context.mounted) {
      Navigator.of(context, rootNavigator: true).maybePop();
    }
    ref.read(petReportExportGuardProvider.notifier).markProgressClosed(ticket);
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
      await showPetReportWebHandoffDialog(
        context,
        ref,
        pet: pet,
        bytes: bytes,
        binding: binding,
      );
      return;
    }
    PrintingInfo? info;
    try {
      info = await Printing.info();
    } catch (_) {}
    if (!_canDownload(pet.id, binding)) return;

    final outcome = await nativeSharePetReport(
      bytes: bytes,
      pet: pet,
      printingInfo: info,
    );
    if (!_canDownload(pet.id, binding)) return;

    switch (outcome) {
      case PetReportShareOutcome.shared:
        if (context.mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text(l.reportGenerated)));
        }
      case PetReportShareOutcome.unsupported:
      case PetReportShareOutcome.failed:
        await _nativeFallback(context, pet, bytes, l, binding);
    }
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

    final outcome = await nativePrintPetReport(
      bytes: bytes,
      pet: pet,
      printingInfo: info,
    );
    if (!_canDownload(pet.id, binding)) return;

    switch (outcome) {
      case PetReportPrintOutcome.printed:
        if (context.mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text(l.reportGenerated)));
        }
      case PetReportPrintOutcome.cancelled:
        return;
      case PetReportPrintOutcome.unsupported:
      case PetReportPrintOutcome.error:
        await _nativeFallback(context, pet, bytes, l, binding);
    }
  }

  Future<void> _nativeFallback(
    BuildContext context,
    Pet pet,
    Uint8List bytes,
    AppLocalizations l,
    PetReportSessionBinding binding,
  ) async {
    if (!_canDownload(pet.id, binding)) return;
    if (kIsWeb) {
      await showPetReportWebHandoffDialog(
        context,
        ref,
        pet: pet,
        bytes: bytes,
        binding: binding,
      );
      return;
    }
    try {
      await nativePreviewPetReport(bytes: bytes, pet: pet);
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.reportGenerated)));
      }
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.careDockReportHandoffFailed)));
      }
    }
  }
}
