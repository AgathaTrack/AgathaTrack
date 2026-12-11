import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_clock.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_providers.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';

/// Clock the test drives by hand instead of the one-minute timer. It subclasses
/// the real notifier, so it can override the real provider.
class _ManualClock extends CareAttentionClock {
  _ManualClock(this._start);

  final DateTime _start;

  @override
  DateTime build() => _start;

  void setNow(DateTime now) => state = now;
}

/// Entries notifier that counts refreshes instead of fetching.
class _CountingEntries extends HealthEntriesNotifier {
  int refreshes = 0;

  @override
  Future<List<HealthEntry>> build() async => const [];

  @override
  Future<void> refresh() async {
    refreshes++;
  }
}

void main() {
  group('attention clock refetch (#2974)', () {
    late _CountingEntries entries;

    ProviderContainer makeContainer() {
      entries = _CountingEntries();
      final container = ProviderContainer(
        overrides: [
          careAttentionNowProvider.overrideWith(
            () => _ManualClock(DateTime(2026, 12, 11, 9)),
          ),
          healthEntriesNotifierProvider.overrideWith(() => entries),
        ],
      );
      addTearDown(container.dispose);
      return container;
    }

    test('a tick within 15 minutes of the read does not refetch', () {
      final container = makeContainer();
      final readAt = container.read(careAttentionReadAtProvider);
      container.read(careAttentionRefreshProvider);

      (container.read(careAttentionNowProvider.notifier) as _ManualClock)
          .setNow(readAt.add(const Duration(minutes: 14)));

      expect(entries.refreshes, 0);
    });

    test('a tick 15 minutes after the read refetches once', () {
      final container = makeContainer();
      final readAt = container.read(careAttentionReadAtProvider);
      container.read(careAttentionRefreshProvider);

      (container.read(careAttentionNowProvider.notifier) as _ManualClock)
          .setNow(readAt.add(const Duration(minutes: 15)));

      expect(entries.refreshes, 1);
    });
  });

  group('attention providers are autoDispose (#2974 lifecycle)', () {
    test(
      'the clock, its refresh listener and the snapshot stop when unwatched',
      () {
        expect(
          careAttentionNowProvider,
          isA<AutoDisposeNotifierProvider<CareAttentionClock, DateTime>>(),
        );
        expect(careAttentionRefreshProvider, isA<AutoDisposeProvider<void>>());
        expect(
          careAttentionSnapshotProvider,
          isA<AutoDisposeProvider<CareAttentionSnapshot>>(),
        );
      },
    );
  });
}
