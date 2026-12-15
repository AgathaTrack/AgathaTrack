import 'dart:async';

import 'package:flutter/material.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/core/widgets/async_state/async_error_state.dart';
import 'package:pet_profile_app/core/widgets/async_state/labelled_progress.dart';
import 'package:pet_profile_app/core/widgets/pet_care_dashboard_section_header.dart';
import 'package:pet_profile_app/core/widgets/pet_care_illustrated_empty_state.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/features/pet_care/pet_care.dart';

/// Pet-scoped `{Pet}'s care` section: the agenda (D-CIE-025) for one pet.
class PetCareSection extends ConsumerStatefulWidget {
  const PetCareSection({super.key, required this.petId, required this.pet});

  final String petId;
  final Pet pet;

  @override
  ConsumerState<PetCareSection> createState() => _PetCareSectionState();
}

class _PetCareSectionState extends ConsumerState<PetCareSection> {
  CareHubViewMode _mode = CareHubViewMode.agenda;

  void _onModeChanged(CareHubViewMode next) {
    final previous = _mode;
    setState(() => _mode = next);
    if (previous == CareHubViewMode.agenda &&
        next == CareHubViewMode.calendar) {
      final scopeKey = careCalendarPetScopeKey([
        (id: widget.pet.id, name: widget.pet.name),
      ]);
      unawaited(
        ref
            .read(careCalendarMultiPetProvider(scopeKey).notifier)
            .resetToCurrentMonth(),
      );
    }
  }

  void _openAllCareForPet() {
    final returnTo = petDetailBackPath(context, widget.petId);
    context.push(
      globalAllCareLocation(petIds: {widget.petId}, returnTo: returnTo),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final entriesAsync = ref.watch(petHealthEntriesByIdProvider(widget.petId));

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
      child: entriesAsync.when(
        loading: () => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            PetCareDashboardSectionChrome(
              title: l.careForPet(widget.pet.name),
              titleMaxLines: 2,
            ),
            const SizedBox(height: 10),
            SizedBox(
              height: 56,
              child: LabelledProgress(
                label: l.careForPet(widget.pet.name),
                size: 28,
              ),
            ),
          ],
        ),
        error: (error, stack) {
          assert(() {
            debugPrint('pet_care_section load failed: $error\n$stack');
            return true;
          }());
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              PetCareDashboardSectionChrome(
                title: l.careForPet(widget.pet.name),
                titleMaxLines: 2,
              ),
              const SizedBox(height: 10),
              AsyncErrorState(
                title: l.careLoadError,
                onRetry: () =>
                    ref.read(healthEntriesNotifierProvider.notifier).refresh(),
                retryKey: const Key('pet_care_section_retry'),
              ),
            ],
          );
        },
        data: (entries) {
          if (entries.isEmpty) {
            return Column(
              key: const Key('pet_care_section'),
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                PetCareDashboardSectionChrome(
                  title: l.careForPet(widget.pet.name),
                  titleMaxLines: 2,
                ),
                const SizedBox(height: 10),
                PetCareIllustratedEmptyState(
                  key: const Key('pet_care_section_empty'),
                  title: l.petCareEmptyCareTitle,
                  body: l.petCareEmptyCareBody,
                  actionLabel: l.addAnEvent,
                  actionKey: const Key('pet_care_section_add_event'),
                  onAction: () => context.push('/pet/${widget.petId}/events'),
                ),
              ],
            );
          }
          return Column(
            key: const Key('pet_care_section'),
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              PetCareDashboardSectionChrome(
                title: l.careForPet(widget.pet.name),
                titleMaxLines: 2,
              ),
              const SizedBox(height: 10),
              CareCalendarHubSection(
                pets: [widget.pet],
                mode: _mode,
                onModeChanged: _onModeChanged,
                agenda: CareListSurfaceCollection(
                  entries: entries,
                  source: CareCommandSource.agenda,
                  layout: CareListSurfaceLayout.petProfileCappedUpcoming,
                  empty: PetCareIllustratedEmptyState(
                    key: const Key('pet_care_section_clear'),
                    title: l.petCareEmptyCareClearTitle,
                    body: l.noCareDue,
                  ),
                ),
              ),
              PetCareDashboardSectionLink(
                linkKey: const Key('pet_care_view_all'),
                label: l.viewAllCare,
                onPressed: _openAllCareForPet,
              ),
            ],
          );
        },
      ),
    );
  }
}
