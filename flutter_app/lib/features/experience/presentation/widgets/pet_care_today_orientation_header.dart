import 'package:flutter/material.dart';

import '../../../../l10n/app_localizations.dart';
import '../pet_profile/utils/pet_care_dashboard_helpers.dart';

/// Page orientation for the guardian dashboard: "Today" plus a factual care count.
class PetCareTodayOrientationHeader extends StatelessWidget {
  const PetCareTodayOrientationHeader({
    super.key,
    required this.careSummary,
    this.isLoading = false,
    this.hasError = false,
    this.hasActivePets = true,
    this.hasPlannedCare = false,
  });

  final PetCareTodayCareSummary? careSummary;
  final bool isLoading;
  final bool hasError;
  final bool hasActivePets;
  final bool hasPlannedCare;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final summaryLine = _summaryLine(l);

    return Semantics(
      key: const Key('pet_care_today_orientation'),
      container: true,
      label: isLoading ? l.today : '${l.today}. $summaryLine',
      child: Padding(
        padding: const EdgeInsets.only(bottom: 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l.today,
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            if (!isLoading) ...[
              const SizedBox(height: 6),
              Text(
                summaryLine,
                style: theme.textTheme.bodyLarge?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  String _summaryLine(AppLocalizations l) {
    if (hasError) return l.todayLoadError;
    if (!hasActivePets) return l.petCareEmptyPetsBody;
    if (!hasPlannedCare) return l.petTileStatusNoCarePlanned;
    final summary = careSummary;
    if (summary == null || !summary.hasAttention) return l.todayAllClear;
    return l.todayAttentionSummary(summary.overdueCount, summary.dueTodayCount);
  }
}
