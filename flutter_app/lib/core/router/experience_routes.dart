import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/experience/experience.dart';
import '../../l10n/app_localizations.dart';
import '../../features/people/people.dart';
import 'away_routes.dart';
import 'share_pet_route_args.dart';
import '../../features/sharing/sharing.dart';
import '../../features/pet_tags/pet_tags.dart';
import '../../features/pet_profile/pet_profile.dart';
import '../layout/pet_care_viewport.dart';

/// Maps legacy `/g/*` paths to `/pc/*` equivalents.
String? legacyPetCareRedirectForPath(String path) {
  if (path == '/g' || path.startsWith('/g/')) {
    return '/pc${path.substring(2)}';
  }
  return null;
}

List<RouteBase> buildExperienceRoutes() {
  return [
    GoRoute(
      path: '/app/resolve',
      name: 'experienceResolve',
      builder: (context, state) => const ExperienceResolveScreen(),
    ),
    GoRoute(
      path: '/app/choose',
      name: 'experienceChoose',
      redirect: (context, state) => '/app/resolve',
    ),
    GoRoute(
      path: '/pc/onboarding',
      name: 'petCareOnboarding',
      builder: (context, state) => const PetCareOnboardingScreen(),
    ),
    GoRoute(
      path: '/g/onboarding',
      name: 'guardianOnboarding',
      redirect: (context, state) =>
          legacyPetCareRedirectForPath(state.uri.path),
    ),
    GoRoute(path: '/o/onboarding', redirect: (context, state) => '/pc/home'),
    GoRoute(
      path: '/account',
      name: 'account',
      builder: (context, state) => const AccountScreen(),
      routes: [
        GoRoute(
          path: 'pet-tags',
          name: 'accountPetTags',
          builder: (context, state) => const ManagePetTagsScreen(),
        ),
        GoRoute(
          path: 'people',
          name: 'accountPeople',
          redirect: (context, state) {
            final path = state.uri.path;
            if (path.endsWith('/new')) return '/pc/people/new';
            return '/pc/people';
          },
        ),
        GoRoute(
          path: 'people/new',
          name: 'accountPeopleNew',
          redirect: (context, state) => '/pc/people/new',
        ),
        GoRoute(path: 'orgs/:orgId', redirect: (context, state) => '/account'),
      ],
    ),
    ShellRoute(
      builder: (context, state, child) => child,
      routes: [
        GoRoute(
          path: '/pc/home',
          name: 'petCareHome',
          builder: (context, state) => const PetCareHomeScreen(),
        ),
        GoRoute(
          path: '/pc/pets',
          name: 'petCareAllPets',
          builder: (context, state) => const PetCareAllPetsScreen(),
          routes: [
            GoRoute(
              path: 'bulk-share',
              name: 'petCareBulkSharePets',
              builder: (context, state) => const PetCareBulkShareSelectScreen(),
            ),
            GoRoute(
              path: 'households',
              name: 'petCareHouseholds',
              redirect: (context, state) => '/pc/people/households',
            ),
            GoRoute(
              path: 'share',
              name: 'petCareSharePets',
              builder: (context, state) {
                final extra = state.extra;
                List<String> petIds = const [];
                String? initialPetId;
                String? prefillEmail;
                String? contactId;
                if (extra is SharePetRouteArgs) {
                  petIds = extra.petIds;
                  initialPetId = extra.initialPetId;
                  prefillEmail = extra.prefillEmail;
                  contactId = extra.contactId;
                } else if (extra is List<String>) {
                  petIds = extra;
                } else if (extra is List) {
                  petIds = extra.map((e) => e.toString()).toList();
                }
                return SharePetScreen(
                  initialPetIds: petIds,
                  initialPetId: initialPetId,
                  prefillEmail: prefillEmail,
                  contactId: contactId,
                );
              },
            ),
          ],
        ),
        GoRoute(
          path: '/pc/events',
          name: 'petCareEvents',
          builder: (context, state) => const _PetCareEventsScreen(),
        ),
        buildPeopleHubShellRoute(),
        ...buildAwayPlanningRoutes(),
        GoRoute(
          path: '/pc/fostering',
          redirect: (context, state) => '/pc/home',
        ),
        GoRoute(
          path: '/pc/invite',
          name: 'petCareInvite',
          builder: (context, state) =>
              const ExperienceInviteScreen(experience: AppExperience.petCare),
        ),
        GoRoute(
          path: '/pc/settings',
          name: 'petCareSettings',
          redirect: (context, state) => '/account',
        ),
        GoRoute(
          path: '/pc/notifications',
          name: 'petCareNotifications',
          redirect: (context, state) => '/pc/home',
        ),
        GoRoute(
          path: '/g/home',
          name: 'guardianHome',
          redirect: (context, state) =>
              legacyPetCareRedirectForPath(state.uri.path),
        ),
        GoRoute(
          path: '/g/pets',
          name: 'guardianAllPets',
          redirect: (context, state) =>
              legacyPetCareRedirectForPath(state.uri.path),
        ),
        GoRoute(
          path: '/g/pets/bulk-share',
          name: 'guardianBulkSharePets',
          redirect: (context, state) =>
              legacyPetCareRedirectForPath(state.uri.path),
        ),
        GoRoute(
          path: '/g/events',
          name: 'guardianEvents',
          redirect: (context, state) =>
              legacyPetCareRedirectForPath(state.uri.path),
        ),
        GoRoute(path: '/g/fostering', redirect: (context, state) => '/pc/home'),
        GoRoute(
          path: '/g/invite',
          name: 'guardianInvite',
          redirect: (context, state) =>
              legacyPetCareRedirectForPath(state.uri.path),
        ),
        GoRoute(
          path: '/g/settings',
          name: 'guardianSettings',
          redirect: (context, state) => '/account',
        ),
        GoRoute(
          path: '/g/notifications',
          name: 'guardianNotifications',
          redirect: (context, state) => '/pc/home',
        ),
      ],
    ),
  ];
}

class _PetCareEventsScreen extends ConsumerWidget {
  const _PetCareEventsScreen();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final petsAsync = ref.watch(petListProvider);
    final allPets = petsAsync.valueOrNull ?? const <Pet>[];
    final shellPets = PetListController().guardianShellPets(allPets);
    final isCompact = PetCareViewport.isCompact(
      MediaQuery.sizeOf(context).width,
    );
    void onAdd() {
      if (!petsAsync.hasValue) return;
      showAddEventTypePickerSheet(context, pets: shellPets);
    }

    return ExperienceShellScaffold(
      experience: AppExperience.petCare,
      currentLocation: GoRouterState.of(context).uri.path,
      screenTitle: l.allCare,
      backPath: '/pc/home',
      contextualActions: isCompact
          ? const []
          : [
              FilledButton.icon(
                key: const Key('global_events_add_header'),
                onPressed: petsAsync.hasValue ? onAdd : null,
                icon: const Icon(Icons.add),
                label: Text(l.addAnEvent),
              ),
            ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Expanded(child: PetCareDueEventsScreen()),
          if (isCompact)
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                child: FilledButton.icon(
                  key: const Key('global_events_add_footer'),
                  onPressed: petsAsync.hasValue ? onAdd : null,
                  icon: const Icon(Icons.add),
                  label: Text(l.addAnEvent),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
