import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/auth.dart';
import '../providers/api_base_url_provider.dart';
import '../../features/care_taxonomy/care_taxonomy.dart';
import '../../features/health_tracking/health_tracking.dart';
import '../../features/notifications/notifications.dart';
import 'pet_care_route_redirects.dart';
import '../../features/pet_profile/pet_profile.dart';
import '../../features/weight_tracking/weight_tracking.dart';
import '../../features/experience/experience.dart';
import '../../features/pet_care/pet_care.dart';
import '../../features/people/people.dart';
import '../../features/sharing/sharing.dart';
import '../../features/about/about.dart';
import '../../features/help/help.dart';
import '../../features/support/support.dart';
import '../../features/subscription/subscription.dart';
import '../widgets/consent_banner.dart';
import '../providers/analytics_providers.dart';
import 'experience_routes.dart';
import 'frozen_domain_route_stubs.dart';
import 'invite_return.dart';
import 'occurrence_screen_route.dart';
import 'vet_routes.dart';

bool get _designReviewEnabled {
  final host = Uri.base.host.toLowerCase();
  return host == '127.0.0.1' ||
      host == 'localhost' ||
      host.endsWith('.replit.dev');
}

/// Web deep links and refresh: honour the browser path (path URL strategy).
String resolveRouterInitialLocation() {
  if (_designReviewEnabled && Uri.base.path == '/preview/guardian-desk') {
    return '/preview/guardian-desk';
  }
  if (kIsWeb) {
    final path = Uri.base.path;
    if (path.isNotEmpty && path != '/') {
      final query = Uri.base.query;
      return query.isEmpty ? path : '$path?$query';
    }
    final fragment = Uri.base.fragment;
    if (fragment.startsWith('/')) {
      return fragment;
    }
  }
  return '/';
}

class AuthChangeNotifier extends ChangeNotifier {
  AuthState _authState;

  AuthChangeNotifier(this._authState);

  void update(AuthState newState) {
    final wasLoggedIn = _authState.isLoggedIn;
    final isNowLoggedIn = newState.isLoggedIn;
    _authState = newState;
    if (wasLoggedIn != isNowLoggedIn) {
      notifyListeners();
    }
  }

  bool get isLoggedIn => _authState.isLoggedIn;
  bool get isLoading => _authState.isLoading;
  bool get hasToken => _authState.accessToken != null;
}

HealthEntryFormScreen _buildCareAddScreen(
  GoRouterState state, {
  String? petId,
}) {
  final resolvedPetId = petId ?? state.pathParameters['petId'];
  final typeParam = state.uri.queryParameters['type'];
  final familyParam = state.uri.queryParameters['family'];
  final planningParam = state.uri.queryParameters['planning'];
  final nameParam = state.uri.queryParameters['name'];
  final frequencyParam = state.uri.queryParameters['frequency'];
  final frequencyIntervalParam = state.uri.queryParameters['frequencyInterval'];
  final careRecommendationId =
      state.uri.queryParameters['careRecommendationId'];
  final initialType = typeParam != null
      ? HealthEntryType.values.where((t) => t.name == typeParam).firstOrNull
      : null;
  final initialPlanningMode = planningParam == 'unplanned'
      ? CarePlanningMode.unplanned
      : null;
  return HealthEntryFormScreen(
    petId: resolvedPetId,
    initialType: initialType,
    allowedTypes: resolvedPetId != null ? kAllPetEventTypes : null,
    initialPlanningMode: initialPlanningMode,
    initialCareFamily: CareFamilyWire.fromWire(familyParam),
    initialRoutineName: nameParam,
    initialFrequencyWire: frequencyParam,
    initialFrequencyInterval: int.tryParse(frequencyIntervalParam ?? ''),
    careRecommendationId: careRecommendationId,
  );
}

final authChangeNotifierProvider = Provider<AuthChangeNotifier>((ref) {
  final notifier = AuthChangeNotifier(ref.read(authProvider));
  ref.listen<AuthState>(authProvider, (_, next) {
    notifier.update(next);
  });
  return notifier;
});

final routerProvider = Provider<GoRouter>((ref) {
  final authNotifier = ref.watch(authChangeNotifierProvider);
  final analyticsObserver = ref.watch(analyticsRouteObserverProvider);
  return GoRouter(
    initialLocation: resolveRouterInitialLocation(),
    refreshListenable: authNotifier,
    observers: [analyticsObserver],
    redirect: (context, state) {
      final isLoggedIn = authNotifier.isLoggedIn;
      final path = state.uri.path;

      if (authNotifier.isLoading && authNotifier.hasToken) {
        return null;
      }

      if (!isLoggedIn) {
        if (path == '/landing') return null;
        if (_designReviewEnabled && path == '/preview/guardian-desk') {
          return null;
        }
        if (path == '/forgot-password') return null;
        if (isPublicInviteRecipientPath(path)) return null;
        if (isPublicOrganizationProfilePath(path)) return null;
        if (LegalDocumentId.publicRoutes.contains(path)) return null;
        if (path.startsWith('/legal/')) return null;
        return '/landing';
      }

      if (isLoggedIn && path == '/landing') {
        return appendInviteReturnQuery(
          '/app/resolve',
          state.uri.queryParameters['returnTo'],
        );
      }

      if (isLoggedIn && path == '/') {
        return '/app/resolve';
      }

      return null;
    },
    routes: [
      ...buildExperienceRoutes(),
      ...buildVetExperienceRoutes(),
      GoRoute(
        path: '/landing',
        name: 'landing',
        builder: (context, state) => const LandingScreen(),
      ),
      if (_designReviewEnabled)
        GoRoute(
          path: '/preview/guardian-desk',
          name: 'guardianDeskPreview',
          builder: (context, state) => const PetCareDeskPreviewScreen(),
        ),
      GoRoute(
        path: '/forgot-password',
        name: 'forgotPassword',
        builder: (context, state) => const ForgotPasswordScreen(),
      ),
      GoRoute(
        path: '/',
        name: 'legacyHome',
        redirect: (context, state) => '/app/resolve',
      ),
      GoRoute(
        path: '/my-details',
        name: 'myDetails',
        builder: (context, state) => const MyDetailsScreen(),
      ),
      GoRoute(
        path: '/secure-account',
        name: 'secureAccount',
        builder: (context, state) {
          final notificationId = state.uri.queryParameters['notificationId'];
          return SecureAccountScreen(notificationId: notificationId);
        },
      ),
      GoRoute(
        path: '/help',
        name: 'help',
        builder: (context, state) => const HelpScreen(),
      ),
      GoRoute(
        path: '/about',
        name: 'about',
        builder: (context, state) => const AboutScreen(),
      ),
      GoRoute(
        path: '/contact',
        name: 'contact',
        builder: (context, state) => const ContactHubScreen(),
        routes: [
          GoRoute(
            path: 'support',
            name: 'contactSupport',
            builder: (context, state) => Consumer(
              builder: (context, ref, _) {
                final auth = ref.watch(authProvider);
                return SupportIntakeFormScreen(
                  signedIn: auth.isLoggedIn,
                  accessToken: auth.accessToken,
                );
              },
            ),
          ),
        ],
      ),
      GoRoute(
        path: '/staff/support',
        name: 'supportStaffQueue',
        builder: (context, state) => Consumer(
          builder: (context, ref, _) {
            final auth = ref.watch(authProvider);
            return SupportStaffQueueScreen(
              baseUrl: ref.watch(apiBaseUrlProvider),
              accessToken: auth.accessToken,
            );
          },
        ),
        routes: [
          GoRoute(
            path: ':ticketId',
            name: 'supportStaffTicketDetail',
            builder: (context, state) => Consumer(
              builder: (context, ref, _) {
                final ticketId = state.pathParameters['ticketId']!;
                final auth = ref.watch(authProvider);
                return SupportStaffTicketDetailScreen(
                  ticketId: ticketId,
                  baseUrl: ref.watch(apiBaseUrlProvider),
                  accessToken: auth.accessToken,
                );
              },
            ),
          ),
        ],
      ),
      GoRoute(
        path: '/legal',
        name: 'legal',
        builder: (context, state) => const LegalDocumentsScreen(),
      ),
      GoRoute(
        path: '/legal/:document',
        name: 'legalDocument',
        builder: (context, state) {
          final segment = state.pathParameters['document']!;
          final documentId = LegalDocumentId.fromRouteSegment(segment);
          if (documentId == null) {
            return const LegalDocumentsScreen();
          }
          return LegalDocumentScreen(documentId: documentId);
        },
      ),
      GoRoute(
        path: '/privacy-policy',
        name: 'privacyPolicy',
        redirect: (context, state) => '/legal/privacy-notice',
      ),
      GoRoute(
        path: '/terms-of-service',
        name: 'termsOfService',
        redirect: (context, state) => '/legal/terms-of-use',
      ),
      GoRoute(
        path: '/add',
        name: 'addPet',
        builder: (context, state) {
          final orgIdStr = state.uri.queryParameters['orgId'];
          return PetFormScreen(initialOrgId: orgIdStr);
        },
      ),
      GoRoute(
        path: '/edit/:id',
        name: 'editPet',
        builder: (context, state) {
          final petId = state.pathParameters['id']!;
          return PetEditPermissionGuard(petId: petId);
        },
      ),
      GoRoute(
        path: '/pet/:petId',
        name: 'petDetail',
        builder: (context, state) {
          final petId = state.pathParameters['petId']!;
          return PetDetailScreen(petId: petId);
        },
      ),
      GoRoute(
        path: '/pet/:petId/fostering-session',
        redirect: (context, state) {
          final petId = state.pathParameters['petId']!;
          return '/pet/$petId';
        },
      ),
      GoRoute(
        path: '/pet/:petId/events',
        name: 'petManageEvents',
        redirect: (context, state) => redirectPetScopedAllCareList(state),
      ),
      GoRoute(
        path: '/pet/:petId/events/:entryId/edit',
        name: 'editPetEvent',
        builder: (context, state) {
          final petId = state.pathParameters['petId']!;
          final entryId = state.pathParameters['entryId']!;
          return HealthEntryFormScreen(
            entryId: entryId,
            petId: petId,
            allowedTypes: kAllPetEventTypes,
          );
        },
      ),
      GoRoute(
        path: '/pet/:petId/events/:entryId/occurrences/:occurrenceId',
        name: 'occurrenceDetail',
        builder: buildOccurrenceDetailScreen,
      ),
      GoRoute(
        path: '/pet/:petId/events/:entryId',
        name: 'petEventView',
        builder: (context, state) {
          final petId = state.pathParameters['petId']!;
          final entryId = state.pathParameters['entryId']!;
          return CareItemDetailScreen(petId: petId, entryId: entryId);
        },
      ),
      GoRoute(
        path: '/pet/:petId/timeline',
        name: 'petTimeline',
        builder: (context, state) {
          final petId = state.pathParameters['petId']!;
          return PetTimelineScreen(petId: petId);
        },
      ),
      GoRoute(
        path: '/pet/:petId/weight',
        name: 'petWeightTracking',
        builder: (context, state) {
          final petId = state.pathParameters['petId']!;
          return WeightHubScreen(
            petId: petId,
            settingsCard: WeightHubSettingsCard(petId: petId),
          );
        },
      ),
      GoRoute(
        path: '/pet/:petId/care-rhythms',
        name: 'petLegacyAllCare',
        redirect: (context, state) =>
            legacyPetAllCareRedirectForPath(state.uri.path),
      ),
      GoRoute(
        path: '/pet/:petId/share',
        name: 'sharePet',
        builder: (context, state) {
          final petId = state.pathParameters['petId']!;
          return SharePetScreen(petId: petId);
        },
      ),
      GoRoute(
        path: '/pet/:petId/health-issues',
        name: 'petHealthIssues',
        builder: (context, state) {
          final petId = state.pathParameters['petId']!;
          return PetHealthIssuesScreen(petId: petId);
        },
      ),
      GoRoute(
        path: '/pet/:petId/care/add',
        name: 'addPetCareEntry',
        builder: (context, state) =>
            _buildCareAddScreen(state, petId: state.pathParameters['petId']),
      ),
      GoRoute(
        path: '/pet/:petId/health/add',
        name: 'addPetHealthEntry',
        redirect: (context, state) => redirectLegacyCareAddPath(state),
      ),
      GoRoute(
        path: '/pet/:petId/health/edit/:id',
        name: 'editPetHealthEntry',
        redirect: (context, state) => redirectLegacyPetEventEditPath(state),
      ),
      GoRoute(
        path: '/pet/:petId/other/add',
        name: 'addPetOtherEvent',
        redirect: (context, state) => redirectLegacyCareAddPath(state),
      ),
      GoRoute(
        path: '/pet/:petId/other/edit/:id',
        name: 'editPetOtherEvent',
        redirect: (context, state) => redirectLegacyPetEventEditPath(state),
      ),
      GoRoute(
        path: '/health',
        name: 'healthDashboard',
        redirect: (context, state) => '/pc/events',
      ),
      GoRoute(
        path: '/care/add',
        name: 'addCareEntry',
        builder: (context, state) => _buildCareAddScreen(state),
      ),
      GoRoute(
        path: '/health/add',
        name: 'addHealthEntry',
        redirect: (context, state) => redirectLegacyCareAddPath(state),
      ),
      GoRoute(
        path: '/health/edit/:id',
        name: 'editHealthEntry',
        builder: (context, state) {
          final entryId = state.pathParameters['id']!;
          return HealthEntryFormScreen(entryId: entryId);
        },
      ),
      GoRoute(
        path: '/pending-actions',
        name: 'pendingActions',
        builder: (context, state) {
          final focus = state.uri.queryParameters['focus'];
          return PendingActionsScreen(focus: focus);
        },
      ),
      GoRoute(
        path: '/notifications',
        name: 'notifications',
        builder: (context, state) => const NotificationsScreen(),
      ),
      GoRoute(
        path: '/notifications/settings',
        name: 'notificationSettings',
        builder: (context, state) => const NotificationSettingsScreen(),
      ),
      GoRoute(
        path: '/vets',
        redirect: (context, state) =>
            redirectLegacyVetPath(state) ?? '/pc/vets',
      ),
      GoRoute(
        path: '/vets/add',
        redirect: (context, state) =>
            redirectLegacyVetPath(state) ?? '/pc/vets/add',
      ),
      GoRoute(
        path: '/vets/edit/:id',
        redirect: (context, state) =>
            redirectLegacyVetPath(state) ??
            '/pc/vets/edit/${state.pathParameters['id']}',
      ),
      GoRoute(
        path: '/subscription',
        name: 'subscription',
        builder: (context, state) => const PaywallScreen(),
      ),
      GoRoute(
        path: '/shared/:code',
        name: 'sharedPet',
        builder: (context, state) {
          final code = state.pathParameters['code']!;
          return SharedPetScreen(shareCode: code);
        },
      ),
      GoRoute(
        path: '/invite/:code',
        name: 'shareInviteLanding',
        builder: (context, state) {
          final code = state.pathParameters['code']!;
          return InviteLandingScreen(inviteCode: code);
        },
      ),
      GoRoute(
        path: '/absence-invite/:code',
        name: 'absenceInviteLanding',
        builder: (context, state) {
          final code = state.pathParameters['code']!;
          return AbsenceInviteLandingScreen(inviteCode: code);
        },
      ),
      GoRoute(
        path: '/household-invite/:code',
        name: 'householdInviteLanding',
        builder: (context, state) {
          final code = state.pathParameters['code']!;
          return HouseholdInviteLandingScreen(inviteCode: code);
        },
      ),
      ...buildFrozenDomainRedirectRoutes(),
      GoRoute(
        path: '/consent-settings',
        name: 'consentSettings',
        builder: (context, state) => const ConsentSettingsScreen(),
      ),
    ],
    errorBuilder: (context, state) =>
        Scaffold(body: Center(child: Text('Page not found: ${state.uri}'))),
  );
});
