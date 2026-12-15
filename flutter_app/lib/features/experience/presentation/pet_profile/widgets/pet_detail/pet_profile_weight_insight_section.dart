import 'package:flutter/material.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/core/utils/calendar_date.dart';
import 'package:pet_profile_app/core/weight/weight_unit_preference.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_care/pet_care.dart';
import 'package:pet_profile_app/features/weight_tracking/weight_tracking.dart';
import 'package:pet_profile_app/features/experience/data/pet_profile/services/pet_report_profile_section.dart';

/// Compact weight insight tile on the pet profile (spec §9 region 6).
class PetProfileWeightInsightSection extends ConsumerWidget {
  const PetProfileWeightInsightSection({
    super.key,
    required this.petId,
    required this.pet,
    this.insetPadding = const EdgeInsets.fromLTRB(16, 16, 16, 0),
  });

  final String petId;
  final Pet pet;
  final EdgeInsets insetPadding;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final unit = ref.watch(weightUnitPreferenceProvider);
    final unitText = unitLabel(unit);
    final entriesAsync = ref.watch(weightEntriesNotifierProvider(petId));

    return Padding(
      padding: insetPadding,
      child: entriesAsync.when(
        loading: () => const SizedBox(
          height: 120,
          child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
        ),
        error: (_, __) => CareInsightTile(
          key: const Key('pet_profile_weight_insight'),
          title: l.weightTracking,
          summary: l.noWeightDataYet,
          semanticLabel: '${l.weightTracking}, ${l.noWeightDataYet}',
          onTap: () => pushPetProfileSub(context, petId, '/weight'),
        ),
        data: (entries) {
          if (entries.isEmpty) {
            return CareInsightTile(
              key: const Key('pet_profile_weight_insight'),
              title: l.weightTracking,
              summary: l.noWeightDataYet,
              semanticLabel: '${l.weightTracking}, ${l.noWeightDataYet}',
              onTap: () => pushPetProfileSub(context, petId, '/weight'),
            );
          }
          final sorted = sortWeightEntriesNewestFirst(entries);
          final latestKg = PetProfileSectionBuilder.currentWeightFromEntries(
            sorted,
            null,
          );
          final sparklineValues = sortWeightEntriesChronological(
            sorted.take(8).toList(),
          ).map((e) => e.weight).toList();

          final summary = latestKg == null
              ? l.noWeightDataYet
              : l.weightInsightLastRecorded(
                  '${toDisplay(latestKg, unit).toStringAsFixed(1)} $unitText',
                  DateFormat.yMMMd().format(
                    calendarDateOnly(sorted.first.date),
                  ),
                );

          return CareInsightTile(
            key: const Key('pet_profile_weight_insight'),
            title: l.weightTracking,
            summary: summary,
            semanticLabel: '${l.weightTracking}, $summary',
            sparklineValues: sparklineValues,
            sparklineSemanticLabel: l.weightChartLabel(sparklineValues.length),
            emptySparklineLabel: l.noWeightDataYet,
            insufficientSparklineLabel: l.noWeightDataYet,
            onTap: () => pushPetProfileSub(context, petId, '/weight'),
          );
        },
      ),
    );
  }
}
