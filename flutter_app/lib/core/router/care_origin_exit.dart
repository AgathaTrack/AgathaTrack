import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// Optional handler for leaving the care add form back to compact Care (#2979).
typedef CareOriginExitHandler =
    bool Function(BuildContext context, WidgetRef ref);

/// Clears a pending Care-origin add when the add form route is disposed.
typedef CareOriginAbandonHandler =
    void Function(WidgetRef ref, GoRouterState routerState);

final careOriginExitProvider = Provider<CareOriginExitHandler?>((ref) => null);

final careOriginAbandonProvider = Provider<CareOriginAbandonHandler?>(
  (ref) => null,
);
