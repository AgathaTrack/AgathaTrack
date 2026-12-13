/// Summary copy for the compact Care selector (#2978). Pure strings only.
library;

import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../contracts/care_attention_contract.dart';
import '../contracts/care_scope_contract.dart';

String careCompactHouseholdSummaryLine(
  AppLocalizations l,
  CareHouseholdAttention household,
) {
  final parts = <String>[];
  final units = household.units;
  if (!units.isEmpty) {
    parts.add(l.todayAttentionSummary(units.overdue, units.dueToday));
  } else if (household.mutedOmittedPetCount == 0) {
    parts.add(l.careCompactAllClear);
  }
  if (household.mutedOmittedPetCount > 0) {
    parts.add(
      l.careCompactMutedAttentionQualifier(household.mutedOmittedPetCount),
    );
  }
  return parts.join(' · ');
}

String careCompactSelectedPetSummaryLine(
  AppLocalizations l, {
  required CarePetStatus status,
  required CareAttentionUnits units,
  required String statusLabel,
}) {
  if (status == CarePetStatus.loading) return l.careCompactSummaryLoading;
  if (status == CarePetStatus.unavailable) return l.careStatusUnavailable;
  if (!units.isEmpty) {
    return l.todayAttentionSummary(units.overdue, units.dueToday);
  }
  return statusLabel;
}

String careCompactPetStatusLabel(
  AppLocalizations l, {
  required CarePetStatus status,
  CareAttentionUnits units = CareAttentionUnits.none,
}) {
  switch (status) {
    case CarePetStatus.loading:
      return l.careCompactSummaryLoading;
    case CarePetStatus.unavailable:
      return l.careStatusUnavailable;
    case CarePetStatus.overdue:
      return l.careOverdueCount(units.overdue);
    case CarePetStatus.dueToday:
      return l.petTileStatusDueToday;
    case CarePetStatus.upToDate:
      return l.petTileStatusUpToDate;
    case CarePetStatus.pausedOnly:
      return l.careItemPausedStatus;
    case CarePetStatus.noCarePlanned:
      return l.petTileStatusNoCarePlanned;
  }
}

String careCompactScopeSummaryLine(
  AppLocalizations l, {
  required CareScopeKind kind,
  CareHouseholdAttention? household,
  CarePetStatus? petStatus,
  CareAttentionUnits? petUnits,
  String? petStatusLabel,
}) {
  if (kind == CareScopeKind.all) {
    return careCompactHouseholdSummaryLine(l, household!);
  }
  return careCompactSelectedPetSummaryLine(
    l,
    status: petStatus!,
    units: petUnits ?? CareAttentionUnits.none,
    statusLabel: petStatusLabel ?? '',
  );
}
