import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Compact Care-first rollout switch (#2974, umbrella #2973).
///
/// Default **off**. Pilot builds enable the compile-time define:
/// `flutter run -d chrome --dart-define=CARE_FIRST_COMPACT=true`
/// (same for `flutter build web` and native `flutter test` when needed).
/// Tests override with `careFirstCompactEnabledProvider.overrideWithValue`.
/// #2982 activates shell behaviour at compact widths; release default is #2981 (04).
/// Flag off, or width 600 and above, keeps the existing five-tab compact shell.
const careFirstCompactCompileTimeFlag = bool.fromEnvironment(
  'CARE_FIRST_COMPACT',
  defaultValue: false,
);

final careFirstCompactEnabledProvider = Provider<bool>(
  (ref) => careFirstCompactCompileTimeFlag,
);
