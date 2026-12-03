import 'package:flutter_test/flutter_test.dart';

import 'package:pet_profile_app/features/auth/application/auth_providers.dart';
import 'package:pet_profile_app/features/auth/domain/repositories/session_store.dart';

import '../../../helpers/fakes.dart';

/// Secure storage can throw on some platforms. The session-restore future must
/// still complete (signed out) rather than reject, so the router's await never fails.
class _ThrowingSessionStore implements SessionStore {
  @override
  Future<String?> readAccessToken() async =>
      throw StateError('secure storage unavailable');

  @override
  Future<String?> readRefreshToken() async =>
      throw StateError('secure storage unavailable');

  @override
  Future<void> writeAccessToken(String token) async {}

  @override
  Future<void> writeTokens(String access, String refresh) async {}

  @override
  Future<void> clear() async {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('token-read failure resolves session restore signed out', () async {
    final notifier = AuthNotifier(
      FakeAuthRepository(),
      _ThrowingSessionStore(),
    );

    await expectLater(notifier.sessionRestored, completes);

    expect(notifier.state.isLoggedIn, isFalse);
    expect(notifier.state.isLoading, isFalse);
  });
}
