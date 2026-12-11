import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Compact Care-first rollout switch (#2974, umbrella #2973).
///
/// Default **off**. Overridable in tests with `ProviderScope` overrides and in
/// explicit pilot builds. Owners: #2982 (03) activates the shell behaviour and
/// writes the pilot build instructions; #2974's release default is owned by 04.
/// Flag off, or width 600 and above, keeps the existing list-only Care behaviour.
final careFirstCompactEnabledProvider = Provider<bool>((ref) => false);
