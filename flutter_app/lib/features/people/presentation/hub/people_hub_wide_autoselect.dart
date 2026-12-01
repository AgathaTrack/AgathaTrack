import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../application/people_providers.dart';
import '../../domain/entities/roster.dart';
import 'people_hub_roster_navigation.dart';
import 'people_hub_route.dart';
import 'roster_hub_query.dart';

/// On wide index routes, selects the first roster contact so the detail pane is useful.
class PeopleHubWideAutoselect extends ConsumerStatefulWidget {
  const PeopleHubWideAutoselect({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<PeopleHubWideAutoselect> createState() =>
      _PeopleHubWideAutoselectState();
}

class _PeopleHubWideAutoselectState
    extends ConsumerState<PeopleHubWideAutoselect> {
  var _dispatchedForPath = '';

  @override
  Widget build(BuildContext context) {
    ref.listen<AsyncValue<Roster>>(rosterProvider, (previous, next) {
      next.whenData((roster) => _maybeSelectFirst(roster));
    });

    final roster = ref.watch(rosterProvider).valueOrNull;
    if (roster != null) {
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => _maybeSelectFirst(roster),
      );
    }

    return widget.child;
  }

  void _maybeSelectFirst(Roster roster) {
    if (!mounted) return;
    final state = GoRouterState.of(context);
    final path = state.uri.toString();
    if (_dispatchedForPath == path) return;

    final width = MediaQuery.sizeOf(context).width;
    if (width < peopleHubWideBreakpoint) return;
    if (!peopleHubIsIndexRoute(state)) return;
    if (peoplePersonIdFromState(state) != null) return;

    final hubQuery = RosterHubQuery.fromUri(state.uri);
    if (hubQuery.hasCollectionFilters) return;

    final firstId = firstPeopleHubContactId(roster, hubQuery);
    if (firstId == null) return;

    _dispatchedForPath = path;
    final params = hubQuery.toQueryParameters(base: state.uri.queryParameters);
    context.go(
      peopleHubNavigatePath(personId: firstId, queryParameters: params),
    );
  }
}
