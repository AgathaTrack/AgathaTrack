import 'package:go_router/go_router.dart';

import 'invite_return.dart';
import 'shell_return_navigation.dart';

/// Target after successful sign-in on `/landing`, preserving invite or shell `returnTo`.
String postLoginResolveLocation(GoRouterState state) {
  return postLoginResolveLocationFromUri(state.uri);
}

String postLoginResolveLocationFromUri(Uri uri) {
  final raw = uri.queryParameters['returnTo'];
  final invite = parseInviteReturnTo(raw);
  if (invite != null) {
    return appendInviteReturnQuery('/app/resolve', raw);
  }
  final shell = parseShellReturnTo(raw);
  if (shell != null) {
    return '/app/resolve?returnTo=${encodeShellReturnTo(shell)}';
  }
  return '/app/resolve';
}
