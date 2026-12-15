import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Compact Care-first rollout switch (#2974, umbrella #2973).
///
/// Default **on** (#2981, 04). Override the compile-time define when needed:
/// `--dart-define=CARE_FIRST_COMPACT=false` rolls back the compact Care-first
/// shell for a build; `--dart-define=CARE_FIRST_COMPACT=true` is redundant with
/// the shipped default but keeps pilot scripts explicit.
/// Tests override with `careFirstCompactEnabledProvider.overrideWithValue`.
/// Production rollback: revert this default to off and ship a release or hotfix.
/// Flag off below 600px keeps the legacy five-tab compact shell; width ≥600 is
/// unchanged regardless of flag.
const careFirstCompactCompileTimeFlag = bool.fromEnvironment(
  'CARE_FIRST_COMPACT',
  defaultValue: true,
);

final careFirstCompactEnabledProvider = Provider<bool>(
  (ref) => careFirstCompactCompileTimeFlag,
);
