import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/widgets/collection_filter/collection_filter.dart';

import '../../../../../../core/theme/app_color_tokens.dart';
import '../../../../../../l10n/app_localizations.dart';
import '../../../../../care_item/care_item.dart';
import '../../../../../health_tracking/health_tracking.dart';
import '../../../../../pet_care/pet_care.dart';
import '../../../../../pet_profile/pet_profile.dart';
import '../care_list/global_events_lifecycle_sections.dart';
import '../care_list/global_events_pet_query.dart';
import '../care_list/global_events_retry_view.dart';
import '../contracts/care_scope_contract.dart';
import '../contracts/care_scope_state.dart';
import '../pet_care_due_events_screen.dart';
import '../care_compact_profile_return.dart';
import 'care_compact_filter_controls.dart';
import 'care_compact_filters.dart';
import 'care_compact_list_state.dart';
import 'care_compact_pet_query_sync.dart';
import 'care_compact_slots.dart';
import 'care_compact_state_views.dart';

/// Compact Care list (#2976, 02A): the All care list below 600 px with the
/// Care-first flag on. Scope comes from `careScopeControllerProvider` (01A);
/// list filters from [careCompactListFiltersProvider]. Selector and contextual
/// slots mount from [careCompactSlotsProvider].
class CareCompactList extends ConsumerStatefulWidget {
  const CareCompactList({super.key, required this.shellPets});

  /// Guardian-shell pets, as loaded by `PetCareDueEventsScreen`.
  final List<Pet> shellPets;

  @override
  ConsumerState<CareCompactList> createState() => _CareCompactListState();
}

class _CareCompactListState extends ConsumerState<CareCompactList> {
  late final ScrollController _scrollController = ScrollController()
    ..addListener(_trackScrollOffset);

  CareScopeController get _scopeController =>
      ref.read(careScopeControllerProvider.notifier);

  void _trackScrollOffset() {
    if (!_scrollController.hasClients) return;
    ref
        .read(careCompactScrollOffsetLiveProvider.notifier)
        .update(_scrollController.offset);
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  void _afterFrame(void Function() action) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) action();
    });
  }

  void _scheduleScrollRestore() {
    final target = ref.read(careCompactScrollRestorePrimeProvider);
    if (target == null) return;
    ref.read(careCompactScrollRestorePrimeProvider.notifier).clear();
    _afterFrame(() {
      if (!_scrollController.hasClients) return;
      final max = _scrollController.position.maxScrollExtent;
      _scrollController.jumpTo(target.clamp(0, max));
    });
  }

  /// The route entry this list is mounted in: the Care page's Navigator
  /// route. A remount (resize across 600 px) keeps it; navigating to Care
  /// again creates a new one. See [CareCompactLinkEntries].
  Object get _routeEntry => ModalRoute.of(context) ?? this;

  /// Resolves the scope for this frame. A `?pet=` value (or none) not yet
  /// resolved in this route entry is resolved against the eligible pets and
  /// written to the controller after the frame. A value already resolved in it, by this
  /// widget or an earlier mount, keeps the held scope, so later list-filter and
  /// selector changes survive a remount and a return from a pushed profile.
  CareScope _resolveScope(List<Pet> eligible) {
    final held = ref.watch(careScopeControllerProvider).scope;
    final entries = ref.watch(careCompactLinkEntriesProvider);
    final entry = _routeEntry;
    final eligibleIds = [for (final pet in eligible) pet.id];
    final uri = GoRouterState.of(context).uri;
    final raw = uri.queryParameters[GlobalEventsPetQuery.queryParam] ?? '';

    final linkPrime = peekCompactCareLinkPrime(ref, context);
    if (linkPrime != null) {
      _afterFrame(() => applyCompactCareLinkPrime(ref, entry, linkPrime));
      final restoredScope = held ?? const CareScope.all();
      _scheduleScrollRestore();
      return _reconcile(restoredScope, eligibleIds);
    }

    var scope = held;
    if (entries.consumedIn(entry) != raw) {
      // A new route entry, or a new `?pet=` value in this one. With no query
      // this is a fresh launch on All (#2974); the held scope survives only
      // inside its route entry, e.g. Back from a pushed profile.
      entries.consume(entry, raw);
      final outcome = resolveCareScopeLink(
        requestedIds: careScopeRequestedPetIds(uri),
        eligiblePetIds: eligibleIds,
        eligibleLoaded: true,
        localScope: held,
      );
      final resolved = outcome.scope!;
      scope = outcome.seededListFilter.isNotEmpty
          ? CareScope.all(listFilter: outcome.seededListFilter)
          : resolved;
      _afterFrame(() => _scopeController.enterFromLink(outcome));
    }
    scope ??= const CareScope.all();
    return _reconcile(scope, eligibleIds);
  }

  /// Drops a pet that is no longer eligible, and inaccessible list-filter IDs,
  /// from [scope]; writes the result to the controller after the frame.
  CareScope _reconcile(CareScope scope, List<String> eligibleIds) {
    final reconciled = reconcileCareScope(
      scope: scope,
      eligiblePetIds: eligibleIds,
      eligibleLoaded: true,
    );
    if (reconciled != scope) {
      _afterFrame(
        () => _scopeController.reconcile(
          eligiblePetIds: eligibleIds,
          eligibleLoaded: true,
        ),
      );
    }
    return reconciled;
  }

  void _applySelections(CollectionFilterSelections selections) {
    final scope =
        ref.read(careScopeControllerProvider).scope ?? const CareScope.all();
    final change = careCompactFilterChange(
      selections: selections,
      current: ref.read(careCompactListFiltersProvider),
      scope: scope,
    );
    ref.read(careCompactListFiltersProvider.notifier).set(change.listFilters);
    final petIds = change.petIds;
    if (petIds == null) return;
    final unchanged =
        petIds.length == scope.listFilter.length &&
        petIds.containsAll(scope.listFilter);
    if (unchanged) return;
    if (petIds.isEmpty) {
      _clearLinkedSelection();
    } else {
      final changeEvent = _scopeController.setListFilter(petIds);
      if (changeEvent != null) {
        syncCareCompactPetQuery(context, ref, changeEvent.to);
      }
    }
  }

  /// Clears non-pet list filters; pet-list selection stays on the rail/sheet.
  void _clearNonPetFilters() {
    ref.read(careCompactListFiltersProvider.notifier).reset();
  }

  /// Clears every list filter and keeps the scope.
  void _clearFilters() {
    _clearNonPetFilters();
    final scope = ref.read(careScopeControllerProvider).scope;
    if (scope == null || scope.kind == CareScopeKind.all) {
      _clearLinkedSelection();
    }
  }

  /// Clears the pet-list selection and the `?pet=` link that seeded it, so it
  /// is not reapplied.
  void _clearLinkedSelection() {
    _scopeController.clearLinkedListFilter();
    final uri = GoRouterState.of(context).uri;
    final params = Map<String, String>.from(uri.queryParameters);
    if (params.remove(GlobalEventsPetQuery.queryParam) == null) return;
    // Same route entry (the page key ignores the query): the next build sees
    // no `?pet=` as already consumed and keeps the cleared scope.
    ref.read(careCompactLinkEntriesProvider).consume(_routeEntry, '');
    context.go(
      Uri(
        path: uri.path,
        queryParameters: params.isEmpty ? null : params,
      ).toString(),
    );
  }

  Future<void> _refresh() async {
    await ref.read(healthEntriesNotifierProvider.notifier).refresh();
    ref.invalidate(guardianGlobalEventHistoriesProvider);
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final slots = ref.watch(careCompactSlotsProvider);
    final eligible = orderedCareEligiblePets(widget.shellPets);

    if (eligible.isEmpty) {
      // The loaded pet set is empty: a held pet or list filter is stale.
      final held = ref.watch(careScopeControllerProvider).scope;
      if (held != null) _reconcile(held, const []);
      final onAddPet = slots.onAddPet;
      return SingleChildScrollView(
        key: const Key('care_compact_scroll'),
        controller: _scrollController,
        child: CareCompactNoPetsView(
          onAddPet: onAddPet == null ? null : () => onAddPet(context),
        ),
      );
    }

    final scope = _resolveScope(eligible);
    scheduleClearStaleCompactCareLinkPrime(ref, context);
    final listFilters = ref.watch(careCompactListFiltersProvider);
    final dimensions = careCompactFilterDimensions(
      l: l,
      scope: scope,
      eligiblePets: eligible,
    );
    final selections = careCompactSelections(listFilters, scope);
    final chips = careCompactRemovableChips(
      dimensions: dimensions,
      selections: selections,
    );
    final filterChoiceCount = CollectionFilterController.activeChoiceCount(
      selections,
    );
    final listFilteringActive = careCompactListFilteringActive(
      dimensions: dimensions,
      selections: selections,
      scope: scope,
      eligiblePets: eligible,
    );
    final seam = CareCompactSeamContext(
      scope: scope,
      eligiblePets: eligible,
      filter: CareCompactFilterHandle(
        activeCount: filterChoiceCount,
        activeLabels: [for (final chip in chips) chip.label],
        open: () => showCareCompactFilterSheet(
          context: context,
          dimensions: dimensions,
          selections: selections,
          onSelectionsChanged: _applySelections,
          onClearAll: _clearNonPetFilters,
          showClearAll: chips.isNotEmpty,
        ),
        clear: _clearNonPetFilters,
      ),
    );
    final selector = slots.selector;

    return ColoredBox(
      color: AppColorTokens.operationsDeskCanvas,
      child: RefreshIndicator(
        onRefresh: _refresh,
        child: SingleChildScrollView(
          key: const Key('care_compact_scroll'),
          controller: _scrollController,
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 96),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (selector != null)
                KeyedSubtree(
                  key: const Key('care_compact_selector_slot'),
                  child: selector(context, seam),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (selector == null)
                      CareCompactFilterTrigger(
                        activeCount: filterChoiceCount,
                        onOpen: seam.filter.open,
                      ),
                    CareCompactActiveFilters(
                      chips: chips,
                      onRemove: (chip) => _applySelections(
                        CollectionFilterController.removeActiveChip(
                          selections: selections,
                          chip: chip,
                        ),
                      ),
                      onClear: _clearNonPetFilters,
                    ),
                  ],
                ),
              ),
              _CareCompactBody(
                scope: scope,
                eligible: eligible,
                listFilters: listFilters,
                filtersActive: listFilteringActive,
                contextual: slots.contextual?.call(context, seam),
                onRetry: _refresh,
                onResetFilters: _clearFilters,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CareCompactBody extends ConsumerWidget {
  const _CareCompactBody({
    required this.scope,
    required this.eligible,
    required this.listFilters,
    required this.filtersActive,
    required this.contextual,
    required this.onRetry,
    required this.onResetFilters,
  });

  final CareScope scope;
  final List<Pet> eligible;
  final PetCareGlobalEventsFilters listFilters;
  final bool filtersActive;
  final Widget? contextual;
  final VoidCallback onRetry;
  final VoidCallback onResetFilters;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final entriesAsync = ref.watch(healthEntriesNotifierProvider);
    final historiesAsync = ref.watch(guardianGlobalEventHistoriesProvider);

    // Load and retry come before any empty-state classification.
    if (entriesAsync is AsyncError || historiesAsync is AsyncError) {
      return GlobalEventsRetryView(message: l.careLoadError, onRetry: onRetry);
    }
    if ((entriesAsync.isLoading && !entriesAsync.hasValue) ||
        (historiesAsync.isLoading && !historiesAsync.hasValue)) {
      return const Padding(
        padding: EdgeInsets.only(top: 8),
        child: CareListSkeleton(),
      );
    }

    final entries = entriesAsync.valueOrNull ?? const <HealthEntry>[];
    final histories = historiesAsync.valueOrNull ?? const {};
    final scopePets = careCompactScopePets(scope, eligible);
    final scopeIds = {for (final pet in scopePets) pet.id};
    final effective = careCompactEffectiveFilters(listFilters, scope);
    final model = classifyCareCompactList(
      scopePetIds: scopeIds,
      scopeEntries: entries.where((e) => scopeIds.contains(e.petId)).toList(),
      unfilteredVisible: filterPetCareGlobalEvents(
        entries,
        scopePets,
        const PetCareGlobalEventsFilters(),
        histories,
      ),
      visible: filterPetCareGlobalEvents(
        entries,
        guardianGlobalEventsPets(scopePets, effective),
        effective,
        histories,
      ),
      filtersActive: filtersActive,
    );

    final parts = model.parts;
    final petsById = {for (final pet in eligible) pet.id: pet};
    final lifecycle = GlobalEventsLifecycleSections(
      paused: parts.paused,
      closed: parts.closed,
      petsById: petsById,
    );
    final contextual = this.contextual;

    final children = switch (model.kind) {
      CareCompactBodyKind.rows => [
        if (model.allClear)
          CareCompactStateMessage(
            key: const Key('care_compact_all_clear'),
            icon: Icons.check_circle_outline,
            title: model.hasUpcoming
                ? l.careCompactAllClearUpcoming
                : l.careCompactAllClear,
          ),
        CareListCollection(
          entries: parts.planned,
          source: CareCommandSource.agenda,
          petNames: scope.kind == CareScopeKind.all
              ? {for (final pet in eligible) pet.id: pet.name}
              : null,
          afterToday: contextual,
        ),
        lifecycle,
      ],
      CareCompactBodyKind.filteredEmpty => [
        CareCompactStateMessage(
          key: const Key('care_compact_filtered_empty'),
          icon: Icons.filter_list_off,
          title: l.careCompactFilteredEmpty,
          actionKey: const Key('care_compact_reset_filters'),
          actionLabel: l.careCompactResetFilters,
          onAction: onResetFilters,
        ),
        if (contextual != null) contextual,
      ],
      CareCompactBodyKind.pausedOnly => [
        CareCompactStateMessage(
          key: const Key('care_compact_paused_only'),
          icon: Icons.pause_circle_outline,
          title: l.careCompactPausedOnlyTitle,
          body: l.careCompactPausedOnlyBody,
        ),
        if (contextual != null) contextual,
        lifecycle,
      ],
      CareCompactBodyKind.noActivePlan => [
        CareCompactStateMessage(
          key: const Key('care_compact_no_active_plan'),
          title: l.careCompactNoActivePlanTitle,
          body: l.careCompactNoActivePlanBody,
        ),
        if (contextual != null) contextual,
        lifecycle,
      ],
    };

    return Padding(
      key: const Key('care_compact_list'),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: children,
      ),
    );
  }
}
