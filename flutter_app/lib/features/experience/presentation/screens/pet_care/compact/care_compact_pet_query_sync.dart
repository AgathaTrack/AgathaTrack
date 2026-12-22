import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../care_list/global_events_pet_query.dart';
import '../contracts/care_scope_contract.dart';
import 'care_compact_filters.dart';

bool _samePetIdSet(Set<String> a, Set<String> b) =>
    a.length == b.length && a.containsAll(b);

/// Pet IDs to encode in `?pet=`. Omits a singleton [CareScope.listFilter] on All
/// so reload does not resolve as [CareScope.pet] (D-CIE-059).
Set<String> careCompactPetQueryIds(CareScope scope) {
  final ids = careCompactRailSelectedPetIds(scope);
  if (scope.kind == CareScopeKind.all && ids.length == 1) {
    return const {};
  }
  return ids;
}

/// Keeps `?pet=` on `/pc/events` aligned with compact scope (R-025, D-CIE-059).
void syncCareCompactPetQuery(
  BuildContext context,
  WidgetRef ref,
  CareScope scope,
) {
  final state = GoRouterState.of(context);
  final nextIds = careCompactPetQueryIds(scope);
  final currentIds = GlobalEventsPetQuery.petIdsFromUri(state.uri);
  if (_samePetIdSet(currentIds, nextIds)) return;

  final params = GlobalEventsPetQuery.petIdsToQueryParameters(
    nextIds,
    base: state.uri.queryParameters,
  );
  final raw = params[GlobalEventsPetQuery.queryParam] ?? '';
  final entry = ModalRoute.of(context) ?? context;
  ref.read(careCompactLinkEntriesProvider).consume(entry, raw);
  context.go(
    Uri(
      path: state.uri.path,
      queryParameters: params.isEmpty ? null : params,
    ).toString(),
  );
}
