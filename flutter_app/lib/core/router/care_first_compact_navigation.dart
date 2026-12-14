import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../config/care_first_compact_flag.dart';
import '../layout/pet_care_viewport.dart';

/// Width- and flag-aware redirect for legacy dashboard home on compact Care-first.
String? redirectPetCareHomeForCareFirstCompact(
  BuildContext context,
  GoRouterState state,
) {
  final width = MediaQuery.sizeOf(context).width;
  final container = ProviderScope.containerOf(context, listen: false);
  final flag = container.read(careFirstCompactEnabledProvider);
  if (!flag || !PetCareViewport.isCompact(width)) {
    return null;
  }
  return careFirstCompactEventsLocationFromHome(state.uri);
}

/// Target `/pc/events` for a legacy `/pc/home` URI, preserving query parameters.
String careFirstCompactEventsLocationFromHome(Uri homeUri) {
  if (homeUri.queryParameters.isEmpty) return '/pc/events';
  return Uri(
    path: '/pc/events',
    queryParameters: homeUri.queryParameters,
  ).toString();
}

/// Maps post-login or onboarding targets to Care on All when the pilot shell applies.
String applyCareFirstCompactLandingPath({
  required String path,
  required bool flagEnabled,
  required double width,
}) {
  final uri = Uri.parse(path);
  if (uri.path != '/pc/home') return path;
  if (!flagEnabled || !PetCareViewport.isCompact(width)) {
    return path;
  }
  return careFirstCompactEventsLocationFromHome(uri);
}
