import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/providers/shared_preferences_provider.dart';
import 'package:pet_profile_app/core/router/app_router.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/features/auth/application/auth_providers.dart';
import 'package:pet_profile_app/features/auth/domain/repositories/session_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../helpers/fakes.dart';
import '../../helpers/test_helpers.dart';

/// Storage read failure during session restore must send a signed-out user from a
/// protected deep link to /landing with returnTo preserved (no GoRouter error).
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

  testWidgets(
    'token-read failure sends signed-out deep link to /landing with returnTo',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final authNotifier = AuthNotifier(
        FakeAuthRepository(),
        _ThrowingSessionStore(),
      );

      await tester.pumpWidget(
        createApp(
          prefs: prefs,
          overrides: [
            sharedPreferencesProvider.overrideWithValue(prefs),
            authProvider.overrideWith((ref) => authNotifier),
          ],
        ),
      );
      await pumpApp(tester);

      final context = tester.element(find.byType(MaterialApp));
      final router = ProviderScope.containerOf(context).read(routerProvider);

      router.go('/pc/people?q=Pane');
      await pumpApp(tester, frames: 10);

      final expected =
          '/landing?returnTo=${encodeShellReturnTo('/pc/people?q=Pane')}';
      expect(
        router.routerDelegate.currentConfiguration.uri.toString(),
        expected,
      );

      router.go('/pc/away');
      await pumpApp(tester, frames: 10);
      expect(
        router.routerDelegate.currentConfiguration.uri.toString(),
        '/landing?returnTo=${encodeShellReturnTo('/pc/away')}',
      );
    },
  );
}
