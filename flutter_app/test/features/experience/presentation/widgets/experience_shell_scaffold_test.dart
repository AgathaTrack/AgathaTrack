@Tags(['frozen'])
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/providers/shared_preferences_provider.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/experience/domain/entities/app_experience.dart';
import 'package:pet_profile_app/features/experience/domain/services/experience_eligibility.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/care_actions_attention_provider.dart';
import 'package:pet_profile_app/features/experience/presentation/providers/experience_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/experience_shell_scaffold.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_navigation_rail.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_navigation_sidebar.dart';
import 'package:pet_profile_app/features/experience/presentation/config/shelter_primary_destinations.dart';
import 'package:pet_profile_app/features/notifications/domain/entities/app_notification.dart';
import 'package:pet_profile_app/features/notifications/domain/entities/notification_kind.dart';
import 'package:pet_profile_app/features/notifications/presentation/providers/notification_providers.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../../helpers/fakes.dart';

List<AppNotification> _bellBadgeNotifications(int count) {
  return List.generate(
    count,
    (i) => AppNotification(
      id: 'bell-badge-$i',
      userId: 'u1',
      title: 'Invite',
      message: 'm',
      type: NotificationType.general,
      wireType: 'shareInviteReceived',
      kind: NotificationKind.relationship,
      isRead: false,
      createdAt: DateTime.utc(2026, 1, 1).add(Duration(seconds: i)),
    ),
  );
}

/// Builds a test app wrapping [ExperienceShellScaffold] with minimal overrides.
Widget _buildApp({
  required SharedPreferences prefs,
  required AppExperience experience,
  required String currentLocation,
  int combinedUnread = 0,
  Size? viewport,
  String? screenTitle,
}) {
  final shell = ExperienceShellScaffold(
    experience: experience,
    currentLocation: currentLocation,
    screenTitle: screenTitle,
    child: const SizedBox.shrink(),
  );

  return ProviderScope(
    overrides: [
      careFirstCompactEnabledProvider.overrideWithValue(false),
      sharedPreferencesProvider.overrideWithValue(prefs),
      experienceEligibilityProvider.overrideWith(
        (ref) => AsyncValue.data(
          ExperienceEligibilityRules.compute(
            pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
            orgMembershipCount: 0,
          ),
        ),
      ),
      if (combinedUnread > 0)
        notificationsProvider.overrideWith(
          () => TestNotificationsNotifier(
            _bellBadgeNotifications(combinedUnread),
          ),
        ),
      notificationPreferencesProvider.overrideWith(
        FakeNotificationPreferencesNotifier.new,
      ),
      // Provide zero for legacy providers to satisfy any watchers
      guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
      orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
      authProvider.overrideWith((ref) => FakeAuthNotifier()),
      careActionsAttentionCountProvider.overrideWith((ref) => 0),
    ],
    child: MaterialApp(
      theme: ThemeData(splashFactory: NoSplash.splashFactory),
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: AppLocalizations.supportedLocales,
      home: viewport == null
          ? shell
          : MediaQuery(
              data: MediaQueryData(size: viewport),
              child: shell,
            ),
    ),
  );
}

Widget _buildWorkspaceRouterApp({
  required SharedPreferences prefs,
  required String initialLocation,
}) {
  final router = GoRouter(
    initialLocation: initialLocation,
    routes: [
      GoRoute(
        path: '/pc/home',
        builder: (context, state) => ExperienceShellScaffold(
          experience: AppExperience.petCare,
          currentLocation: state.uri.path,
          child: const Center(child: Text('Guardian home')),
        ),
      ),
      GoRoute(
        path: '/o/orgs',
        builder: (context, state) => ExperienceShellScaffold(
          experience: AppExperience.organization,
          currentLocation: state.uri.path,
          child: const Center(child: Text('Shelter home')),
        ),
      ),
    ],
  );

  return ProviderScope(
    overrides: [
      sharedPreferencesProvider.overrideWithValue(prefs),
      combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
      guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
      orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
      authProvider.overrideWith((ref) => FakeAuthNotifier()),
    ],
    child: MaterialApp.router(
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: AppLocalizations.supportedLocales,
      routerConfig: router,
    ),
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late SharedPreferences prefs;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
  });

  testWidgets(
    'compact shell without hamburger left-aligns logo title when provided',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            experienceEligibilityProvider.overrideWith(
              (ref) => AsyncValue.data(
                ExperienceEligibilityRules.compute(
                  pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
                  orgMembershipCount: 0,
                ),
              ),
            ),
            combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
            guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
            orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
            authProvider.overrideWith((ref) => FakeAuthNotifier()),
          ],
          child: MaterialApp(
            theme: ThemeData(splashFactory: NoSplash.splashFactory),
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: AppLocalizations.supportedLocales,
            home: MediaQuery(
              data: const MediaQueryData(size: Size(390, 844)),
              child: ExperienceShellScaffold(
                experience: AppExperience.petCare,
                currentLocation: '/pet/pet-1',
                screenTitle: 'My Pets dashboard',
                child: const SizedBox.shrink(),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('My Pets dashboard'), findsOneWidget);

      final appBar = tester.widget<AppBar>(find.byType(AppBar));
      expect(appBar.centerTitle, isFalse);

      expect(find.byType(Image), findsNothing);
      expect(
        tester.getRect(find.text('My Pets dashboard')).width,
        greaterThan(40),
      );
    },
  );

  testWidgets(
    'compact drill-down shows bell without implicit endDrawer button',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            experienceEligibilityProvider.overrideWith(
              (ref) => AsyncValue.data(
                ExperienceEligibilityRules.compute(
                  pets: const [Pet(id: '1', name: 'Buddy', species: 'Dog')],
                  orgMembershipCount: 0,
                ),
              ),
            ),
            combinedUnreadNotificationCountProvider.overrideWith((ref) => 12),
            guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
            orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
            authProvider.overrideWith((ref) => FakeAuthNotifier()),
          ],
          child: MaterialApp(
            theme: ThemeData(splashFactory: NoSplash.splashFactory),
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: AppLocalizations.supportedLocales,
            home: MediaQuery(
              data: const MediaQueryData(size: Size(390, 844)),
              child: ExperienceShellScaffold(
                experience: AppExperience.petCare,
                currentLocation: '/pet/buddy-id',
                screenTitle: 'Buddy',
                contextualActions: [
                  IconButton(
                    key: const Key('contextual_test_action'),
                    onPressed: () {},
                    icon: const Icon(Icons.share_outlined),
                  ),
                ],
                child: const SizedBox.shrink(),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.menu), findsNothing);
      expect(
        find.byKey(const Key('experience_notification_bell')),
        findsOneWidget,
      );

      final text = tester.getRect(find.text('Buddy'));
      expect(text.width, greaterThan(20));
    },
  );

  testWidgets('contextual actions appear before divider and bell', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          experienceEligibilityProvider.overrideWith(
            (ref) => AsyncValue.data(
              ExperienceEligibilityRules.compute(
                pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
                orgMembershipCount: 0,
              ),
            ),
          ),
          combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
          guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
          orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
          authProvider.overrideWith((ref) => FakeAuthNotifier()),
        ],
        child: MaterialApp(
          theme: ThemeData(splashFactory: NoSplash.splashFactory),
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: AppLocalizations.supportedLocales,
          home: ExperienceShellScaffold(
            experience: AppExperience.petCare,
            currentLocation: '/pc/pets',
            screenTitle: 'All pets',
            contextualActions: [
              IconButton(
                key: const Key('contextual_test_action'),
                onPressed: () {},
                icon: const Icon(Icons.share_outlined),
              ),
            ],
            child: const SizedBox.shrink(),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('contextual_test_action')), findsOneWidget);
    expect(find.text('|'), findsNothing);
    expect(find.byType(VerticalDivider), findsOneWidget);
    expect(
      find.byKey(const Key('experience_notification_bell')),
      findsOneWidget,
    );
  });

  testWidgets('compact contextual actions omit divider before bell', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          careFirstCompactEnabledProvider.overrideWithValue(false),
          sharedPreferencesProvider.overrideWithValue(prefs),
          experienceEligibilityProvider.overrideWith(
            (ref) => AsyncValue.data(
              ExperienceEligibilityRules.compute(
                pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
                orgMembershipCount: 0,
              ),
            ),
          ),
          authProvider.overrideWith((ref) => FakeAuthNotifier()),
          careActionsAttentionCountProvider.overrideWith((ref) => 0),
        ],
        child: MaterialApp(
          theme: ThemeData(splashFactory: NoSplash.splashFactory),
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: AppLocalizations.supportedLocales,
          home: MediaQuery(
            data: const MediaQueryData(size: Size(390, 844)),
            child: ExperienceShellScaffold(
              experience: AppExperience.petCare,
              currentLocation: '/pet/pet-1',
              screenTitle: 'Buddy',
              contextualActions: [
                IconButton(
                  key: const Key('contextual_test_action'),
                  onPressed: () {},
                  icon: const Icon(Icons.share_outlined),
                ),
              ],
              child: const SizedBox.shrink(),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(VerticalDivider), findsNothing);
    expect(
      find.byKey(const Key('pet_care_compact_title_capsule')),
      findsOneWidget,
    );
  });

  testWidgets(
    'section root uses compact Guardian chrome without workspace toggle',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(390, 844),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.byKey(const Key('experience_workspace_toggle')),
        findsNothing,
      );
      expect(find.byKey(const Key('experience_settings_menu')), findsNothing);
      expect(find.byKey(const Key('experience_back_button')), findsNothing);
      expect(
        find.byKey(const Key('pet_care_bottom_navigation')),
        findsOneWidget,
      );
    },
  );

  testWidgets('primary section root omits back on compact', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      _buildApp(
        prefs: prefs,
        experience: AppExperience.petCare,
        currentLocation: '/pc/events',
        viewport: const Size(390, 844),
        screenTitle: 'All care',
      ),
    );
    await tester.pumpAndSettle();

    final l = await AppLocalizations.delegate.load(const Locale('en'));
    final capsule = find.byKey(const Key('pet_care_compact_title_capsule'));
    expect(find.byKey(const Key('experience_back_button')), findsNothing);
    expect(capsule, findsOneWidget);
    expect(
      find.descendant(of: capsule, matching: find.text(l.careNavLabel)),
      findsOneWidget,
    );
    expect(find.text('All care'), findsNothing);
  });

  testWidgets('non-root path shows back arrow without workspace toggle', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      _buildApp(
        prefs: prefs,
        experience: AppExperience.petCare,
        currentLocation: '/pet/pet-1',
        viewport: const Size(390, 844),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('experience_back_button')), findsOneWidget);
    expect(find.byKey(const Key('experience_workspace_toggle')), findsNothing);
    expect(find.byKey(const Key('experience_settings_menu')), findsNothing);
  });

  testWidgets('org section root /o/orgs shows Shelter workspace button', (
    tester,
  ) async {
    await tester.pumpWidget(
      _buildApp(
        prefs: prefs,
        experience: AppExperience.organization,
        currentLocation: '/o/orgs',
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('experience_workspace_toggle')),
      findsOneWidget,
    );
    expect(find.text('Shelter'), findsOneWidget);
    expect(find.byIcon(Icons.keyboard_arrow_down), findsOneWidget);
    expect(find.byKey(const Key('experience_settings_menu')), findsNothing);
    expect(find.byKey(const Key('experience_back_button')), findsNothing);
  }, skip: true); // frozen MVP: shelter workspace chrome disabled

  testWidgets('baseline: bell is always visible on shell screens', (
    tester,
  ) async {
    await tester.pumpWidget(
      _buildApp(
        prefs: prefs,
        experience: AppExperience.petCare,
        currentLocation: '/pc/home',
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('experience_notification_bell')),
      findsOneWidget,
    );
  });

  testWidgets('baseline: bell badge shows combined unread count', (
    tester,
  ) async {
    await tester.pumpWidget(
      _buildApp(
        prefs: prefs,
        experience: AppExperience.petCare,
        currentLocation: '/pc/home',
        combinedUnread: 5,
      ),
    );
    await tester.pumpAndSettle();

    final bellButton = find.byKey(const Key('experience_notification_bell'));
    expect(
      find.descendant(of: bellButton, matching: find.text('5')),
      findsOneWidget,
    );
  });

  testWidgets('baseline: no Home button present (navigation reversal)', (
    tester,
  ) async {
    await tester.pumpWidget(
      _buildApp(
        prefs: prefs,
        experience: AppExperience.petCare,
        currentLocation: '/pc/home',
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('experience_nav_home')), findsNothing);
  });

  testWidgets('guardian root omits workspace menu (D-MVP-1)', (tester) async {
    await tester.pumpWidget(
      _buildApp(
        prefs: prefs,
        experience: AppExperience.petCare,
        currentLocation: '/pc/home',
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('experience_workspace_toggle')), findsNothing);
    expect(
      find.byKey(const Key('experience_workspace_menu_shelter')),
      findsNothing,
    );
  });

  testWidgets('workspace toggle navigates to Shelter', (tester) async {
    await tester.pumpWidget(
      _buildWorkspaceRouterApp(prefs: prefs, initialLocation: '/pc/home'),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('experience_workspace_toggle')));
    await tester.pumpAndSettle();
    final shelterItem = find.byKey(
      const Key('experience_workspace_menu_shelter'),
    );
    await tester.ensureVisible(shelterItem);
    await tester.tap(shelterItem);
    await tester.pumpAndSettle();

    expect(find.text('Shelter home'), findsOneWidget);
  }, skip: true); // Workspace switcher removed in D-MVP-1

  testWidgets('workspace toggle navigates to Pet Care', (tester) async {
    await tester.pumpWidget(
      _buildWorkspaceRouterApp(prefs: prefs, initialLocation: '/o/orgs'),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('experience_workspace_toggle')));
    await tester.pumpAndSettle();
    final guardianItem = find.byKey(
      const Key('experience_workspace_menu_pet_care'),
    );
    await tester.ensureVisible(guardianItem);
    await tester.tap(guardianItem);
    await tester.pumpAndSettle();

    expect(find.text('Guardian home'), findsOneWidget);
  }, skip: true); // Workspace switcher removed in D-MVP-1

  testWidgets('baseline: org non-root path shows back button', (tester) async {
    await tester.pumpWidget(
      _buildApp(
        prefs: prefs,
        experience: AppExperience.organization,
        currentLocation: '/o/events',
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('experience_back_button')), findsOneWidget);
    expect(find.byKey(const Key('experience_workspace_toggle')), findsNothing);
    expect(find.byKey(const Key('experience_settings_menu')), findsNothing);
  });

  group('Guardian navigation rail (600–839px)', () {
    testWidgets('shows rail and hides bottom nav at 820px width', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(820, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(820, 900),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('pet_care_navigation_rail')), findsOneWidget);
      expect(find.byKey(const Key('pet_care_bottom_navigation')), findsNothing);
      expect(find.text('Dashboard'), findsOneWidget);
    });

    testWidgets('shows rail and hides bottom nav at 720px width', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(720, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(720, 900),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('pet_care_navigation_rail')), findsOneWidget);
      expect(find.byKey(const Key('pet_care_bottom_navigation')), findsNothing);
      expect(find.text('Dashboard'), findsOneWidget);
    });

    testWidgets('hides drawer when rail is visible', (tester) async {
      await tester.binding.setSurfaceSize(const Size(720, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(720, 900),
        ),
      );
      await tester.pumpAndSettle();

      final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
      expect(scaffold.drawer, isNull);
    });

    testWidgets(
      'rail leading slot omits workspace toggle on section root (D-MVP-1)',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(720, 900));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        await tester.pumpWidget(
          _buildApp(
            prefs: prefs,
            experience: AppExperience.petCare,
            currentLocation: '/pc/home',
            viewport: const Size(720, 900),
          ),
        );
        await tester.pumpAndSettle();

        final rail = find.byKey(const Key('pet_care_navigation_rail'));
        expect(
          find.descendant(
            of: rail,
            matching: find.byKey(const Key('experience_workspace_toggle')),
          ),
          findsNothing,
        );
        expect(
          find.descendant(
            of: rail,
            matching: find.bySemanticsLabel('AgathaTrack'),
          ),
          findsOneWidget,
        );
        expect(find.text('AgathaTrack'), findsNothing);
        expect(
          find.byKey(const Key('experience_workspace_toggle')),
          findsNothing,
        );
      },
    );

    testWidgets('shows compact rail brand without duplicating app bar title', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(720, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(720, 900),
          screenTitle: 'AgathaTrack',
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('AgathaTrack'), findsNothing);
      final rail = find.byKey(const Key('pet_care_navigation_rail'));
      expect(
        find.descendant(
          of: rail,
          matching: find.bySemanticsLabel('AgathaTrack'),
        ),
        findsOneWidget,
      );
    });

    testWidgets('hides drawer on Pet Care compact widths', (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(390, 844),
        ),
      );
      await tester.pumpAndSettle();

      final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
      expect(scaffold.drawer, isNull);
    });

    testWidgets(
      'shows sidebar and hides drawer at expanded breakpoint (840px)',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(840, 900));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        await tester.pumpWidget(
          _buildApp(
            prefs: prefs,
            experience: AppExperience.petCare,
            currentLocation: '/pc/home',
            viewport: const Size(840, 900),
          ),
        );
        await tester.pumpAndSettle();

        expect(
          find.byKey(const Key('pet_care_navigation_sidebar')),
          findsOneWidget,
        );
        expect(find.byKey(const Key('pet_care_navigation_rail')), findsNothing);
        expect(
          find.byKey(const Key('pet_care_bottom_navigation')),
          findsNothing,
        );
        final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
        expect(scaffold.drawer, isNull);
      },
    );

    testWidgets('uses Row layout with rail and content', (tester) async {
      await tester.binding.setSurfaceSize(const Size(720, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            sharedPreferencesProvider.overrideWithValue(prefs),
            experienceEligibilityProvider.overrideWith(
              (ref) => AsyncValue.data(
                ExperienceEligibilityRules.compute(
                  pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
                  orgMembershipCount: 0,
                ),
              ),
            ),
            combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
            guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
            orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
            authProvider.overrideWith((ref) => FakeAuthNotifier()),
          ],
          child: MaterialApp(
            theme: ThemeData(splashFactory: NoSplash.splashFactory),
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: AppLocalizations.supportedLocales,
            home: MediaQuery(
              data: const MediaQueryData(size: Size(720, 900)),
              child: ExperienceShellScaffold(
                experience: AppExperience.petCare,
                currentLocation: '/pc/home',
                child: const Center(child: Text('Rail content')),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(Row), findsWidgets);
      expect(find.text('Rail content'), findsOneWidget);
      expect(find.byType(PetCareNavigationRail), findsOneWidget);
    });
  });

  group('Guardian navigation sidebar (≥840px)', () {
    testWidgets(
      'shows sidebar with primary destinations and footer Account at 1024px',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(1024, 900));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        await tester.pumpWidget(
          _buildApp(
            prefs: prefs,
            experience: AppExperience.petCare,
            currentLocation: '/pc/home',
            viewport: const Size(1024, 900),
          ),
        );
        await tester.pumpAndSettle();

        expect(
          find.byKey(const Key('pet_care_navigation_sidebar')),
          findsOneWidget,
        );
        expect(find.byKey(const Key('pet_care_navigation_rail')), findsNothing);
        expect(
          find.byKey(const Key('pet_care_bottom_navigation')),
          findsNothing,
        );
        expect(find.text('Dashboard'), findsOneWidget);
        expect(find.text('Pets'), findsOneWidget);
        expect(find.text('Care'), findsOneWidget);
        expect(find.text('Fostering'), findsNothing);
        expect(find.text('Account'), findsOneWidget);
      },
    );

    testWidgets('shows AgathaTrack once on section root at 1024px', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(1024, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            experienceEligibilityProvider.overrideWith(
              (ref) => AsyncValue.data(
                ExperienceEligibilityRules.compute(
                  pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
                  orgMembershipCount: 0,
                ),
              ),
            ),
            combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
            guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
            orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
            authProvider.overrideWith((ref) => FakeAuthNotifier()),
          ],
          child: MaterialApp(
            theme: ThemeData(splashFactory: NoSplash.splashFactory),
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: AppLocalizations.supportedLocales,
            home: MediaQuery(
              data: const MediaQueryData(size: Size(1024, 900)),
              child: ExperienceShellScaffold(
                experience: AppExperience.petCare,
                currentLocation: '/pc/home',
                screenTitle: 'AgathaTrack',
                child: const SizedBox.shrink(),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('AgathaTrack'), findsOneWidget);
      expect(
        find.byKey(const Key('experience_notification_bell')),
        findsOneWidget,
      );
    });

    testWidgets('sidebar width is ~240px at 1024px', (tester) async {
      await tester.binding.setSurfaceSize(const Size(1024, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(1024, 900),
        ),
      );
      await tester.pumpAndSettle();

      final sidebarSize = tester.getSize(
        find.byKey(const Key('pet_care_navigation_sidebar')),
      );
      expect(sidebarSize.width, PetCareNavigationSidebar.width);
    });

    testWidgets(
      'sidebar uses surface token and canvas uses background at 1024px',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(1024, 900));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        await tester.pumpWidget(
          _buildApp(
            prefs: prefs,
            experience: AppExperience.petCare,
            currentLocation: '/pc/home',
            viewport: const Size(1024, 900),
          ),
        );
        await tester.pumpAndSettle();

        final sidebarSurface = tester.widget<ColoredBox>(
          find.descendant(
            of: find.byKey(const Key('pet_care_navigation_sidebar')),
            matching: find.byType(ColoredBox),
          ),
        );
        expect(sidebarSurface.color, AppColorTokens.surface);

        final canvas = tester.widget<Material>(
          find.byKey(const Key('experience_workspace_canvas')),
        );
        expect(canvas.color, AppColorTokens.background);
      },
    );

    testWidgets('rail uses surface token at 720px', (tester) async {
      await tester.binding.setSurfaceSize(const Size(720, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(720, 900),
        ),
      );
      await tester.pumpAndSettle();

      final rail = tester.widget<NavigationRail>(find.byType(NavigationRail));
      expect(rail.backgroundColor, AppColorTokens.surface);
    });

    testWidgets('hides drawer when sidebar is visible', (tester) async {
      await tester.binding.setSurfaceSize(const Size(1024, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(1024, 900),
        ),
      );
      await tester.pumpAndSettle();

      final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
      expect(scaffold.drawer, isNull);
    });

    testWidgets(
      'sidebar header omits workspace toggle on section root (D-MVP-1)',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(1024, 900));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        await tester.pumpWidget(
          _buildApp(
            prefs: prefs,
            experience: AppExperience.petCare,
            currentLocation: '/pc/home',
            viewport: const Size(1024, 900),
          ),
        );
        await tester.pumpAndSettle();

        final sidebar = find.byKey(const Key('pet_care_navigation_sidebar'));
        expect(
          find.descendant(
            of: sidebar,
            matching: find.byKey(const Key('experience_workspace_toggle')),
          ),
          findsNothing,
        );
        expect(
          find.byKey(const Key('experience_workspace_toggle')),
          findsNothing,
        );
      },
    );

    testWidgets(
      'shows back button on non-root without workspace toggle in sidebar',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(1024, 900));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        await tester.pumpWidget(
          _buildApp(
            prefs: prefs,
            experience: AppExperience.petCare,
            currentLocation: '/pet/pet-1',
            viewport: const Size(1024, 900),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const Key('experience_back_button')), findsOneWidget);
        expect(
          find.byKey(const Key('experience_workspace_toggle')),
          findsNothing,
        );
      },
    );

    testWidgets(
      'uses left-aligned page title instead of AppLogoTitle at 1024px',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(1024, 900));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              experienceEligibilityProvider.overrideWith(
                (ref) => AsyncValue.data(
                  ExperienceEligibilityRules.compute(
                    pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
                    orgMembershipCount: 0,
                  ),
                ),
              ),
              combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
              guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
              orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
              authProvider.overrideWith((ref) => FakeAuthNotifier()),
            ],
            child: MaterialApp(
              theme: ThemeData(splashFactory: NoSplash.splashFactory),
              localizationsDelegates: const [
                AppLocalizations.delegate,
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
                GlobalCupertinoLocalizations.delegate,
              ],
              supportedLocales: AppLocalizations.supportedLocales,
              home: MediaQuery(
                data: const MediaQueryData(size: Size(1024, 900)),
                child: ExperienceShellScaffold(
                  experience: AppExperience.petCare,
                  currentLocation: '/pet/pet-1',
                  screenTitle: 'All pets',
                  child: const SizedBox.shrink(),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('All pets'), findsOneWidget);
        expect(
          find.byKey(const Key('experience_content_chrome')),
          findsOneWidget,
        );
        expect(find.byType(AppBar), findsNothing);
        final chrome = tester.widget<Material>(
          find.byKey(const Key('experience_content_chrome')),
        );
        expect(chrome.color, AppColorTokens.background);
      },
    );

    testWidgets('uses Row layout with sidebar and content at 1024px', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(1024, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            sharedPreferencesProvider.overrideWithValue(prefs),
            experienceEligibilityProvider.overrideWith(
              (ref) => AsyncValue.data(
                ExperienceEligibilityRules.compute(
                  pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
                  orgMembershipCount: 0,
                ),
              ),
            ),
            combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
            guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
            orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
            authProvider.overrideWith((ref) => FakeAuthNotifier()),
          ],
          child: MaterialApp(
            theme: ThemeData(splashFactory: NoSplash.splashFactory),
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: AppLocalizations.supportedLocales,
            home: MediaQuery(
              data: const MediaQueryData(size: Size(1024, 900)),
              child: ExperienceShellScaffold(
                experience: AppExperience.petCare,
                currentLocation: '/pc/home',
                child: const Center(child: Text('Sidebar content')),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(Row), findsWidgets);
      expect(find.text('Sidebar content'), findsOneWidget);
      expect(find.byType(PetCareNavigationSidebar), findsOneWidget);
    });

    testWidgets('shows sidebar at 1440px with labelled destinations', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(1440, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        _buildApp(
          prefs: prefs,
          experience: AppExperience.petCare,
          currentLocation: '/pc/home',
          viewport: const Size(1440, 900),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.byKey(const Key('pet_care_navigation_sidebar')),
        findsOneWidget,
      );
      expect(find.text('Dashboard'), findsOneWidget);
      expect(find.text('Pets'), findsOneWidget);
      expect(
        find.byKey(const Key('experience_notification_bell')),
        findsOneWidget,
      );
    });
  });

  testWidgets('compact bottom navigation shows localized short labels (FR)', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          careFirstCompactEnabledProvider.overrideWithValue(false),
          sharedPreferencesProvider.overrideWithValue(prefs),
          experienceEligibilityProvider.overrideWith(
            (ref) => AsyncValue.data(
              ExperienceEligibilityRules.compute(
                pets: const [Pet(id: '1', name: 'A', species: 'Cat')],
                orgMembershipCount: 0,
              ),
            ),
          ),
          combinedUnreadNotificationCountProvider.overrideWith((ref) => 0),
          guardianUnreadNotificationCountProvider.overrideWith((ref) => 0),
          orgUnreadNotificationCountProvider.overrideWith((ref) => 0),
          authProvider.overrideWith((ref) => FakeAuthNotifier()),
          careActionsAttentionCountProvider.overrideWith((ref) => 0),
        ],
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: AppLocalizations.supportedLocales,
          locale: const Locale('fr'),
          home: MediaQuery(
            data: const MediaQueryData(size: Size(390, 844)),
            child: ExperienceShellScaffold(
              experience: AppExperience.petCare,
              currentLocation: '/pc/home',
              child: const SizedBox.shrink(),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Accueil'), findsWidgets);
    expect(find.text('Animaux'), findsWidgets);
  });
}
