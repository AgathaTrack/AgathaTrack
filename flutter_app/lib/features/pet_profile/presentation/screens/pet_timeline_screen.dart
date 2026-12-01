import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/router/shell_return_navigation.dart';
import '../../../../core/widgets/async_state/async_state.dart';
import '../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/core/router/experience_shell_scaffold.dart';
import 'package:pet_profile_app/core/layout/pet_care_viewport.dart';
import '../providers/pet_providers.dart';
import '../providers/pet_timeline_providers.dart';
import '../widgets/pet_timeline/pet_timeline_view.dart';
import '../widgets/pet_timeline/pet_timeline_fill_sheet.dart';
import 'package:pet_profile_app/core/experience/app_experience.dart';

/// Dedicated pet timeline screen with vertical spine and full composite segments.
class PetTimelineScreen extends ConsumerWidget {
  const PetTimelineScreen({super.key, required this.petId});

  final String petId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final experience = AppExperience.petCare;
    final petAsync = ref.watch(petByIdProvider(petId));
    final timelineAsync = ref.watch(petTimelineListProvider(petId));

    final petName = petAsync.maybeWhen(
      data: (pet) => pet?.name ?? '',
      orElse: () => '',
    );

    void openAddSheet() {
      if (petName.isEmpty) return;
      showPetTimelineFillSheet(context, ref, petId: petId, petName: petName);
    }

    final isCompact = PetCareViewport.isCompact(
      MediaQuery.sizeOf(context).width,
    );
    final addEnabled = petName.isNotEmpty;

    return ExperienceShellScaffold(
      experience: experience,
      currentLocation: GoRouterState.of(context).uri.path,
      screenTitle: petName.isEmpty
          ? l.petTimelineTitle
          : l.petTimelineTitleForPet(petName),
      backPath: petDetailBackPath(context, petId),
      contextualActions: isCompact
          ? const []
          : [
              FilledButton.icon(
                key: const Key('pet_timeline_add_header'),
                onPressed: addEnabled ? openAddSheet : null,
                icon: const Icon(Icons.add),
                label: Text(l.addAnEvent),
              ),
            ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: timelineAsync.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (_, __) => AsyncErrorState(
                title: l.loadErrorTimeline,
                onRetry: () => ref.invalidate(petTimelineListProvider(petId)),
                retryKey: const Key('pet_timeline_load_retry'),
              ),
              data: (entries) {
                if (entries.isEmpty) {
                  return Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        l.petTimelineNoData,
                        style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  );
                }

                return PetTimelineView(
                  segments: entries,
                  petId: petId,
                  petName: petName,
                );
              },
            ),
          ),
          if (isCompact)
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                child: FilledButton.icon(
                  key: const Key('pet_timeline_add_bottom'),
                  onPressed: addEnabled ? openAddSheet : null,
                  icon: const Icon(Icons.add),
                  label: Text(l.addAnEvent),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
