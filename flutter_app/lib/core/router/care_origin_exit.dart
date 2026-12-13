import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Optional handler for leaving the care add form back to compact Care (#2979).
///
/// Registered from the experience layer in `main.dart` so health_tracking does
/// not import experience directly.
typedef CareOriginExitHandler =
    bool Function(BuildContext context, WidgetRef ref);

final careOriginExitProvider = Provider<CareOriginExitHandler?>((ref) => null);
