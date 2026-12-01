import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/auth.dart';
import 'app_router.dart';
import 'invite_return.dart';
import 'post_login_resolve.dart';
import 'shell_return_navigation.dart';

/// Corrects shell `returnTo` after landing's built-in invite-only `context.go`.
final landingPostLoginCorrectionProvider = Provider<void>((ref) {
  ref.listen<AuthState>(authProvider, (prev, next) {
    if ((prev?.isLoggedIn ?? false) || !next.isLoggedIn) return;
    final router = ref.read(routerProvider);
    final landingUri = router.routerDelegate.currentConfiguration.uri;
    if (landingUri.path != '/landing') return;
    final raw = landingUri.queryParameters['returnTo'];
    if (parseInviteReturnTo(raw) != null) return;
    if (parseShellReturnTo(raw) == null) return;
    final target = postLoginResolveLocationFromUri(landingUri);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      router.go(target);
    });
  });
});
