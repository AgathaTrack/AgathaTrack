import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';

import '../../../../helpers/fakes.dart';
import 'health_entries_test_support.dart';

void main() {
  // The Care list timer and the attention clock join a refresh already in
  // flight instead of starting an overlapping fetch (#2974). The notifier
  // itself keeps newest-wins for overlapping direct calls.
  test('refreshInFlight is set while a fetch runs and cleared after', () async {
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
    final notifier = container.read(healthEntriesNotifierProvider.notifier);
    expect(notifier.refreshInFlight, isNull);

    final refresh = notifier.refresh();
    expect(notifier.refreshInFlight, isNotNull);

    await refresh;
    expect(notifier.refreshInFlight, isNull);
  });

  test(
    'a timer that joins the in-flight refresh starts no second fetch',
    () async {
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
      // The same expression the Care list timer uses.
      final joined = notifier.refreshInFlight ?? notifier.refresh();

      await Future.wait([first, joined]);
      expect(repository.getEntriesCallCount, 2);
    },
  );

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
