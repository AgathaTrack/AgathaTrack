import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/app_color_tokens.dart';
import '../../../../core/widgets/app_logo_title.dart';
import '../../../../l10n/app_localizations.dart';
import '../../domain/entities/app_experience.dart';
import '../config/pet_care_primary_destinations.dart';
import '../screens/pet_care/care_actions_attention_provider.dart';
import 'experience_workspace_toggle.dart';
import 'pet_care_nav_attention_badge.dart';

/// Leading navigation rail for Guardian workspace on medium widths (600–839px).
class PetCareNavigationRail extends ConsumerWidget {
  const PetCareNavigationRail({super.key, required this.currentLocation});

  final String currentLocation;

  static const width = 120.0;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final destinations = PetCarePrimaryDestinations.destinations();
    final selectedIndex = PetCarePrimaryDestinations.indexFor(currentLocation);
    final attentionCount = ref.watch(careActionsAttentionCountProvider);

    return Semantics(
      identifier: 'pet_care_navigation_rail',
      container: true,
      child: SizedBox(
        key: const Key('pet_care_navigation_rail'),
        width: width,
        child: NavigationRail(
          selectedIndex: selectedIndex,
          labelType: NavigationRailLabelType.all,
          backgroundColor: AppColorTokens.surface,
          indicatorColor: AppColorTokens.petCarePrimary.withValues(alpha: 0.16),
          selectedIconTheme: const IconThemeData(
            color: AppColorTokens.petCarePrimary,
            size: 24,
          ),
          unselectedIconTheme: IconThemeData(
            color: Theme.of(context).colorScheme.onSurfaceVariant,
            size: 24,
          ),
          selectedLabelTextStyle: Theme.of(context).textTheme.labelSmall
              ?.copyWith(
                color: AppColorTokens.petCarePrimary,
                fontWeight: FontWeight.w700,
              ),
          unselectedLabelTextStyle: Theme.of(context).textTheme.labelSmall
              ?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant),
          minWidth: width,
          minExtendedWidth: width,
          useIndicator: true,
          leading: Padding(
            padding: const EdgeInsets.only(top: 8, bottom: 4),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Semantics(
                  identifier: 'pet_care_navigation_rail_brand',
                  label: l.appTitle,
                  child: AppLogoTitle(
                    title: l.appTitle,
                    experience: AppExperience.petCare,
                    linkLogo: false,
                    showTitle: false,
                  ),
                ),
                const SizedBox(height: 8),
                ExperienceWorkspaceToggle(
                  currentLocation: currentLocation,
                  onDarkBackground: false,
                  showShelter: true,
                ),
              ],
            ),
          ),
          onDestinationSelected: (index) =>
              context.go(PetCarePrimaryDestinations.routes[index]),
          destinations: [
            for (final destination in destinations)
              NavigationRailDestination(
                icon: _RailDestinationSemantics(
                  destination: destination,
                  label: destination.labelBuilder(l),
                  icon: destination.icon,
                  attentionCount: destination.route == '/pc/events'
                      ? attentionCount
                      : 0,
                ),
                selectedIcon: _RailDestinationSemantics(
                  destination: destination,
                  label: destination.labelBuilder(l),
                  icon: destination.selectedIcon,
                  attentionCount: destination.route == '/pc/events'
                      ? attentionCount
                      : 0,
                ),
                label: Text(destination.labelBuilder(l)),
              ),
          ],
        ),
      ),
    );
  }
}

/// Semantics + touch target for each rail destination (E2E + a11y).
class _RailDestinationSemantics extends StatelessWidget {
  const _RailDestinationSemantics({
    required this.destination,
    required this.label,
    required this.icon,
    required this.attentionCount,
  });

  final PetCarePrimaryDestination destination;
  final String label;
  final IconData icon;
  final int attentionCount;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      identifier: PetCarePrimaryDestinations.semanticsIdentifier(
        destination.route,
      ),
      button: true,
      label: label,
      child: _RailDestinationIcon(icon: icon, attentionCount: attentionCount),
    );
  }
}

/// Ensures each rail destination meets the 48×48 logical px touch target.
class _RailDestinationIcon extends StatelessWidget {
  const _RailDestinationIcon({
    required this.icon,
    required this.attentionCount,
  });

  final IconData icon;
  final int attentionCount;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 48,
      height: 48,
      child: Center(
        child: PetCareNavAttentionBadge(
          count: attentionCount,
          child: Icon(icon),
        ),
      ),
    );
  }
}
