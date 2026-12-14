import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../../l10n/app_localizations.dart';
import '../../../../../pet_profile/pet_profile.dart';
import '../../../pet_profile/controllers/pet_report_export_controller.dart';
import '../contracts/care_scope_contract.dart';
import 'care_compact_slots.dart';
import 'care_origin_navigation.dart';
import 'care_weight_entry_launch.dart';

/// Compact Care actions dock (02D, #2979).
class CareActionsDock extends ConsumerStatefulWidget {
  const CareActionsDock({super.key, required this.dock});

  final CareCompactDockContext dock;

  @override
  ConsumerState<CareActionsDock> createState() => _CareActionsDockState();
}

class _CareActionsDockState extends ConsumerState<CareActionsDock> {
  bool _expanded = false;
  final _openerFocus = FocusNode();

  @override
  void dispose() {
    _openerFocus.dispose();
    super.dispose();
  }

  void _setExpanded(bool value) {
    setState(() => _expanded = value);
    if (!value) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _openerFocus.requestFocus();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final petsAsync = ref.watch(petListProvider);
    final allPets = petsAsync.valueOrNull ?? const <Pet>[];
    final shellPets = PetListController().guardianShellPets(allPets);
    final eligible = orderedCareEligiblePets(shellPets);
    final scope = widget.dock.scope;
    final scopeLabel = _scopeLabel(l, scope, eligible);

    final reportTargets = _reportEligiblePets(ref, scope, eligible);
    final showReports = reportTargets.isNotEmpty;

    return PopScope(
      canPop: !_expanded,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _expanded) _setExpanded(false);
      },
      child: Material(
        elevation: _expanded ? 4 : 0,
        color: Theme.of(context).colorScheme.surfaceContainerLow,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_expanded)
              _CareActionsDockExpanded(
                scope: scope,
                shellPets: shellPets,
                readShellPets: () {
                  final latest =
                      ref.read(petListProvider).valueOrNull ?? const <Pet>[];
                  return PetListController().guardianShellPets(latest);
                },
                reportPetIds: reportTargets,
                onClose: () => _setExpanded(false),
                onNewCare: () => _openNewCare(),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      scopeLabel,
                      style: Theme.of(context).textTheme.titleSmall,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton(
                    key: const Key('care_dock_new_care'),
                    onPressed: petsAsync.hasValue ? _openNewCare : null,
                    child: Text(l.careDockNewCare),
                  ),
                  const SizedBox(width: 4),
                  IconButton(
                    key: const Key('care_dock_expand'),
                    tooltip: _expanded
                        ? l.careDockCollapseActions
                        : l.careDockExpandActions,
                    focusNode: _openerFocus,
                    onPressed: showReports || petsAsync.hasValue
                        ? () => _setExpanded(!_expanded)
                        : null,
                    icon: Icon(
                      _expanded ? Icons.expand_more : Icons.expand_less,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _openNewCare() {
    openNewCareFromCare(context, ref, scope: widget.dock.scope);
    _setExpanded(false);
  }

  String _scopeLabel(AppLocalizations l, CareScope scope, List<Pet> eligible) {
    if (scope.kind == CareScopeKind.pet && scope.petId != null) {
      final pet = eligible.where((p) => p.id == scope.petId).firstOrNull;
      return pet?.name ?? l.careDockScopeAll;
    }
    if (scope.listFilter.length == 1) {
      final id = scope.listFilter.first;
      final pet = eligible.where((p) => p.id == id).firstOrNull;
      if (pet != null) return l.careDockScopeFiltered(pet.name);
    }
    return l.careDockScopeAll;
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

class _CareActionsDockExpanded extends ConsumerWidget {
  const _CareActionsDockExpanded({
    required this.scope,
    required this.shellPets,
    required this.readShellPets,
    required this.reportPetIds,
    required this.onClose,
    required this.onNewCare,
  });

  final CareScope scope;
  final List<Pet> shellPets;
  final List<Pet> Function() readShellPets;
  final List<String> reportPetIds;
  final VoidCallback onClose;
  final VoidCallback onNewCare;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);

    return ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * 0.45,
      ),
      child: Scrollbar(
        child: ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.fromLTRB(8, 12, 8, 0),
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    l.careDockMoreActions,
                    style: theme.textTheme.titleMedium,
                  ),
                ),
                IconButton(
                  key: const Key('care_dock_close'),
                  tooltip: l.close,
                  onPressed: onClose,
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            ListTile(
              leading: const Icon(Icons.medical_services_outlined),
              title: Text(l.careDockNewCare),
              onTap: onNewCare,
            ),
            ListTile(
              key: const Key('care_dock_record_weight'),
              leading: const Icon(Icons.monitor_weight_outlined),
              title: Text(l.careDockRecordWeight),
              onTap: () {
                launchWeightEntryFromCare(
                  context,
                  scope: scope,
                  readShellPets: readShellPets,
                );
                onClose();
              },
            ),
            if (reportPetIds.isNotEmpty) ...[
              const Divider(),
              ListTile(
                key: const Key('care_dock_share_report'),
                leading: const Icon(Icons.picture_as_pdf_outlined),
                title: Text(l.careDockSharePetReport),
                onTap: () => _launchReport(ref, context, share: true),
              ),
              ListTile(
                key: const Key('care_dock_print_report'),
                leading: const Icon(Icons.print_outlined),
                title: Text(l.careDockPrintPetReport),
                onTap: () => _launchReport(ref, context, share: false),
              ),
            ],
          ],
        ),
      ),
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
      onClose();
      return;
    }
    await controller.runWithPetChooser(
      context,
      eligiblePetIds: reportPetIds,
      shellPets: pets,
      preferShare: share,
    );
    onClose();
  }
}
