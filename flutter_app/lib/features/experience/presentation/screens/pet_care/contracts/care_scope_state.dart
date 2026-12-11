/// Route and session scope state for compact Care (#2974, 01A).
///
/// The scope is local to the Care route and session. It is held by
/// [careScopeControllerProvider], which is rebuilt, and so cleared, on sign-out
/// and on account switch. It never stores pet data. 02A owns list-filter widgets
/// and 02C owns profile and scroll restoration; this file defines only the
/// scope, the scope-change event and the return state they consume.
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/features/auth/auth.dart';

import 'care_scope_contract.dart';

/// Account the scope state belongs to. `null` when signed out. Overridable in
/// tests.
final careScopeAccountIdProvider = Provider<String?>(
  (ref) => ref.watch(authProvider).user?.id,
);

/// Counts authenticated session boundaries. It advances on every change of the
/// signed-in user id, read from [authProvider] directly.
///
/// The listener must sit on [authProvider] and not on the derived
/// [careScopeAccountIdProvider]: a derived provider is re-evaluated only on read,
/// so a sign-out followed by a sign-in to the same account with no read in
/// between would look like no change. [authProvider] notifies on every state
/// assignment, so both transitions are counted. That includes sign-out (to
/// `null`) and a later sign-in to the same account (#2974, Copilot review).
class CareScopeSessionEpoch extends Notifier<int> {
  @override
  int build() {
    ref.listen<AuthState>(authProvider, (previous, next) {
      if (previous?.user?.id != next.user?.id) state = state + 1;
    });
    return 0;
  }
}

final careScopeSessionEpochProvider =
    NotifierProvider<CareScopeSessionEpoch, int>(CareScopeSessionEpoch.new);

/// Why the scope changed.
enum CareScopeChangeSource {
  /// A `?pet=` link resolved on route entry.
  link,

  /// The compact selector picked All or a pet.
  selector,

  /// A list-filter change while on All. Never changes the selected pet.
  listFilter,

  /// A refresh dropped an ineligible pet or inaccessible filter IDs.
  reconcile,

  /// A linked list filter was cleared; the link is not reapplied this entry.
  linkCleared,
}

/// A change of resolved scope, emitted only when the scope actually changes.
class CareScopeChange {
  const CareScopeChange({
    required this.from,
    required this.to,
    required this.source,
  });

  /// Null when no scope had resolved before this change.
  final CareScope? from;
  final CareScope to;
  final CareScopeChangeSource source;
}

/// The Care-origin return state. Captured before leaving Care for a profile or
/// record, and restored on an in-session return. A restore never reseeds a
/// linked list filter that was cleared in the route entry.
///
/// It is bound to the account and session that captured it. A restore into any
/// other account or session is refused. That includes sign-out followed by a
/// sign-in to the same account.
class CareReturnState {
  const CareReturnState({
    required this.scope,
    required this.accountId,
    required this.sessionEpoch,
    this.linkedSeedConsumed = false,
  });

  /// The resolved scope, including All with a one-pet list filter.
  final CareScope scope;

  /// Account that captured the state.
  final String accountId;

  /// Session that captured the state. See [CareScopeSessionEpoch].
  final int sessionEpoch;

  /// True once the linked list filter was cleared in this route entry.
  final bool linkedSeedConsumed;
}

/// Scope state for the current account and route session.
class CareScopeState {
  const CareScopeState({
    this.scope,
    this.linkedSeedConsumed = false,
    this.accountId,
    this.sessionEpoch = 0,
  });

  /// Null until a link or selection resolves the scope.
  final CareScope? scope;

  /// See [CareReturnState.linkedSeedConsumed].
  final bool linkedSeedConsumed;

  /// Account this state belongs to. A different account gets a fresh state.
  final String? accountId;

  /// Session this state belongs to. See [CareScopeSessionEpoch].
  final int sessionEpoch;

  CareScopeState _copy({CareScope? scope, bool? linkedSeedConsumed}) =>
      CareScopeState(
        scope: scope ?? this.scope,
        linkedSeedConsumed: linkedSeedConsumed ?? this.linkedSeedConsumed,
        accountId: accountId,
        sessionEpoch: sessionEpoch,
      );
}

/// Route-local scope controller. Rebuilds when the account or session changes,
/// which clears the previous scope. Scope changes are returned as
/// [CareScopeChange] events; no-op changes return null.
class CareScopeController extends Notifier<CareScopeState> {
  @override
  CareScopeState build() {
    final accountId = ref.watch(careScopeAccountIdProvider);
    final sessionEpoch = ref.watch(careScopeSessionEpochProvider);
    return CareScopeState(accountId: accountId, sessionEpoch: sessionEpoch);
  }

  /// Starts a route entry from a resolved `?pet=` link. Resets the linked-seed
  /// flag, so this entry may seed the list once. A pending link changes
  /// nothing. Returns the change when the scope changed.
  CareScopeChange? enterFromLink(CareScopeLinkOutcome outcome) {
    final resolved = outcome.scope;
    if (resolved == null) return null;
    // A multi-ID link seeds the All list filter; the outcome carries the seed
    // separately from the scope.
    final next =
        resolved.kind == CareScopeKind.all &&
            outcome.seededListFilter.isNotEmpty
        ? CareScope.all(listFilter: outcome.seededListFilter)
        : resolved;
    final previous = state.scope;
    state = CareScopeState(
      scope: next,
      accountId: state.accountId,
      sessionEpoch: state.sessionEpoch,
    );
    return _event(previous, next, CareScopeChangeSource.link);
  }

  /// Selector choice: All or one pet. Keeps no list seed.
  CareScopeChange? select(CareScope next) {
    return _set(next, CareScopeChangeSource.selector);
  }

  /// List filter change on All. A pet selection is not changed by list filters.
  CareScopeChange? setListFilter(Set<String> petIds) {
    final current = state.scope;
    if (current == null || current.kind != CareScopeKind.all) return null;
    return _set(
      CareScope.all(listFilter: petIds),
      CareScopeChangeSource.listFilter,
    );
  }

  /// Clears the linked list filter and marks the entry, so a later return or
  /// rebuild never reseeds it.
  CareScopeChange? clearLinkedListFilter() {
    final current = state.scope;
    if (current == null || current.kind != CareScopeKind.all) return null;
    final next = CareScope.all();
    state = state._copy(scope: next, linkedSeedConsumed: true);
    return _event(current, next, CareScopeChangeSource.linkCleared);
  }

  /// Applies the post-refresh rule: falls back to All and drops inaccessible
  /// IDs. Does nothing while [eligibleLoaded] is false or on error.
  CareScopeChange? reconcile({
    required List<String> eligiblePetIds,
    required bool eligibleLoaded,
  }) {
    final current = state.scope;
    if (current == null) return null;
    final next = reconcileCareScope(
      scope: current,
      eligiblePetIds: eligiblePetIds,
      eligibleLoaded: eligibleLoaded,
    );
    return _set(next, CareScopeChangeSource.reconcile);
  }

  /// Captures the return state before leaving Care. Null while unresolved, while
  /// signed out, or when the held scope belongs to an earlier session.
  CareReturnState? captureReturn() {
    final scope = state.scope;
    final accountId = ref.read(careScopeAccountIdProvider);
    final sessionEpoch = ref.read(careScopeSessionEpochProvider);
    if (scope == null || accountId == null) return null;
    if (state.accountId != accountId || state.sessionEpoch != sessionEpoch) {
      return null;
    }
    return CareReturnState(
      scope: scope,
      accountId: accountId,
      sessionEpoch: sessionEpoch,
      linkedSeedConsumed: state.linkedSeedConsumed,
    );
  }

  /// Restores a captured return state without reseeding a linked filter.
  ///
  /// Returns false, and changes nothing, unless [saved] was captured in the
  /// current account and session. The live account and epoch are read here, not
  /// the cached [state], so a stale state from before a sign-out or an account
  /// switch is discarded.
  bool restoreReturn(CareReturnState saved) {
    final accountId = ref.read(careScopeAccountIdProvider);
    final sessionEpoch = ref.read(careScopeSessionEpochProvider);
    if (accountId == null ||
        saved.accountId != accountId ||
        saved.sessionEpoch != sessionEpoch) {
      return false;
    }
    state = CareScopeState(
      scope: saved.scope,
      linkedSeedConsumed: saved.linkedSeedConsumed,
      accountId: accountId,
      sessionEpoch: sessionEpoch,
    );
    return true;
  }

  CareScopeChange? _set(CareScope next, CareScopeChangeSource source) {
    final previous = state.scope;
    if (previous == next) return null;
    state = state._copy(scope: next);
    return _event(previous, next, source);
  }

  CareScopeChange? _event(
    CareScope? from,
    CareScope to,
    CareScopeChangeSource source,
  ) {
    if (from == to) return null;
    return CareScopeChange(from: from, to: to, source: source);
  }
}

final careScopeControllerProvider =
    NotifierProvider<CareScopeController, CareScopeState>(
      CareScopeController.new,
    );
