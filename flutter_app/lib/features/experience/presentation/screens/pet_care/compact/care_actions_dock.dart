import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../../l10n/app_localizations.dart';
import '../../../../../pet_profile/pet_profile.dart';
import '../../../pet_profile/controllers/pet_report_export_controller.dart';
import '../../../../../../core/widgets/pet_care_extended_fab_icons.dart';
import '../contracts/care_scope_contract.dart';
import 'care_compact_slots.dart';
import 'care_origin_navigation.dart';
import 'care_weight_entry_launch.dart';

/// Whether Add care applies to the pets [scope] covers.
bool canAddCareInScope(CareScope scope, List<Pet> allPets) {
  final pets = PetListController().guardianShellPets(allPets);
  return canAddCareForAny(
    scope.kind == CareScopeKind.pet && scope.petId != null
        ? pets.where((pet) => pet.id == scope.petId)
        : pets,
  );
}

/// Extended FAB for **Add care** on compact All care (replaces the dock bar).
class CareCompactAddCareFab extends ConsumerWidget {
  const CareCompactAddCareFab({super.key, required this.dock});

  final CareCompactDockContext dock;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final petsAsync = ref.watch(petListProvider);

    if (!canAddCareInScope(dock.scope, petsAsync.valueOrNull ?? const [])) {
      return const SizedBox.shrink();
    }

    return FloatingActionButton.extended(
      key: const Key('care_compact_add_care_fab'),
      onPressed: petsAsync.hasValue
          ? () => openNewCareFromCare(context, ref, scope: dock.scope)
          : null,
      icon: const PetCareAddCareFabIcon(),
      label: Text(l.careDockAddCare),
    );
  }
}

/// App-bar overflow for weight entry and pet reports (former dock expand panel).
class CareCompactMoreActionsButton extends ConsumerWidget {
  const CareCompactMoreActionsButton({super.key, required this.dock});

  final CareCompactDockContext dock;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final petsAsync = ref.watch(petListProvider);
    final allPets = petsAsync.valueOrNull ?? const <Pet>[];
    final shellPets = PetListController().guardianShellPets(allPets);
    final eligible = orderedCareEligiblePets(shellPets);
    final reportTargets = _reportEligiblePets(ref, dock.scope, eligible);
    final enabled = petsAsync.hasValue || reportTargets.isNotEmpty;

    return IconButton(
      key: const Key('care_dock_more_actions'),
      tooltip: l.careDockMoreActions,
      onPressed: enabled
          ? () => showCareCompactMoreActionsSheet(
              context,
              ref,
              dock: dock,
              shellPets: shellPets,
              reportPetIds: reportTargets,
            )
          : null,
      icon: const Icon(Icons.more_horiz),
    );
  }

  List<String> _reportEligiblePets(
    WidgetRef ref,
    CareScope scope,
    List<Pet> eligible,
  ) {
    bool canReport(String petId) => ref
        .watch(petDetailViewerContextProvider(petId))
        .can(PetDetailAction.downloadReport);

    if (scope.kind == CareScopeKind.pet && scope.petId != null) {
      return canReport(scope.petId!) ? [scope.petId!] : [];
    }
    return [
      for (final pet in eligible)
        if (canReport(pet.id)) pet.id,
    ];
  }
}

Future<void> showCareCompactMoreActionsSheet(
  BuildContext context,
  WidgetRef ref, {
  required CareCompactDockContext dock,
  required List<Pet> shellPets,
  required List<String> reportPetIds,
}) {
  final l = AppLocalizations.of(context)!;
  final scope = dock.scope;

  List<Pet> readShellPets() {
    final latest = ref.read(petListProvider).valueOrNull ?? const <Pet>[];
    return PetListController().guardianShellPets(latest);
  }

  final pageContext = context;
  return showModalBottomSheet<void>(
    context: pageContext,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (sheetContext) {
      void dismissSheet() => Navigator.pop(sheetContext);
      return SafeArea(
        child: _CareCompactMoreActionsSheet(
          pageContext: pageContext,
          dismissSheet: dismissSheet,
          scope: scope,
          shellPets: shellPets,
          readShellPets: readShellPets,
          reportPetIds: reportPetIds,
          onNewCare: () {
            dismissSheet();
            openNewCareFromCare(pageContext, ref, scope: scope);
          },
          title: l.careDockMoreActions,
          newCareLabel: l.careDockAddCare,
          recordWeightLabel: l.careDockRecordWeight,
          shareReportLabel: l.careDockSharePetReport,
          printReportLabel: l.careDockPrintPetReport,
        ),
      );
    },
  );
}

class _CareCompactMoreActionsSheet extends ConsumerWidget {
  const _CareCompactMoreActionsSheet({
    required this.pageContext,
    required this.dismissSheet,
    required this.scope,
    required this.shellPets,
    required this.readShellPets,
    required this.reportPetIds,
    required this.onNewCare,
    required this.title,
    required this.newCareLabel,
    required this.recordWeightLabel,
    required this.shareReportLabel,
    required this.printReportLabel,
  });

  final BuildContext pageContext;
  final VoidCallback dismissSheet;
  final CareScope scope;
  final List<Pet> shellPets;
  final List<Pet> Function() readShellPets;
  final List<String> reportPetIds;
  final VoidCallback onNewCare;
  final String title;
  final String newCareLabel;
  final String recordWeightLabel;
  final String shareReportLabel;
  final String printReportLabel;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return ListView(
      shrinkWrap: true,
      padding: const EdgeInsets.fromLTRB(8, 0, 8, 16),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 8, 0),
          child: Text(title, style: Theme.of(context).textTheme.titleMedium),
        ),
        if (canAddCareInScope(scope, shellPets))
          ListTile(
            leading: const Icon(Icons.medical_services_outlined),
            title: Text(newCareLabel),
            onTap: onNewCare,
          ),
        ListTile(
          key: const Key('care_dock_record_weight'),
          leading: const Icon(Icons.monitor_weight_outlined),
          title: Text(recordWeightLabel),
          onTap: () {
            dismissSheet();
            launchWeightEntryFromCare(
              pageContext,
              scope: scope,
              readShellPets: readShellPets,
            );
          },
        ),
        if (reportPetIds.isNotEmpty) ...[
          const Divider(),
          ListTile(
            key: const Key('care_dock_share_report'),
            leading: const Icon(Icons.picture_as_pdf_outlined),
            title: Text(shareReportLabel),
            onTap: () {
              dismissSheet();
              _launchReport(ref, pageContext, share: true);
            },
          ),
          ListTile(
            key: const Key('care_dock_print_report'),
            leading: const Icon(Icons.print_outlined),
            title: Text(printReportLabel),
            onTap: () {
              dismissSheet();
              _launchReport(ref, pageContext, share: false);
            },
          ),
        ],
      ],
    );
  }

  Future<void> _launchReport(
    WidgetRef ref,
    BuildContext context, {
    required bool share,
  }) async {
    final pets = shellPets;
    final controller = PetReportExportController(ref);
    if (scope.kind == CareScopeKind.pet && scope.petId != null) {
      final pet = pets.where((p) => p.id == scope.petId).firstOrNull;
      if (pet == null) return;
      await controller.runForPet(context, pet: pet, preferShare: share);
      return;
    }
    await controller.runWithPetChooser(
      context,
      eligiblePetIds: reportPetIds,
      shellPets: pets,
      preferShare: share,
    );
  }
}
