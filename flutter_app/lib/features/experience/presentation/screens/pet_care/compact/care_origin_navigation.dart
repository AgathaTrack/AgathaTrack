import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../../../core/router/shell_return_navigation.dart';
import '../contracts/care_scope_contract.dart';
import 'care_origin_pending_provider.dart';
import '../contracts/care_scope_state.dart';

/// Encodes [returnTo] on a care add path.
String careAddLocation({String? petId, required String returnTo}) {
  final base = petId == null ? '/care/add' : '/pet/$petId/care/add';
  return '$base?returnTo=${encodeShellReturnTo(returnTo)}';
}

void captureCareOrigin(WidgetRef ref) {
  final saved =
      ref.read(careScopeControllerProvider.notifier).captureReturn();
  ref.read(careOriginPendingProvider.notifier).capture(saved);
}

/// Opens the add-care form from compact Care, preserving scope for return.
void openNewCareFromCare(
  BuildContext context,
  WidgetRef ref, {
  required CareScope scope,
}) {
  captureCareOrigin(ref);
  final returnTo = currentShellLocation(context);
  final petId = scope.kind == CareScopeKind.pet ? scope.petId : null;
  context.push(careAddLocation(petId: petId, returnTo: returnTo));
}

/// Restores a captured Care-origin scope and returns to Care when [pending] is
/// set. Returns whether navigation was handled.
bool finishCareOriginReturn(
  BuildContext context,
  WidgetRef ref, {
  CareReturnState? pending,
}) {
  final saved =
      pending ?? ref.read(careOriginPendingProvider.notifier).take();
  if (saved == null) return false;
  ref.read(careScopeControllerProvider.notifier).restoreReturn(saved);
  final returnTo = shellReturnToFromState(GoRouterState.of(context));
  handleShellBack(
    context,
    returnTo: returnTo,
    defaultPath: '/pc/events',
  );
  return true;
}