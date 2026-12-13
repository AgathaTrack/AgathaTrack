import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:printing/printing.dart';

import 'package:pet_profile_app/features/experience/data/pet_profile/services/pet_report_service.dart';

import '../../screens/pet_care/compact/care_weight_entry_launch.dart';
import 'pet_report_generation.dart';

/// Guards one in-flight pet report export (#2979).
class PetReportExportGuard extends Notifier<String?> {
  @override
  String? build() => null;

  bool tryStart(String petId) {
    if (state != null) return false;
    state = petId;
    return true;
  }

  void clear() => state = null;
}

final petReportExportGuardProvider =
    NotifierProvider<PetReportExportGuard, String?>(PetReportExportGuard.new);

class PetReportExportController {
  PetReportExportController(this.ref);

  final WidgetRef ref;

  Future<void> runForPet(
    BuildContext context, {
    required Pet pet,
    required bool preferShare,
  }) async {
    if (!_canDownload(pet.id)) return;
    if (!ref.read(petReportExportGuardProvider.notifier).tryStart(pet.id)) {
      return;
    }
    try {
      await _run(context, pet: pet, preferShare: preferShare);
    } finally {
      ref.read(petReportExportGuardProvider.notifier).clear();
    }
  }

  Future<void> runWithPetChooser(
    BuildContext context, {
    required List<String> eligiblePetIds,
    required List<Pet> shellPets,
    required bool preferShare,
  }) async {
    final pets = shellPets
        .where((p) => eligiblePetIds.contains(p.id))
        .toList();
    if (pets.isEmpty) return;

    await showPetPickerForWeight(
      context,
      pets: pets,
      onSelected: (pet) => runForPet(context, pet: pet, preferShare: preferShare),
    );
  }

  bool _canDownload(String petId) =>
      ref.read(petDetailViewerContextProvider(petId)).can(
        PetDetailAction.downloadReport,
      );

  Future<void> _run(
    BuildContext context, {
    required Pet pet,
    required bool preferShare,
  }) async {
    final l = AppLocalizations.of(context)!;
    if (!context.mounted) return;
  if (!_canDownload(pet.id)) return;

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
    if (!_canDownload(pet.id)) return;

    await _showProgress(context);
    Uint8List? bytes;
    try {
      bytes = await generatePetReportPdf(
        ref: ref,
        pet: pet,
        sections: result,
        l: l,
      );
    } catch (e) {
      await _dismissProgress(context);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(l.reportFailed(e.toString()))),
        );
      }
      return;
    }

    await _dismissProgress(context);
    if (!context.mounted || !_canDownload(pet.id)) return;

    if (preferShare) {
      await _handoffShare(context, pet, bytes, l);
    } else {
      await _handoffPrint(context, pet, bytes, l);
    }
  }

  Future<void> _handoffShare(
    BuildContext context,
    Pet pet,
    Uint8List bytes,
    AppLocalizations l,
  ) async {
    if (kIsWeb) {
      await _showWebOpenDialog(context, pet, bytes, l);
      return;
    }
    try {
      final info = await Printing.info();
      if (info.canShare) {
        await sharePetReportPdf(bytes, pet);
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(l.reportGenerated)),
          );
        }
        return;
      }
    } catch (_) {}
    await sharePetReportPdf(bytes, pet);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l.reportGenerated)),
      );
    }
  }

  Future<void> _handoffPrint(
    BuildContext context,
    Pet pet,
    Uint8List bytes,
    AppLocalizations l,
  ) async {
    try {
      final info = await Printing.info();
      if (info.canPrint) {
        final printed = await Printing.layoutPdf(
          onLayout: (_) async => bytes,
          name: petReportFilename(pet),
        );
        if (!printed && context.mounted) {
          return;
        }
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(l.reportGenerated)),
          );
        }
        return;
      }
    } catch (_) {}
    await _handoffShare(context, pet, bytes, l);
  }

  Future<void> _showWebOpenDialog(
    BuildContext context,
    Pet pet,
    Uint8List bytes,
    AppLocalizations l,
  ) async {
    if (!context.mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.careDockOpenPetReport),
        content: Text(l.careDockOpenPetReportBody(pet.name)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(l.cancel),
          ),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              if (!_canDownload(pet.id)) return;
              await sharePetReportPdf(bytes, pet);
            },
            child: Text(l.careDockOpenPetReport),
          ),
        ],
      ),
    );
  }

  Future<void> _showProgress(BuildContext context) {
    return showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const Center(child: CircularProgressIndicator()),
    );
  }

  Future<void> _dismissProgress(BuildContext context) async {
    if (!context.mounted) return;
    final nav = Navigator.of(context, rootNavigator: true);
    if (nav.canPop()) nav.pop();
  }
}

/// Sections picker shared by profile export and the Care dock.
class ReportSectionsDialog extends StatefulWidget {
  const ReportSectionsDialog({
    super.key,
    required this.sections,
    required this.l,
    this.petName,
    this.showFosterHistory = false,
  });

  final ReportSections sections;
  final AppLocalizations l;
  final String? petName;
  final bool showFosterHistory;

  @override
  State<ReportSectionsDialog> createState() => _ReportSectionsDialogState();
}

class _ReportSectionsDialogState extends State<ReportSectionsDialog> {
  late bool petProfile;
  late bool weightTracking;
  late bool healthEvents;
  late bool healthIssues;
  late bool familyEvents;
  late bool fosterHistory;
  late bool notifications;
  late bool sharing;
  late bool includeFullLog;

  @override
  void initState() {
    super.initState();
    petProfile = widget.sections.petProfile;
    weightTracking = widget.sections.weightTracking;
    healthEvents = widget.sections.healthEvents;
    healthIssues = widget.sections.healthIssues;
    familyEvents = widget.sections.familyEvents;
    fosterHistory = widget.sections.fosterHistory;
    notifications = widget.sections.notifications;
    sharing = widget.sections.sharing;
    includeFullLog = widget.sections.includeFullLog;
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.l;
    final title = widget.petName == null
        ? l.downloadPetReport
        : l.careDockReportSectionsTitle(widget.petName!);
    return AlertDialog(
      title: Text(title),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CheckboxListTile(
              title: Text(l.petProfile),
              value: petProfile,
              onChanged: (v) => setState(() => petProfile = v ?? true),
            ),
            CheckboxListTile(
              title: Text(l.weightTracking),
              value: weightTracking,
              onChanged: (v) => setState(() => weightTracking = v ?? false),
            ),
            CheckboxListTile(
              title: Text(l.healthEvents),
              value: healthEvents,
              onChanged: (v) => setState(() => healthEvents = v ?? false),
            ),
            if (healthEvents)
              Padding(
                padding: const EdgeInsets.only(left: 32),
                child: CheckboxListTile(
                  title: Text(l.includeFullLog),
                  value: includeFullLog,
                  onChanged: (v) => setState(() => includeFullLog = v ?? false),
                ),
              ),
            CheckboxListTile(
              title: Text(l.healthIssues),
              value: healthIssues,
              onChanged: (v) => setState(() => healthIssues = v ?? false),
            ),
            CheckboxListTile(
              title: Text(l.familyEvents),
              value: familyEvents,
              onChanged: (v) => setState(() => familyEvents = v ?? false),
            ),
            if (widget.showFosterHistory)
              CheckboxListTile(
                title: Text(l.fosterHistory),
                value: fosterHistory,
                onChanged: (v) => setState(() => fosterHistory = v ?? false),
              ),
            CheckboxListTile(
              title: Text(l.notifications),
              value: notifications,
              onChanged: (v) => setState(() => notifications = v ?? false),
            ),
            CheckboxListTile(
              title: Text(l.sharing),
              value: sharing,
              onChanged: (v) => setState(() => sharing = v ?? false),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l.cancel),
        ),
        FilledButton(
          onPressed: () {
            Navigator.of(context).pop(
              ReportSections(
                petProfile: petProfile,
                weightTracking: weightTracking,
                healthEvents: healthEvents,
                healthIssues: healthIssues,
                familyEvents: familyEvents,
                fosterHistory: fosterHistory,
                notifications: notifications,
                sharing: sharing,
                includeFullLog: includeFullLog,
              ),
            );
          },
          child: Text(l.downloadPetReport),
        ),
      ],
    );
  }
}