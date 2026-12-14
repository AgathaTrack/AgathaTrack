import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/care_first_compact_flag.dart';
import '../../../../core/theme/app_color_tokens.dart';
import '../../../../l10n/app_localizations.dart';
import '../config/pet_care_primary_destinations.dart';
import '../screens/pet_care/care_actions_attention_provider.dart';
import 'pet_care_nav_attention_badge.dart';

/// Primary Guardian destinations on compact and touch-first screens.
class PetCareBottomNavigation extends ConsumerWidget {
  const PetCareBottomNavigation({super.key, required this.currentLocation});

  final String currentLocation;

  static const compactBreakpoint = PetCarePrimaryDestinations.compactBreakpoint;

  /// Icon size when the bar shows text labels (fits 390px EN/FR).
  static const bottomNavIconSize = 22.0;

  static bool isCompact(double width) =>
      PetCarePrimaryDestinations.isCompact(width);

  static bool supports(String path) =>
      PetCarePrimaryDestinations.supports(path);

  static int indexFor(String path, {bool careFirstCompact = false}) =>
      PetCarePrimaryDestinations.indexFor(
        path,
        careFirstCompact: careFirstCompact,
      );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final attentionCount = ref.watch(careActionsAttentionCountProvider);
    final width = MediaQuery.sizeOf(context).width;
    final careFirstCompact =
        PetCarePrimaryDestinations.usesCareFirstCompactShell(
          flagEnabled: ref.watch(careFirstCompactEnabledProvider),
          width: width,
        );
    final destinations = PetCarePrimaryDestinations.destinations(
      careFirstCompact: careFirstCompact,
    );
    final routePaths = PetCarePrimaryDestinations.routePaths(
      careFirstCompact: careFirstCompact,
    );
    return SafeArea(
      top: false,
      child: BottomNavigationBar(
        key: const Key('pet_care_bottom_navigation'),
        type: BottomNavigationBarType.fixed,
        currentIndex: PetCarePrimaryDestinations.indexFor(
          currentLocation,
          careFirstCompact: careFirstCompact,
        ),
        backgroundColor: AppColorTokens.surface,
        selectedItemColor: AppColorTokens.petCarePrimary,
        unselectedItemColor: theme.colorScheme.onSurfaceVariant,
        selectedFontSize: 11,
        unselectedFontSize: 11,
        showSelectedLabels: true,
        showUnselectedLabels: true,
        onTap: (index) => context.go(routePaths[index]),
        items: [
          for (final destination in destinations)
            BottomNavigationBarItem(
              icon: _BottomNavDestinationIcon(
                destination: destination,
                label: destination.shortLabelBuilder(l),
                selected: false,
                attentionCount: destination.route == '/pc/events'
                    ? attentionCount
                    : 0,
              ),
              activeIcon: _BottomNavDestinationIcon(
                destination: destination,
                label: destination.shortLabelBuilder(l),
                selected: true,
                attentionCount: destination.route == '/pc/events'
                    ? attentionCount
                    : 0,
              ),
              label: destination.shortLabelBuilder(l),
            ),
        ],
      ),
    );
  }
}

/// Semantics + touch target for each bottom bar destination (E2E + a11y).
class _BottomNavDestinationIcon extends StatelessWidget {
  const _BottomNavDestinationIcon({
    required this.destination,
    required this.label,
    required this.selected,
    required this.attentionCount,
  });

  final PetCarePrimaryDestination destination;
  final String label;
  final bool selected;
  final int attentionCount;

  @override
  Widget build(BuildContext context) {
    final icon = selected ? destination.selectedIcon : destination.icon;
    return Semantics(
      identifier: PetCarePrimaryDestinations.semanticsIdentifier(
        destination.route,
      ),
      button: true,
      label: label,
      child: SizedBox(
        width: 48,
        height: 40,
        child: Center(
          child: PetCareNavAttentionBadge(
            count: attentionCount,
            child: Icon(icon, size: PetCareBottomNavigation.bottomNavIconSize),
          ),
        ),
      ),
    );
  }
}
