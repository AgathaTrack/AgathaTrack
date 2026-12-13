import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../contracts/care_scope_state.dart';

/// Care-origin return captured only for an add-care route in this session.
class CareOriginPendingEntry {
  const CareOriginPendingEntry({
    required this.saved,
    required this.careAddPath,
  });

  final CareReturnState saved;

  /// `/care/add` or `/pet/:petId/care/add` (no query).
  final String careAddPath;

  bool matchesPath(String path) => careAddPath == path;
}

/// Session-local Care-origin return for dock add-care only (#2979, 02D).
class CareOriginPending extends Notifier<CareOriginPendingEntry?> {
  @override
  CareOriginPendingEntry? build() {
    ref.watch(careScopeAccountIdProvider);
    ref.watch(careScopeSessionEpochProvider);
    return null;
  }

  void captureForAddCare({
    required CareReturnState? saved,
    required String careAddPath,
  }) {
    if (saved == null) {
      state = null;
      return;
    }
    state = CareOriginPendingEntry(saved: saved, careAddPath: careAddPath);
  }

  CareOriginPendingEntry? peek() => state;

  CareOriginPendingEntry? takeForPath(String path) {
    final entry = state;
    if (entry == null || !entry.matchesPath(path)) return null;
    state = null;
    return entry;
  }

  void abandon() => state = null;
}

final careOriginPendingProvider =
    NotifierProvider<CareOriginPending, CareOriginPendingEntry?>(
      CareOriginPending.new,
    );
