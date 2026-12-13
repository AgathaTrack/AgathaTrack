import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../contracts/care_scope_state.dart';

/// Session-local Care-origin return captured before leaving `/pc/events` for
/// add-care, weight, or dock report flows (#2979, 02D).
class CareOriginPending extends Notifier<CareReturnState?> {
  @override
  CareReturnState? build() {
    ref.watch(careScopeAccountIdProvider);
    ref.watch(careScopeSessionEpochProvider);
    return null;
  }

  void capture(CareReturnState? saved) {
    state = saved;
  }

  CareReturnState? take() {
    final saved = state;
    state = null;
    return saved;
  }
}

final careOriginPendingProvider =
    NotifierProvider<CareOriginPending, CareReturnState?>(
      CareOriginPending.new,
    );
