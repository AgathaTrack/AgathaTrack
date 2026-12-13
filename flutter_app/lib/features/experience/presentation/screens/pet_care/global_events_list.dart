import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../../core/theme/app_color_tokens.dart';
import '../../../../../l10n/app_localizations.dart';
import '../../../../care_item/care_item.dart';
import '../../../../health_tracking/health_tracking.dart';
import '../../../../pet_care/pet_care.dart';
import '../../../../pet_profile/pet_profile.dart';
import '../../pet_profile/screens/widgets/manage_events_collection_filter.dart';
import 'care_list/global_events_entry_partitions.dart';
import 'care_list/global_events_lifecycle_sections.dart';
import 'care_list/global_events_pet_chip_bar.dart';
import 'care_list/global_events_pet_query.dart';
import 'care_list/global_events_retry_view.dart';
import 'pet_care_due_events_screen.dart';

/// Unified global events list with manage-events filters plus pet/cohort filters.
///
/// Planned care uses the agenda (D-CIE-025) with server-confirmed Done
/// (UIR-2); paused, ended and recorded-only items follow without a tick.
class GlobalEventsList extends ConsumerStatefulWidget {
  const GlobalEventsList({super.key, required this.shellPets});

  final List<Pet> shellPets;

  @override
  ConsumerState<GlobalEventsList> createState() => _GlobalEventsListState();
}

class _GlobalEventsListState extends ConsumerState<GlobalEventsList> {
  PetCareGlobalEventsFilters _petCareFilters =
      const PetCareGlobalEventsFilters();

  PetCareGlobalEventsFilters _guardianFiltersForBuild(BuildContext context) {
    final petIds = GlobalEventsPetQuery.petIdsFromUri(
      GoRouterState.of(context).uri,
      knownPetIds: widget.shellPets.map((p) => p.id),
    );
    return _petCareFilters.copyWith(petIds: petIds);
  }

  void _applyGuardianFilters(PetCareGlobalEventsFilters next) {
    final state = GoRouterState.of(context);
    final knownPetIds = widget.shellPets.map((p) => p.id);
    final currentPetIds = GlobalEventsPetQuery.petIdsFromUri(
      state.uri,
      knownPetIds: knownPetIds,
    );
    setState(
      () => _petCareFilters = PetCareGlobalEventsFilters(
        eventFilters: next.eventFilters,
        cohorts: next.cohorts,
        petIds: const {},
      ),
    );
    if (!_petSetsEqual(currentPetIds, next.petIds)) {
      final params = GlobalEventsPetQuery.petIdsToQueryParameters(
        next.petIds,
        base: state.uri.queryParameters,
      );
      final target = Uri(path: state.uri.path, queryParameters: params);
      context.go(target.toString());
    }
  }

  bool _petSetsEqual(Set<String> a, Set<String> b) =>
      a.length == b.length && a.every(b.contains);

  Future<void> _invalidateBoth() async {
    await ref.read(healthEntriesNotifierProvider.notifier).refresh();
    ref.invalidate(guardianGlobalEventHistoriesProvider);
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final guardianFilters = _guardianFiltersForBuild(context);
    final entriesAsync = ref.watch(healthEntriesNotifierProvider);
    final historiesAsync = ref.watch(guardianGlobalEventHistoriesProvider);
    final scopedPets = guardianGlobalEventsPets(
      widget.shellPets,
      guardianFilters,
    );

    return ColoredBox(
      color: AppColorTokens.operationsDeskCanvas,
      child: RefreshIndicator(
        onRefresh: () async => _invalidateBoth(),
        child: SingleChildScrollView(
          key: const Key('global_events_scroll'),
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l.allCare,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      l.careActionsSubtitle,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              GlobalEventsPetChipBar(
                shellPets: widget.shellPets,
                filters: guardianFilters,
                onChanged: _applyGuardianFilters,
              ),
              PetCareGlobalEventsCollectionFilterBar(
                shellPets: widget.shellPets,
                filters: guardianFilters,
                onChanged: _applyGuardianFilters,
              ),
              _buildBody(
                l,
                entriesAsync,
                historiesAsync,
                scopedPets,
                guardianFilters,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildBody(
    AppLocalizations l,
    AsyncValue<List<HealthEntry>> entriesAsync,
    AsyncValue<Map<String, List<HealthHistoryEntry>>> historiesAsync,
    List<Pet> scopedPets,
    PetCareGlobalEventsFilters guardianFilters,
  ) {
    if (entriesAsync is AsyncError || historiesAsync is AsyncError) {
      return GlobalEventsRetryView(
        message: l.careLoadError,
        onRetry: _invalidateBoth,
      );
    }

    final entriesLoading = entriesAsync.isLoading && !entriesAsync.hasValue;
    final historiesLoading =
        historiesAsync.isLoading && !historiesAsync.hasValue;
    if (entriesLoading || historiesLoading) {
      return const Padding(
        padding: EdgeInsets.only(top: 8, bottom: 32),
        child: CareListSkeleton(),
      );
    }

    final entries = entriesAsync.valueOrNull ?? [];
    final histories = historiesAsync.valueOrNull ?? {};
    final visible = filterPetCareGlobalEvents(
      entries,
      scopedPets,
      guardianFilters,
      histories,
    );
    if (visible.isEmpty) return _EmptyState(label: l.noEntriesYet);

    final agendaIds = buildCareAgenda<HealthEntry>(
      visible,
      (e) => e.schedule,
    ).rows.map((r) => r.item.id).toSet();
    final parts = GlobalEventsEntryPartitions.fromVisible(
      visible,
      agendaEntryIds: agendaIds,
    );
    if (parts.isEmpty) return _EmptyState(label: l.noEntriesYet);

    final petMap = {for (final p in widget.shellPets) p.id: p};

    return Padding(
      key: const Key('global_events_list'),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (parts.planned.isNotEmpty)
            CareListCollection(
              entries: parts.planned,
              source: CareCommandSource.agenda,
              petNames: {for (final p in widget.shellPets) p.id: p.name},
            ),
          GlobalEventsLifecycleSections(
            paused: parts.paused,
            closed: parts.closed,
            petsById: petMap,
          ),
        ],
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Text(
        label,
        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }
}
