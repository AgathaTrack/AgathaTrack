/// Clock and refetch rule for Care attention (#2974, 01A).
///
/// The attention read advances with the wall clock like the Care list
/// (`CareListCollection`): a one-minute tick, and a health-entries refetch once
/// 15 minutes have passed since the read or the pet-home day rolled over. Care
/// mutations refetch through the existing data invalidation, so the badge and
/// summaries follow the same refresh as the list.
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';

/// Refetch interval since the last read, matching the Care list.
const careAttentionRefetchAfter = Duration(minutes: 15);

/// Whether attention inputs read at [elapsed] earlier should refetch now.
bool careAttentionRefetchIsDue({
  required Duration elapsed,
  required Iterable<CareAsOf?> asOfs,
}) =>
    elapsed >= careAttentionRefetchAfter ||
    careReadCrossedPetHomeMidnight(asOfs, elapsed);

/// Wall-clock time, emitted now and then once a minute.
final careAttentionNowProvider = StreamProvider<DateTime>((ref) async* {
  yield DateTime.now();
  yield* Stream<DateTime>.periodic(
    const Duration(minutes: 1),
    (_) => DateTime.now(),
  );
});

/// When the health entries were last read. Recomputed on every entries state
/// change, so a refetch, a care mutation or a load resets the elapsed time.
final careAttentionReadAtProvider = Provider<DateTime>((ref) {
  ref.watch(healthEntriesNotifierProvider);
  return DateTime.now();
});

/// Keeps the attention read current. Listens to the minute tick and refetches
/// health entries when [careAttentionRefetchIsDue]. The attention snapshot
/// watches this provider, so the clock runs while the Care nav is in use.
final careAttentionRefreshProvider = Provider<void>((ref) {
  ref.listen<AsyncValue<DateTime>>(careAttentionNowProvider, (_, next) {
    final now = next.valueOrNull;
    if (now == null) return;
    final readAt = ref.read(careAttentionReadAtProvider);
    final entries =
        ref.read(healthEntriesNotifierProvider).valueOrNull ??
        const <HealthEntry>[];
    final due = careAttentionRefetchIsDue(
      elapsed: now.difference(readAt),
      asOfs: entries.map((entry) => entry.schedule?.asOf),
    );
    if (!due) return;
    ref.read(healthEntriesNotifierProvider.notifier).refresh();
  });
});
