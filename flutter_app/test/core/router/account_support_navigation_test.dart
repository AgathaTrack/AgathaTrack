import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/features/help/presentation/screens/help_screen.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('help back returns to account when opened from account', (
    tester,
  ) async {
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/account',
          builder: (context, state) => Scaffold(
            body: TextButton(
              onPressed: () => openHelp(context),
              child: const Text('open_help'),
            ),
          ),
        ),
        GoRoute(
          path: '/help',
          builder: (context, state) => const HelpScreen(),
        ),
      ],
      initialLocation: '/account',
    );

    await tester.pumpWidget(
      MaterialApp.router(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        routerConfig: router,
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('open_help'));
    await tester.pumpAndSettle();
    expect(find.byType(HelpScreen), findsOneWidget);

    final context = tester.element(find.byType(HelpScreen));
    final l = AppLocalizations.of(context)!;
    await tester.tap(find.byTooltip(l.backToAccount));
    await tester.pumpAndSettle();

    expect(find.text('open_help'), findsOneWidget);
  });

  testWidgets('subscription deep link falls back to account', (tester) async {
    final router = GoRouter(
      routes: [
        GoRoute(
          path: accountHubLocation,
          builder: (context, state) =>
              const Scaffold(body: Text('account_hub')),
        ),
        GoRoute(
          path: '/subscription',
          builder: (context, state) => Scaffold(
            appBar: AppBar(leading: const ShellSubscreenBackButton()),
            body: const Text('subscription'),
          ),
        ),
      ],
      initialLocation: '/subscription',
    );

    await tester.pumpWidget(
      MaterialApp.router(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        routerConfig: router,
      ),
    );
    await tester.pumpAndSettle();

    final context = tester.element(find.byType(Scaffold).last);
    final l = AppLocalizations.of(context)!;
    await tester.tap(find.byTooltip(l.backToAccount));
    await tester.pumpAndSettle();

    expect(find.text('account_hub'), findsOneWidget);
  });
}