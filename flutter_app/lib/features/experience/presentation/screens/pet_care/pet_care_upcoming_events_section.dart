import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../../core/theme/app_color_tokens.dart';
import '../../../../../l10n/app_localizations.dart';
import '../../../../care_item/care_item.dart';
import '../../../../health_tracking/health_tracking.dart';
import '../../../../pet_care/calendar/presentation/care_calendar_multi_pet_loader.dart';
import '../../../../pet_care/pet_care.dart';
import '../../../../pet_profile/pet_profile.dart';
import 'package:pet_profile_app/core/widgets/async_state/labelled_progress.dart';
import 'package:pet_profile_app/core/widgets/pet_care_dashboard_section_header.dart';
import 'package:pet_profile_app/core/widgets/pet_care_illustrated_empty_state.dart';

/// Guardian Care dashboard: the agenda for all pets (D-CIE-025) with the
/// orientation line (UIR-17). Rows change only after the server confirms
/// (UIR-2); the previous list stays visible while it reloads.
class PetCareUpcomingEventsSection extends ConsumerStatefulWidget {
  const PetCareUpcomingEventsSection({
    super.key,
    required this.pets,
    this.onAddEvent,
  });

  final List<Pet> pets;
  final VoidCallback? onAddEvent;

  @override
  ConsumerState<PetCareUpcomingEventsSection> createState() =>
      _PetCareUpcomingEventsSectionState();
}

class _PetCareUpcomingEventsSectionState
    extends ConsumerState<PetCareUpcomingEventsSection> {
  CareHubViewMode _mode = CareHubViewMode.agenda;

  void _onModeChanged(CareHubViewMode next) {
    final previous = _mode;
    setState(() => _mode = next);
    if (previous == CareHubViewMode.agenda && next == CareHubViewMode.calendar) {
      final livePets = widget.pets.where((p) => !p.passedAway).toList();
      if (livePets.isEmpty) return;
      final scopeKey = careCalendarPetScopeKey(
        livePets.map((p) => (id: p.id, name: p.name)).toList(growable: false),
      );
      unawaited(
        ref
            .read(careCalendarMultiPetProvider(scopeKey).notifier)
            .resetToCurrentMonth(),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final entriesAsync = ref.watch(healthEntriesNotifierProvider);
    final petIds = widget.pets.where((p) => !p.passedAway).map((p) => p.id).toSet();
    final entries = entriesAsync.valueOrNull
        ?.where((e) => petIds.contains(e.petId))
        .toList();
    final hasCare = entries != null && entries.isNotEmpty;

    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: l.careEyebrow,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= 600;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              PetCareDashboardSectionChrome(
                title: l.careEyebrow,
                linkLabel: hasCare ? l.allCare : null,
                linkKey: const Key('pet_care_dashboard_care_view_all'),
                onLinkPressed: hasCare ? () => context.go('/pc/events') : null,
              ),
              const SizedBox(height: 10),
              CareCalendarModeToggle(
                mode: _mode,
                onModeChanged: _onModeChanged,
                fullWidth: !wide,
              ),
              const SizedBox(height: 12),
              KeyedSubtree(
                key: const Key('pet_care_dashboard_care_section'),
                child: CareCalendarHubSection(
                  pets: widget.pets,
                  mode: _mode,
                  onModeChanged: _onModeChanged,
                  showModeToggle: false,
                  agenda: _body(context, ref, l, entriesAsync, entries),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _body(
    BuildContext context,
    WidgetRef ref,
    AppLocalizations l,
    AsyncValue<List<HealthEntry>> entriesAsync,
    List<HealthEntry>? entries,
  ) {
    if (entries == null) {
      if (entriesAsync.hasError) return _error(ref, l);
      return _collection(
        SizedBox(
          height: 56,
          child: LabelledProgress(
            label: l.careEyebrow,
            size: 28,
            centered: true,
          ),
        ),
      );
    }
    if (entries.isEmpty) {
      return PetCareIllustratedEmptyState(
        key: const Key('pet_care_dashboard_empty_care'),
        assetPath: 'assets/dashboard/pet-care-empty-care.png',
        title: l.petCareEmptyCareTitle,
        body: l.petCareEmptyCareBody,
        actionLabel: l.addAnEvent,
        actionKey: const Key('pet_care_dashboard_empty_care_action'),
        onAction: widget.onAddEvent,
      );
    }
    return CareListSurfaceCollection(
      key: const Key('pet_care_dashboard_care_block'),
      entries: entries,
      source: CareCommandSource.dashboard,
      layout: CareListSurfaceLayout.dashboardTodayOnly,
      petNames: {for (final pet in widget.pets) pet.id: pet.name},
      empty: PetCareIllustratedEmptyState(
        key: const Key('pet_care_dashboard_empty_care_clear'),
        title: l.petCareEmptyCareClearTitle,
        body: l.noCareDue,
      ),
    );
  }

  Widget _collection(Widget child) => CareCollectionInsetList(
    key: const Key('pet_care_dashboard_care_block'),
    children: [CareCollectionInsetItem(child: child)],
  );

  Widget _error(WidgetRef ref, AppLocalizations l) => _collection(
    Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Icon(Icons.error_outline, color: AppColorTokens.danger),
        const SizedBox(height: 8),
        Text(l.careLoadError),
        TextButton(
          onPressed: () => ref.read(healthEntriesNotifierProvider.notifier).refresh(),
          child: Text(l.retry),
        ),
      ],
    ),
  );
}