import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'contracts/care_attention_providers.dart';

/// Household open attention for the Care nav badge (#2974, 01A): overdue plus
/// due-today Today occurrences, counted per occurrence, with muted pets
/// omitted. Reads the shared [careAttentionSnapshotProvider]. Loading and
/// unavailable read as 0 here; the badge styling is unchanged (plum on white),
/// see `tokens.md` §Care navigation attention badge.
final careActionsAttentionCountProvider = Provider.autoDispose<int>((ref) {
  final snapshot = ref.watch(careAttentionSnapshotProvider);
  return switch (snapshot) {
    CareAttentionResolved(:final household) => household.units.total,
    CareAttentionLoading() || CareAttentionUnavailable() => 0,
  };
});
