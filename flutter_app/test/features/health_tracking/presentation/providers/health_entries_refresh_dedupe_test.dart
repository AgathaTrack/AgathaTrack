import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';

import '../../../../helpers/fakes.dart';
import 'health_entries_test_support.dart';

void main() {
  // Overlapping refreshes (the Care list timer and the Care attention clock)
  // must share one fetch (#2974).
  test('overlapping refresh calls share one in-flight fetch', () async {
    final repository = FakeHealthRepository(
      entries: [testHealthEntry('a')],
      getEntriesDelay: const Duration(milliseconds: 20),
    );
    final container = ProviderContainer(
      overrides: [
        authProvider.overrideWith((ref) => FakeAuthNotifier()),
        healthRepositoryProvider.overrideWithValue(repository),
      ],
    );
    addTearDown(container.dispose);

    await container.read(healthEntriesNotifierProvider.future);
    expect(repository.getEntriesCallCount, 1);

    final notifier = container.read(healthEntriesNotifierProvider.notifier);
    final first = notifier.refresh();
    final second = notifier.refresh();

    await Future.wait([first, second]);
    expect(repository.getEntriesCallCount, 2);
  });

  test(
    'a refresh after the in-flight fetch completes starts a new fetch',
    () async {
      final repository = FakeHealthRepository(entries: [testHealthEntry('a')]);
      final container = ProviderContainer(
        overrides: [
          authProvider.overrideWith((ref) => FakeAuthNotifier()),
          healthRepositoryProvider.overrideWithValue(repository),
        ],
      );
      addTearDown(container.dispose);

      await container.read(healthEntriesNotifierProvider.future);
      final notifier = container.read(healthEntriesNotifierProvider.notifier);
      await notifier.refresh();
      await notifier.refresh();

      expect(repository.getEntriesCallCount, 3);
    },
  );
}
