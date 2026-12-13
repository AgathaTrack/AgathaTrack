import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../../../core/router/care_origin_add.dart';
import '../../../../../../core/router/shell_return_navigation.dart';
import '../contracts/care_scope_contract.dart';
import 'care_origin_pending_provider.dart';
import '../contracts/care_scope_state.dart';

/// Add-care location with shell [returnTo] and Care-origin marker.
String careAddLocation({String? petId, required String returnTo}) {
  final path = careAddPathOnly(petId: petId);
  return '$path?${careOriginAddQueryParam}=1&returnTo=${encodeShellReturnTo(returnTo)}';
}

/// Opens add-care from compact Care; binds pending return to that route only.
void openNewCareFromCare(
  BuildContext context,
  WidgetRef ref, {
  required CareScope scope,
}) {
  final returnTo = currentShellLocation(context);
  final petId = scope.kind == CareScopeKind.pet ? scope.petId : null;
  final path = careAddPathOnly(petId: petId);
  final saved = ref.read(careScopeControllerProvider.notifier).captureReturn();
  ref
      .read(careOriginPendingProvider.notifier)
      .captureForAddCare(saved: saved, careAddPath: path);
  context.push(careAddLocation(petId: petId, returnTo: returnTo));
}

/// Clears a pending Care-origin add when the route is abandoned without restore.
void abandonCareOriginAdd(WidgetRef ref, GoRouterState routerState) {
  if (!isCareOriginAddRoute(routerState)) return;
  final pending = ref.read(careOriginPendingProvider);
  if (pending == null) return;
  if (!pending.matchesPath(routerState.uri.path)) return;
  ref.read(careOriginPendingProvider.notifier).abandon();
}

/// Restores Care scope when exiting an add-care route launched from the dock.
bool finishCareOriginReturn(BuildContext context, WidgetRef ref) {
  final routerState = GoRouterState.of(context);
  if (!isCareOriginAddRoute(routerState, entryId: null)) return false;

  final entry = ref
      .read(careOriginPendingProvider.notifier)
      .takeForPath(routerState.uri.path);
  if (entry == null) return false;

  ref.read(careScopeControllerProvider.notifier).restoreReturn(entry.saved);
  final returnTo = shellReturnToFromState(routerState);
  handleShellBack(context, returnTo: returnTo, defaultPath: '/pc/events');
  return true;
}
