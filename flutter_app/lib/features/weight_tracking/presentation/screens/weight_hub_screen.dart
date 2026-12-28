import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/router/shell_return_navigation.dart';
import '../../../../core/weight/weight_unit_preference.dart';
import '../../../../core/widgets/async_state/async_state.dart';
import '../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/core/experience/app_experience.dart';
import 'package:pet_profile_app/core/router/experience_shell_scaffold.dart';
import 'package:pet_profile_app/core/layout/pet_care_viewport.dart';
import '../../domain/weight_entry_sort.dart';
import '../providers/weight_providers.dart';
import '../sheets/record_weight_sheet.dart';
import '../widgets/weight_chart.dart';
import '../widgets/weight_hub_empty_state.dart';
import '../widgets/weight_hub_history_list.dart';
import '../widgets/weight_hub_routines_card.dart';
import '../widgets/weight_hub_summary_card.dart';

/// Weight hub for a pet (summary, chart, routines, history).
class WeightHubScreen extends ConsumerWidget {
  const WeightHubScreen({
    super.key,
    required this.petId,
    this.canSetUpRoutine = true,
    this.settingsCard,
  });

  final String petId;

  /// A weigh-in routine is a Care Item; people who only log care can't add one.
  final bool canSetUpRoutine;
  final Widget? settingsCard;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final entriesAsync = ref.watch(weightEntriesNotifierProvider(petId));
    final overviewAsync = ref.watch(weightOverviewProvider(petId));

    void onRecord() => showRecordWeightSheet(context, ref, petId: petId);

    final isCompact = PetCareViewport.isCompact(
      MediaQuery.sizeOf(context).width,
    );

    return ExperienceShellScaffold(
      experience: AppExperience.petCare,
      currentLocation: GoRouterState.of(context).uri.path,
      screenTitle: l.weightTracking,
      backPath: petDetailBackPath(context, petId),
      contextualActions: isCompact
          ? const []
          : [
              FilledButton.icon(
                key: const Key('weight_tracking_add_header'),
                onPressed: onRecord,
                icon: const Icon(Icons.add),
                label: Text(l.weightRecordAction),
              ),
            ],
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            entriesAsync.when(
              loading: () => const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (_, __) => AsyncErrorState(
                title: l.loadErrorWeightEntries,
                onRetry: () =>
                    ref.invalidate(weightEntriesNotifierProvider(petId)),
                retryKey: const Key('weight_hub_entries_load_retry'),
              ),
              data: (entries) {
                final sorted = sortWeightEntriesNewestFirst(entries);
                final unit = ref.watch(weightUnitPreferenceProvider);
                final targetKg = overviewAsync.valueOrNull?.reference?.valueKg;

                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (sorted.isEmpty)
                      const WeightHubEmptyState()
                    else ...[
                      WeightHubSummaryCard(
                        petId: petId,
                        entries: sorted,
                        overviewAsync: overviewAsync,
                      ),
                      if (sorted.length >= 2)
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                          child: WeightChart(
                            entries: sorted,
                            unit: unit,
                            targetKg: targetKg,
                          ),
                        ),
                      WeightHubHistoryList(petId: petId, entries: sorted),
                    ],
                    WeightHubRoutinesCard(
                      petId: petId,
                      overviewAsync: overviewAsync,
                      canSetUpRoutine: canSetUpRoutine,
                    ),
                    if (settingsCard != null) ...[
                      const SizedBox(height: 8),
                      settingsCard!,
                    ],
                    if (isCompact)
                      WeightHubAddFooterButton(
                        onPressed: onRecord,
                        label: l.weightRecordAction,
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
