import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../../core/router/shell_return_navigation.dart';
import '../../../../../../core/theme/app_color_tokens.dart';
import '../../../../../../core/widgets/pet_care_dashboard_section_header.dart';
import '../../../../../../l10n/app_localizations.dart';
import '../../../../../pet_profile/pet_profile.dart';
import '../contracts/care_attention_contract.dart';
import '../contracts/care_attention_providers.dart';
import '../contracts/care_scope_contract.dart';
import '../contracts/care_scope_state.dart';
import 'care_compact_attention_summary.dart';
import 'care_compact_filter_controls.dart';
import 'care_compact_pet_picker.dart';
import 'care_compact_pet_query_sync.dart';
import 'care_compact_pet_rail.dart';
import 'care_compact_seam.dart';
import 'care_compact_summary_filter_row.dart';

/// Compact Care pet selector and household summary (#2978, 02B).
class CareCompactSelector extends ConsumerStatefulWidget {
  const CareCompactSelector({super.key, required this.seam});

  final CareCompactSeamContext seam;

  @override
  ConsumerState<CareCompactSelector> createState() =>
      _CareCompactSelectorState();
}

class _CareCompactSelectorState extends ConsumerState<CareCompactSelector>
    with AutomaticKeepAliveClientMixin {
  final ScrollController _railScroll = ScrollController();
  final Map<String, FocusNode> _petFocusNodes = {};
  int _keyboardFocusIndex = 0;

  @override
  bool get wantKeepAlive => true;

  FocusNode _focusForPet(String petId) =>
      _petFocusNodes.putIfAbsent(petId, FocusNode.new);

  void _focusPetAt(int index) {
    if (index < 0 || index >= widget.seam.eligiblePets.length) return;
    _focusForPet(widget.seam.eligiblePets[index].id).requestFocus();
  }

  @override
  void dispose() {
    for (final node in _petFocusNodes.values) {
      node.dispose();
    }
    _railScroll.dispose();
    super.dispose();
  }

  void _applyRailSelection(Set<String> selectedPetIds) {
    final next = careScopeForRailSelection(selectedPetIds);
    ref.read(careScopeControllerProvider.notifier).select(next);
    syncCareCompactPetQuery(context, ref, next);
  }

  void _togglePet(String petId) {
    final index = widget.seam.eligiblePets.indexWhere((p) => p.id == petId);
    if (index < 0) return;
    final selected = careCompactRailSelectedPetIds(widget.seam.scope);
    final next = Set<String>.from(selected);
    if (next.contains(petId)) {
      next.remove(petId);
    } else {
      next.add(petId);
    }
    if (index != _keyboardFocusIndex) {
      setState(() => _keyboardFocusIndex = index);
    }
    _applyRailSelection(next);
  }

  void _moveKeyboardFocus(int index) {
    if (index < 0 || index >= widget.seam.eligiblePets.length) return;
    setState(() => _keyboardFocusIndex = index);
    WidgetsBinding.instance.addPostFrameCallback((_) => _focusPetAt(index));
  }

  void _scrollRailToIndex(int index, double scrollStep) {
    if (!_railScroll.hasClients) return;
    final position = _railScroll.position;
    final target = (index * scrollStep).clamp(
      position.minScrollExtent,
      position.maxScrollExtent,
    );
    _railScroll.jumpTo(target);
  }

  void _openProfile(String petId) {
    openPetDetail(context, petId);
  }

  String _summaryLine(
    AppLocalizations l,
    CareAttentionSnapshot snapshot,
    CareScope scope,
  ) {
    switch (snapshot) {
      case CareAttentionLoading():
        return l.careCompactSummaryLoading;
      case CareAttentionUnavailable():
        return l.careStatusUnavailable;
      case CareAttentionResolved(
        :final household,
        :final petStatus,
        :final petAttention,
      ):
        if (scope.kind == CareScopeKind.all) {
          return careCompactHouseholdSummaryLine(l, household);
        }
        final id = scope.petId!;
        final status = petStatus[id] ?? CarePetStatus.unavailable;
        final units = petAttention[id] ?? CareAttentionUnits.none;
        final statusLabel = careCompactPetStatusLabel(
          l,
          status: status,
          units: units,
        );
        return careCompactSelectedPetSummaryLine(
          l,
          status: status,
          units: units,
          statusLabel: statusLabel,
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final l = AppLocalizations.of(context)!;
    final seam = widget.seam;
    final scope = seam.scope;
    final attention = ref.watch(careAttentionSnapshotProvider);
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final tileWidth = petCareDashboardPetCardWidth(viewportWidth);
    final peekWidth = careCompactAddPetPeekWidth(viewportWidth);
    final railHeight = PetTileDimensions.heightFor(context);
    final railSelected = careCompactRailSelectedPetIds(scope);
    final profilePetId = scope.kind == CareScopeKind.pet ? scope.petId : null;
    final summary = _summaryLine(l, attention, scope);
    final showPicker = seam.eligiblePets.isNotEmpty;
    // Sharing the picker's row keeps the first overdue row above Add care.
    final filterBesidePicker =
        showPicker && !CareCompactSummaryFilterRow.stacksFilter(context);

    return Semantics(
      identifier: 'care_compact_selector',
      container: true,
      child: ColoredBox(
        color: AppColorTokens.operationsDeskCanvas,
        child: Padding(
          key: const Key('care_compact_selector'),
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (showPicker) ...[
                Row(
                  children: [
                    Expanded(
                      child: Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: CareCompactPetPicker(
                          pets: seam.eligiblePets,
                          selectedIds: railSelected,
                          onTogglePet: _togglePet,
                          onClear: () => _applyRailSelection(const {}),
                        ),
                      ),
                    ),
                    if (filterBesidePicker) ...[
                      const SizedBox(width: 8),
                      CareCompactFilterTrigger(
                        activeCount: seam.filter.activeCount,
                        onOpen: seam.filter.open,
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 8),
              ],
              CareCompactPinnedPetRail(
                height: railHeight,
                tileWidth: tileWidth,
                peekWidth: peekWidth,
                scrollStep: tileWidth + 12,
                scrollController: _railScroll,
                cacheExtent: tileWidth * seam.eligiblePets.length * 2,
                itemCount: seam.eligiblePets.length,
                itemBuilder: (context, index) => _petRailTile(
                  context,
                  l: l,
                  seam: seam,
                  attention: attention,
                  index: index,
                  tileWidth: tileWidth,
                  railHeight: railHeight,
                  railSelected: railSelected,
                ),
              ),
              const SizedBox(height: 8),
              CareCompactSummaryFilterRow(
                summary: summary,
                filterActiveCount: seam.filter.activeCount,
                onOpenFilter: seam.filter.open,
                showFilter: !filterBesidePicker,
              ),
              if (profilePetId != null) ...[
                const SizedBox(height: 8),
                Align(
                  alignment: Alignment.centerLeft,
                  child: Semantics(
                    identifier: 'care_compact_view_profile',
                    button: true,
                    label: l.careCompactViewProfile,
                    child: TextButton(
                      key: const Key('care_compact_view_profile'),
                      onPressed: () => _openProfile(profilePetId),
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      child: Text(l.careCompactViewProfile),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _petRailTile(
    BuildContext context, {
    required AppLocalizations l,
    required CareCompactSeamContext seam,
    required CareAttentionSnapshot attention,
    required int index,
    required double tileWidth,
    required double railHeight,
    required Set<String> railSelected,
  }) {
    final pet = seam.eligiblePets[index];
    final isSelected = railSelected.contains(pet.id);
    final status = switch (attention) {
      CareAttentionResolved(:final petStatus) =>
        petStatus[pet.id] ?? CarePetStatus.unavailable,
      CareAttentionLoading() => CarePetStatus.loading,
      CareAttentionUnavailable() => CarePetStatus.unavailable,
    };
    final units = switch (attention) {
      CareAttentionResolved(:final petAttention) =>
        petAttention[pet.id] ?? CareAttentionUnits.none,
      _ => CareAttentionUnits.none,
    };
    final statusLine = _statusLineFor(l: l, status: status, units: units);
    final semanticsLabel = '${pet.name}, ${statusLine.label}';
    final scrollStep = tileWidth + 12;
    final itemCount = seam.eligiblePets.length;
    return CallbackShortcuts(
      bindings: <ShortcutActivator, VoidCallback>{
        const SingleActivator(LogicalKeyboardKey.arrowRight): () {
          if (index + 1 < itemCount) {
            _scrollRailToIndex(index + 1, scrollStep);
            _moveKeyboardFocus(index + 1);
          }
        },
        const SingleActivator(LogicalKeyboardKey.arrowLeft): () {
          if (index > 0) {
            _scrollRailToIndex(index - 1, scrollStep);
            _moveKeyboardFocus(index - 1);
          }
        },
        const SingleActivator(LogicalKeyboardKey.home): () {
          _scrollRailToIndex(0, scrollStep);
          _moveKeyboardFocus(0);
        },
        const SingleActivator(LogicalKeyboardKey.end): () {
          final last = itemCount - 1;
          _scrollRailToIndex(last, scrollStep);
          _moveKeyboardFocus(last);
        },
        const SingleActivator(LogicalKeyboardKey.space): () =>
            _togglePet(pet.id),
        const SingleActivator(LogicalKeyboardKey.enter): () =>
            _togglePet(pet.id),
      },
      child: Focus(
        focusNode: _focusForPet(pet.id),
        onFocusChange: (focused) {
          if (focused) {
            _scrollRailToIndex(index, scrollStep);
            if (_keyboardFocusIndex != index) {
              setState(() => _keyboardFocusIndex = index);
            }
          }
        },
        child: UnifiedPetTile(
          key: Key('care_compact_selector_pet_${pet.id}'),
          pet: pet,
          width: tileWidth,
          height: railHeight,
          selected: isSelected,
          statusLine: statusLine,
          photoPlaceholder: CareCompactPetPortrait(pet: pet),
          semanticsLabel: semanticsLabel,
          onTap: () => _togglePet(pet.id),
        ),
      ),
    );
  }
}

PetTileStatusLineData _statusLineFor({
  required AppLocalizations l,
  required CarePetStatus status,
  required CareAttentionUnits units,
}) {
  final label = careCompactPetStatusLabel(l, status: status, units: units);
  switch (status) {
    case CarePetStatus.loading:
      return PetTileStatusLineData(label: label, showCareStyling: true);
    case CarePetStatus.unavailable:
      return PetTileStatusLineData(
        label: label,
        icon: Icons.cloud_off_outlined,
        showCareStyling: true,
      );
    case CarePetStatus.overdue:
      return PetTileStatusLineData(
        label: label,
        icon: Icons.schedule_outlined,
        color: AppColorTokens.statusDangerOnTint,
        showCareStyling: true,
      );
    case CarePetStatus.dueToday:
      return PetTileStatusLineData(
        label: label,
        icon: Icons.today_outlined,
        color: AppColorTokens.petCarePrimary,
        showCareStyling: true,
      );
    case CarePetStatus.upToDate:
      return PetTileStatusLineData(
        label: label,
        icon: Icons.check_circle_outline,
        color: AppColorTokens.success,
        showCareStyling: true,
      );
    case CarePetStatus.pausedOnly:
      return PetTileStatusLineData(
        label: label,
        icon: Icons.pause_circle_outline,
        showCareStyling: true,
      );
    case CarePetStatus.noCarePlanned:
      return PetTileStatusLineData(
        label: label,
        icon: Icons.event_busy_outlined,
        showCareStyling: true,
      );
  }
}
