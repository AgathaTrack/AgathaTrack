import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/auth/application/auth_providers.dart';
import 'package:pet_profile_app/features/pet_care/calendar/presentation/care_calendar_multi_pet_loader.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/providers/care_context_providers.dart';
import '../care_context_signed_out_fakes.dart';

const _scopeKey = 'p:Buddy';

void main() {
  test(
    'a load waiting on session bootstrap issues one request set once the session is ready',
    () async {
      // Releasing the session gate rebuilds the provider (ensureCareContextAuthReady
      // watches authProvider), so the superseded waiter is dropped and the live
      // notifier performs the only request set.
      final repo = RecordingCareContextRepository();
      late ControllableAuthNotifier auth;
      final container = ProviderContainer(
        overrides: [
          authProvider.overrideWith((ref) {
            auth = ControllableAuthNotifier(const AuthState(isLoading: true));
            return auth;
          }),
          careContextRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);
      container.listen(
        careCalendarMultiPetProvider(_scopeKey),
        (_, __) {},
        fireImmediately: true,
      );

      auth.state = const AuthState(accessToken: 'token');
      await Future<void>.delayed(const Duration(milliseconds: 100));

      final state = container.read(careCalendarMultiPetProvider(_scopeKey));
      expect(repo.calendarCalls, 1);
      expect(state.sessionError, isNull);
      expect(state.perPet.single.data, isNotNull);
      expect(state.isLoading, isFalse);
    },
  );

  test(
    'a load waiting on session readiness publishes nothing after the notifier is disposed',
    () async {
      final repo = RecordingCareContextRepository();
      late ControllableAuthNotifier auth;
      final container = ProviderContainer(
        overrides: [
          authProvider.overrideWith((ref) {
            auth = ControllableAuthNotifier(const AuthState(isLoading: true));
            return auth;
          }),
          careContextRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);
      final sub = container.listen(
        careCalendarMultiPetProvider(_scopeKey),
        (_, __) {},
        fireImmediately: true,
      );
      sub.close();
      container.invalidate(careCalendarMultiPetProvider(_scopeKey));

      auth.state = const AuthState(accessToken: 'token');
      await Future<void>.delayed(const Duration(milliseconds: 100));

      expect(repo.calendarCalls, 0);
    },
  );

  test(
    'a signed-out load records a calendar-level session error and makes no requests',
    () async {
      final repo = RecordingCareContextRepository();
      final container = ProviderContainer(
        overrides: signedOutCareContextOverrides(repo),
      );
      addTearDown(container.dispose);
      container.listen(
        careCalendarMultiPetProvider(_scopeKey),
        (_, __) {},
        fireImmediately: true,
      );
      await Future<void>.delayed(const Duration(milliseconds: 20));

      final state = container.read(careCalendarMultiPetProvider(_scopeKey));
      expect(state.sessionError, isA<StateError>());
      expect(state.isLoading, isFalse);
      expect(repo.calendarCalls, 0);
    },
  );
}
