import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../widgets/shell_plain_back_button.dart';
import 'unsaved_draft.dart';
import '../../l10n/app_localizations.dart';

/// Optional hook before opening pet detail (compact Care profile return, 02C).
final beforeOpenPetDetailProvider =
    Provider<void Function(BuildContext context)?>((ref) => null);

/// Optional hook before stack pop on shell back (compact Care snapshot cleanup).
final beforeShellPopProvider = Provider<void Function(BuildContext context)?>(
  (ref) => null,
);

/// Optional hook before `context.go` fallback navigation (compact Care restore).
final beforeShellGoFallbackProvider =
    Provider<void Function(BuildContext context, String fallback)?>(
      (ref) => null,
    );

/// Canonical in-app `returnTo` handling for experience shell back navigation.
///
/// See `docs/design/system.md` §6.6 — Sub-screen back navigation.
///
/// **Push-first rule:** open detail screens with [context.push] and attach
/// `returnTo = currentShellLocation(context)`. Receiving screens pop when the
/// stack allows; otherwise fall back to `returnTo`, then explicit `backPath` /
/// section root. Reserve [GoRouter.go] for tab/section switches and deep-link
/// recovery when there is no stack to pop.

/// Account hub — default fallback for Help / Subscription when `returnTo` is absent.
const accountHubLocation = '/account';

/// Paths that are valid URLs but must not be used as shell `returnTo` targets
/// (post-login resolve, landing correction, or back-navigation fallbacks).
const nonNavigableShellReturnPaths = {'/', '/app/resolve', '/landing'};

/// Collapses redundant trailing slashes for non-navigable root checks only.
String shellReturnPathForNonNavigableCheck(String pathOnly) {
  if (pathOnly == '/') return pathOnly;
  var normalized = pathOnly;
  while (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.substring(0, normalized.length - 1);
  }
  return normalized;
}

/// Parses a safe in-app return path from a `returnTo` query parameter.
///
/// Rejects empty values, protocol-relative paths, external URLs, malformed
/// encodings, non-navigable roots ([nonNavigableShellReturnPaths]), and
/// trailing whitespace.
String? parseShellReturnTo(String? raw) {
  if (raw == null || raw.isEmpty) return null;
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return null;

  String decoded;
  try {
    decoded = Uri.decodeComponent(trimmed);
  } on Object {
    return null;
  }

  decoded = decoded.trim();
  if (decoded.isEmpty) return null;
  if (!decoded.startsWith('/') || decoded.startsWith('//')) return null;
  if (decoded.contains('://')) return null;

  final pathOnly = decoded.split('?').first.split('#').first;
  if (nonNavigableShellReturnPaths.contains(
    shellReturnPathForNonNavigableCheck(pathOnly),
  )) {
    return null;
  }

  return decoded;
}

/// Encodes [path] for use as a `returnTo` query value.
String encodeShellReturnTo(String path) {
  return Uri.encodeComponent(path);
}

/// Reads `returnTo` from [state] when present and safe.
String? shellReturnToFromState(GoRouterState state) {
  return parseShellReturnTo(state.uri.queryParameters['returnTo']);
}

/// Current in-app location (path + query) for propagation to child routes.
String currentShellLocation(BuildContext context) {
  final uri = GoRouterState.of(context).uri;
  final path = uri.path;
  final query = uri.query;
  return query.isEmpty ? path : '$path?$query';
}

/// Like [currentShellLocation] when [context] is under [GoRouter]; otherwise null.
String? tryCurrentShellLocation(BuildContext context) {
  try {
    return currentShellLocation(context);
  } on Object {
    return null;
  }
}

/// Resolves the fallback route when the navigation stack cannot pop.
String shellFallbackReturnPath({
  String? explicitBackPath,
  String? returnTo,
  required String defaultPath,
}) {
  return returnTo ?? explicitBackPath ?? defaultPath;
}

/// Back closes an open inline editor first; the next Back leaves the screen.
bool _dismissesDraft(BuildContext context) {
  try {
    final draft = ProviderScope.containerOf(
      context,
      listen: false,
    ).read(unsavedDraftProvider);
    if (!draft.isInFront) return false;
    unawaited(draft.leave(context));
    return true;
  } on StateError {
    // Routes built without a ProviderScope have no draft.
    return false;
  }
}

/// Shell back: pop when history exists; otherwise navigate to fallback.
void handleShellBack(
  BuildContext context, {
  String? backPath,
  String? returnTo,
  required String defaultPath,
  bool forceBackPath = false,
}) {
  if (_dismissesDraft(context)) return;
  final fallback = shellFallbackReturnPath(
    explicitBackPath: backPath,
    returnTo: returnTo,
    defaultPath: defaultPath,
  );

  if (backPath != null && forceBackPath) {
    context.go(backPath);
    return;
  }
  if (context.canPop()) {
    try {
      ProviderScope.containerOf(
        context,
        listen: false,
      ).read(beforeShellPopProvider)?.call(context);
    } on Object {
      // Routes built without a ProviderScope skip compact Care cleanup.
    }
    context.pop();
    return;
  }
  try {
    ProviderScope.containerOf(
      context,
      listen: false,
    ).read(beforeShellGoFallbackProvider)?.call(context, fallback);
  } on Object {
    // Routes built without a ProviderScope (unit tests) skip compact Care restore.
  }
  context.go(fallback);
}

/// Query parameter for multi-select pet chips on global All care (`/pc/events`).
const globalAllCarePetQueryParam = 'pet';

/// Builds `/pc/events` with optional `?pet=` and encoded `returnTo`.
String globalAllCareLocation({
  Iterable<String> petIds = const [],
  String? returnTo,
  Map<String, String> baseQuery = const {},
}) {
  final params = Map<String, String>.from(baseQuery);
  params.remove(globalAllCarePetQueryParam);
  final sorted = petIds.toSet().toList()..sort();
  if (sorted.isNotEmpty) {
    params[globalAllCarePetQueryParam] = sorted.join(',');
  }
  final safeReturnTo = parseShellReturnTo(returnTo);
  if (safeReturnTo != null) {
    params['returnTo'] = safeReturnTo;
  }
  return Uri(
    path: '/pc/events',
    queryParameters: params.isEmpty ? null : params,
  ).toString();
}

/// Builds `/pet/:id` with optional encoded `returnTo`.
String petDetailLocation(String petId, {String? returnTo}) {
  if (returnTo == null || returnTo.isEmpty) {
    return '/pet/$petId';
  }
  return '/pet/$petId?returnTo=${encodeShellReturnTo(returnTo)}';
}

/// Builds `/pet/:id<subPath>` (e.g. `/timeline`) preserving encoded `returnTo`.
String petProfileSubLocation(String petId, String subPath, {String? returnTo}) {
  assert(subPath.startsWith('/'));
  final base = '/pet/$petId$subPath';
  final safe = parseShellReturnTo(returnTo);
  if (safe == null) return base;
  return '$base?returnTo=${encodeShellReturnTo(safe)}';
}

/// Opens a manage-pets sub-route under `/pet/:id`, forwarding `returnTo`.
void pushPetProfileSub(BuildContext context, String petId, String subPath) {
  final returnTo = shellReturnToFromState(GoRouterState.of(context));
  context.push(petProfileSubLocation(petId, subPath, returnTo: returnTo));
}

/// Opens pet detail preserving the current screen as `returnTo`.
void openPetDetail(BuildContext context, String petId) {
  try {
    ProviderScope.containerOf(
      context,
      listen: false,
    ).read(beforeOpenPetDetailProvider)?.call(context);
  } on Object {
    // Routes built without a ProviderScope skip compact Care capture.
  }
  final returnTo = currentShellLocation(context);
  context.push(petDetailLocation(petId, returnTo: returnTo));
}

/// Builds `/pc/vets/:vetId` with optional encoded `returnTo`.
String vetDetailLocation(String vetId, {String? returnTo}) {
  final base = '/pc/vets/$vetId';
  if (returnTo == null || returnTo.isEmpty) {
    return base;
  }
  return '$base?returnTo=${encodeShellReturnTo(returnTo)}';
}

/// Opens vet team detail preserving the current screen as `returnTo`.
void openVetDetail(BuildContext context, String vetId) {
  final returnTo = currentShellLocation(context);
  context.push(vetDetailLocation(vetId, returnTo: returnTo));
}

/// Builds `/pc/away/:absenceId` with optional encoded `returnTo`.
String awayPlanDetailLocation(String absenceId, {String? returnTo}) {
  final base = '/pc/away/$absenceId';
  if (returnTo == null || returnTo.isEmpty) {
    return base;
  }
  return '$base?returnTo=${encodeShellReturnTo(returnTo)}';
}

/// Opens away plan detail preserving the current screen as `returnTo`.
void openAwayPlanDetail(BuildContext context, String absenceId) {
  final returnTo = currentShellLocation(context);
  context.push(awayPlanDetailLocation(absenceId, returnTo: returnTo));
}

/// Builds `/pc/away/:absenceId/pets/:petId` with optional encoded `returnTo`.
String petAwayPlanLocation(String absenceId, String petId, {String? returnTo}) {
  final base = '/pc/away/$absenceId/pets/$petId';
  if (returnTo == null || returnTo.isEmpty) {
    return base;
  }
  return '$base?returnTo=${encodeShellReturnTo(returnTo)}';
}

/// Opens one pet's away plan preserving the current screen as `returnTo`.
void openPetAwayPlan(BuildContext context, String absenceId, String petId) {
  final returnTo = currentShellLocation(context);
  context.push(petAwayPlanLocation(absenceId, petId, returnTo: returnTo));
}

/// Replaces the route with pet detail, preserving `returnTo` from the current
/// route when present (e.g. after save on edit).
void goToPetDetail(BuildContext context, String petId) {
  final returnTo = shellReturnToFromState(GoRouterState.of(context));
  context.go(petDetailLocation(petId, returnTo: returnTo));
}

/// `backPath` for pet sub-screens (timeline, events, etc.).
String petDetailBackPath(BuildContext context, String petId) {
  final returnTo = shellReturnToFromState(GoRouterState.of(context));
  return petDetailLocation(petId, returnTo: returnTo);
}

/// Builds `/pet/:petId/events/:entryId` with optional encoded `returnTo`.
String petEventViewLocation(String petId, String entryId, {String? returnTo}) {
  final base = '/pet/$petId/events/$entryId';
  if (returnTo == null || returnTo.isEmpty) {
    return base;
  }
  return '$base?returnTo=${encodeShellReturnTo(returnTo)}';
}

/// Opens care item detail preserving the current screen as `returnTo`.
void openPetEventView(
  BuildContext context, {
  required String petId,
  required String entryId,
}) {
  final returnTo = currentShellLocation(context);
  context.push(petEventViewLocation(petId, entryId, returnTo: returnTo));
}

/// Replaces the route with care item detail, preserving `returnTo` from the
/// current route when present (e.g. after save on edit when the stack is empty).
void goToPetEventView(
  BuildContext context, {
  required String petId,
  required String entryId,
}) {
  final returnTo = shellReturnToFromState(GoRouterState.of(context));
  context.go(petEventViewLocation(petId, entryId, returnTo: returnTo));
}

/// Returns to care item detail after edit: pop when pushed; otherwise go with
/// forwarded `returnTo`.
void returnToPetEventView(
  BuildContext context, {
  required String petId,
  required String entryId,
}) {
  if (context.canPop()) {
    context.pop();
    return;
  }
  goToPetEventView(context, petId: petId, entryId: entryId);
}

/// Builds `/pet/:petId/events/:entryId/occurrences/:occurrenceId` (occurrence
/// screen, D-CIE-029) with optional `focus` and encoded `returnTo`.
String occurrenceScreenLocation(
  String petId,
  String entryId,
  String occurrenceId, {
  String? focus,
  String? returnTo,
  String? source,
}) {
  final query = <String>[
    if (focus != null) 'focus=$focus',
    if (source != null && source.isNotEmpty) 'source=$source',
    if (returnTo != null && returnTo.isNotEmpty)
      'returnTo=${encodeShellReturnTo(returnTo)}',
  ];
  final base = '/pet/$petId/events/$entryId/occurrences/$occurrenceId';
  return query.isEmpty ? base : '$base?${query.join('&')}';
}

/// Opens the occurrence screen preserving the current screen as `returnTo`.
void openOccurrenceScreen(
  BuildContext context, {
  required String petId,
  required String entryId,
  required String occurrenceId,
  String? focus,
  String? source,
}) {
  context.push(
    occurrenceScreenLocation(
      petId,
      entryId,
      occurrenceId,
      focus: focus,
      source: source,
      returnTo: currentShellLocation(context),
    ),
  );
}

/// Replaces the current Care date route (chronological neighbour nav, R-020).
void replaceOccurrenceScreen(
  BuildContext context, {
  required String petId,
  required String entryId,
  required String occurrenceId,
  String? focus,
  String? source,
}) {
  final router = GoRouter.of(context);
  final current = router.routerDelegate.currentConfiguration.uri;
  final preservedReturnTo = current.queryParameters['returnTo'];
  context.go(
    occurrenceScreenLocation(
      petId,
      entryId,
      occurrenceId,
      focus: focus,
      source: source,
      returnTo: preservedReturnTo ?? currentShellLocation(context),
    ),
  );
}

String helpLocation({String? returnTo}) {
  final safe = parseShellReturnTo(returnTo);
  if (safe == null) return '/help';
  return '/help?returnTo=${encodeShellReturnTo(safe)}';
}

String subscriptionLocation({String? returnTo}) {
  final safe = parseShellReturnTo(returnTo);
  if (safe == null) return '/subscription';
  return '/subscription?returnTo=${encodeShellReturnTo(safe)}';
}

void openHelp(BuildContext context) {
  context.push(helpLocation(returnTo: currentShellLocation(context)));
}

void openSubscription(BuildContext context) {
  context.push(subscriptionLocation(returnTo: currentShellLocation(context)));
}

/// 48×48 back control for full-screen routes outside [ExperienceShellScaffold].
class ShellSubscreenBackButton extends StatelessWidget {
  const ShellSubscreenBackButton({
    super.key,
    this.defaultPath = accountHubLocation,
    this.semanticsLabel,
  });

  final String defaultPath;
  final String? semanticsLabel;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final returnTo = shellReturnToFromState(GoRouterState.of(context));
    final label = semanticsLabel ?? l.backToAccount;
    return ShellPlainBackButton(
      accessibleLabel: label,
      onPressed: () => handleShellBack(
        context,
        returnTo: returnTo,
        defaultPath: defaultPath,
      ),
    );
  }
}
