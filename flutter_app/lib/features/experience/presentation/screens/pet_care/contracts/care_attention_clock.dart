/// Clock and refetch rule for Care attention (#2974, 01A).
///
/// The attention read advances with the wall clock like the Care list
/// (`CareListCollection`): a one-minute tick, and a health-entries refetch once
/// 15 minutes have passed since the read or the pet-home day rolled over. Care
/// mutations refetch through the existing data invalidation, so the badge and
/// summaries follow the same refresh as the list.
library;

import 'dart:async';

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

/// Wall-clock time, updated once a minute.
///
/// The timer is owned by this notifier. It is cancelled by `ref.onDispose`
/// when the provider is disposed, and the provider is `autoDispose`. So the
/// timer runs only while something watches the attention read (the nav badge
/// and summaries), and never after sign-out or when Care is not mounted.
class CareAttentionClock extends AutoDisposeNotifier<DateTime> {
  @override
  DateTime build() {
    final timer = Timer.periodic(
      const Duration(minutes: 1),
      (_) => state = DateTime.now(),
    );
    ref.onDispose(timer.cancel);
    return DateTime.now();
  }
}

final careAttentionNowProvider =
    NotifierProvider.autoDispose<CareAttentionClock, DateTime>(
      CareAttentionClock.new,
    );

/// When the health entries were last read. Recomputed on every entries state
/// change, so a refetch, a care mutation or a load resets the elapsed time.
final careAttentionReadAtProvider = Provider<DateTime>((ref) {
  ref.watch(healthEntriesNotifierProvider);
  return DateTime.now();
});

/// Keeps the attention read current. Listens to the minute tick and refetches
/// health entries when [careAttentionRefetchIsDue].
///
/// A tick that is due while a refresh is already in flight does nothing. That
/// refresh already reads the entries, and the read time resets when it
/// completes. The Care list timer (`CareListCollection`) joins the in-flight
/// refresh the same way, so the two never start overlapping fetches.
///
/// `autoDispose`, like [careAttentionNowProvider]: the listener is removed when
/// nothing watches the attention snapshot.
final careAttentionRefreshProvider = Provider.autoDispose<void>((ref) {
  ref.listen<DateTime>(careAttentionNowProvider, (_, now) {
    final readAt = ref.read(careAttentionReadAtProvider);
    final entries =
        ref.read(healthEntriesNotifierProvider).valueOrNull ??
        const <HealthEntry>[];
    final due = careAttentionRefetchIsDue(
      elapsed: now.difference(readAt),
      asOfs: entries.map((entry) => entry.schedule?.asOf),
    );
    if (!due) return;
    final notifier = ref.read(healthEntriesNotifierProvider.notifier);
    if (notifier.refreshInFlight != null) return;
    notifier.refresh();
  });
});
