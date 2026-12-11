import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/auth/auth.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';

import '../../../../../../helpers/fakes.dart';

ProviderContainer _container() {
  final container = ProviderContainer(
    overrides: [authProvider.overrideWith((ref) => FakeAuthNotifier())],
  );
  addTearDown(container.dispose);
  _setUser(container, 'account-1');
  // Bind the scope and session epoch before any transition, as the Care route
  // does on entry.
  container.read(careScopeControllerProvider);
  return container;
}

/// Drives the real auth state, as sign-in and sign-out do in the app.
void _setUser(ProviderContainer container, String? id, {String? token}) {
  container.read(authProvider.notifier).state = AuthState(
    user: id == null ? null : AuthUser(id: id, email: '$id@example.test'),
    accessToken: id == null ? null : token,
  );
}

CareScopeController _controller(ProviderContainer container) =>
    container.read(careScopeControllerProvider.notifier);

CareScopeState _state(ProviderContainer container) =>
    container.read(careScopeControllerProvider);

void main() {
  test('a pending link changes nothing and emits no event', () {
    final container = _container();
    final event = _controller(container).enterFromLink(
      resolveCareScopeLink(
        requestedIds: {'pet-a'},
        eligiblePetIds: const [],
        eligibleLoaded: false,
      ),
    );

    expect(event, isNull);
    expect(_state(container).scope, isNull);
  });

  test('a single-pet link selects that pet and emits a link event', () {
    final container = _container();
    final event = _controller(container).enterFromLink(
      resolveCareScopeLink(
        requestedIds: {'pet-a'},
        eligiblePetIds: const ['pet-a', 'pet-b'],
        eligibleLoaded: true,
      ),
    );

    expect(_state(container).scope, const CareScope.pet('pet-a'));
    expect(event?.source, CareScopeChangeSource.link);
    expect(event?.from, isNull);
  });

  test('a list filter never changes the selected pet', () {
    final container = _container();
    final controller = _controller(container);
    controller.select(const CareScope.pet('pet-a'));

    expect(controller.setListFilter({'pet-b'}), isNull);
    expect(_state(container).scope, const CareScope.pet('pet-a'));
  });

  test(
    'clearing a linked list filter is not reapplied when the state is restored',
    () {
      final container = _container();
      final controller = _controller(container);
      controller.enterFromLink(
        resolveCareScopeLink(
          requestedIds: {'pet-a', 'pet-b'},
          eligiblePetIds: const ['pet-a', 'pet-b'],
          eligibleLoaded: true,
        ),
      );
      expect(_state(container).scope?.listFilter, {'pet-a', 'pet-b'});

      final cleared = controller.clearLinkedListFilter();
      expect(cleared?.source, CareScopeChangeSource.linkCleared);
      expect(_state(container).linkedSeedConsumed, isTrue);

      final saved = controller.captureReturn()!;
      controller.restoreReturn(saved);

      expect(_state(container).scope, CareScope.all());
      expect(_state(container).linkedSeedConsumed, isTrue);
    },
  );

  test(
    'a return restores All with a one-pet list filter without a pet change',
    () {
      final container = _container();
      final controller = _controller(container);
      controller.enterFromLink(
        resolveCareScopeLink(
          requestedIds: {'pet-a', 'pet-x'},
          eligiblePetIds: const ['pet-a', 'pet-b'],
          eligibleLoaded: true,
        ),
      );
      final saved = controller.captureReturn()!;

      controller.restoreReturn(saved);

      expect(
        _state(container).scope,
        const CareScope.all(listFilter: {'pet-a'}),
      );
      expect(_state(container).scope?.petId, isNull);
    },
  );

  test('switching accounts clears the scope and the linked-seed flag', () {
    final container = _container();
    final controller = _controller(container);
    controller.enterFromLink(
      resolveCareScopeLink(
        requestedIds: {'pet-a'},
        eligiblePetIds: const ['pet-a'],
        eligibleLoaded: true,
      ),
    );
    controller.clearLinkedListFilter();

    _setUser(container, 'account-2');

    expect(_state(container).scope, isNull);
    expect(_state(container).linkedSeedConsumed, isFalse);
    expect(_state(container).accountId, 'account-2');
  });

  test('signing out clears the scope', () {
    final container = _container();
    _controller(container).select(const CareScope.pet('pet-a'));

    _setUser(container, null);

    expect(_state(container).scope, isNull);
    expect(_state(container).accountId, isNull);
  });

  test('a refresh that loses access falls back to All with an event', () {
    final container = _container();
    final controller = _controller(container);
    controller.select(const CareScope.pet('pet-a'));

    final event = controller.reconcile(
      eligiblePetIds: const ['pet-b'],
      eligibleLoaded: true,
    );

    expect(_state(container).scope, CareScope.all());
    expect(event?.source, CareScopeChangeSource.reconcile);
  });

  test('an error or loading refresh does not clear a valid selection', () {
    final container = _container();
    final controller = _controller(container);
    controller.select(const CareScope.pet('pet-a'));

    final event = controller.reconcile(
      eligiblePetIds: const [],
      eligibleLoaded: false,
    );

    expect(event, isNull);
    expect(_state(container).scope, const CareScope.pet('pet-a'));
  });

  test('no return state is captured before the scope resolves', () {
    final container = _container();

    expect(_controller(container).captureReturn(), isNull);
  });

  group('return state is bound to the authenticated session (Copilot, #2974)', () {
    void enterAll(ProviderContainer container) {
      _controller(container).enterFromLink(
        resolveCareScopeLink(
          requestedIds: {'pet-a', 'pet-b'},
          eligiblePetIds: const ['pet-a', 'pet-b'],
          eligibleLoaded: true,
        ),
      );
    }

    test('a return captured in the same session restores', () {
      final container = _container();
      enterAll(container);
      final saved = _controller(container).captureReturn()!;

      expect(_controller(container).restoreReturn(saved), isTrue);
      expect(_state(container).scope?.listFilter, {'pet-a', 'pet-b'});
    });

    test('a token refresh for the same user keeps the session', () {
      final container = _container();
      enterAll(container);
      final saved = _controller(container).captureReturn()!;

      _setUser(container, 'account-1', token: 'refreshed-token');

      expect(_controller(container).restoreReturn(saved), isTrue);
    });

    test(
      'a return from before sign-out is refused after signing in to the same account',
      () {
        final container = _container();
        enterAll(container);
        final saved = _controller(container).captureReturn()!;

        // No read happens between the two transitions, which is the case a
        // derived-provider listener would miss.
        _setUser(container, null);
        _setUser(container, 'account-1');

        expect(_controller(container).restoreReturn(saved), isFalse);
        expect(_state(container).scope, isNull);
        expect(_state(container).linkedSeedConsumed, isFalse);
      },
    );

    test(
      'a return from another account is refused and leaves the new account empty',
      () {
        final container = _container();
        enterAll(container);
        final saved = _controller(container).captureReturn()!;

        _setUser(container, 'account-2');

        expect(_controller(container).restoreReturn(saved), isFalse);
        expect(_state(container).scope, isNull);
        expect(_state(container).accountId, 'account-2');
      },
    );

    test('a return cannot be restored while signed out', () {
      final container = _container();
      enterAll(container);
      final saved = _controller(container).captureReturn()!;

      _setUser(container, null);

      expect(_controller(container).restoreReturn(saved), isFalse);
      expect(_state(container).scope, isNull);
    });

    test('no return state is captured while signed out', () {
      final container = _container();
      enterAll(container);
      _setUser(container, null);

      expect(_controller(container).captureReturn(), isNull);
    });
  });
}
