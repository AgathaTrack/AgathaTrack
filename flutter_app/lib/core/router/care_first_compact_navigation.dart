import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/care_first_compact_flag.dart';
import '../../features/experience/presentation/config/pet_care_primary_destinations.dart';

/// Width- and flag-aware redirect for legacy dashboard home on compact Care-first.
String? redirectPetCareHomeForCareFirstCompact(BuildContext context) {
  final width = MediaQuery.sizeOf(context).width;
  final container = ProviderScope.containerOf(context, listen: false);
  final flag = container.read(careFirstCompactEnabledProvider);
  if (!PetCarePrimaryDestinations.usesCareFirstCompactShell(
    flagEnabled: flag,
    width: width,
  )) {
    return null;
  }
  return '/pc/events';
}

/// Maps post-login or onboarding targets to Care on All when the pilot shell applies.
String applyCareFirstCompactLandingPath({
  required String path,
  required bool flagEnabled,
  required double width,
}) {
  if (path != '/pc/home') return path;
  if (!PetCarePrimaryDestinations.usesCareFirstCompactShell(
    flagEnabled: flagEnabled,
    width: width,
  )) {
    return path;
  }
  return '/pc/events';
}
