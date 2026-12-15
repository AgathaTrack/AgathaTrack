import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';

void main() {
  test('compact Care-first flag is on by default (#2981, 04 rollout)', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);

    expect(container.read(careFirstCompactEnabledProvider), isTrue);
  });

  test('compact Care-first flag can be overridden for tests and pilots', () {
    final container = ProviderContainer(
      overrides: [careFirstCompactEnabledProvider.overrideWithValue(true)],
    );
    addTearDown(container.dispose);

    expect(container.read(careFirstCompactEnabledProvider), isTrue);
  });
}
