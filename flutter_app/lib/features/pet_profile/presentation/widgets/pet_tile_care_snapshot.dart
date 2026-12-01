/// Per-pet counts for actionable status copy on [UnifiedPetTile] (UI/UX §13).
class PetTileCareSnapshot {
  const PetTileCareSnapshot({
    required this.overdueCount,
    required this.dueTodayCount,
    required this.upcomingCount,
    required this.trackedEntryCount,
  });

  final int overdueCount;
  final int dueTodayCount;
  final int upcomingCount;

  /// Non-completed tracked care items for this pet (plan exists).
  final int trackedEntryCount;

  bool get hasPlannedCare => trackedEntryCount > 0;
}
