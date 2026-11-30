import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/features/help/presentation/screens/help_screen.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  testWidgets('HelpScreen renders FAQ sections', (tester) async {
    await tester.pumpWidget(
      MaterialApp.router(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        routerConfig: GoRouter(
          routes: [
            GoRoute(
              path: accountHubLocation,
              builder: (context, state) =>
                  const Scaffold(body: Text('account')),
            ),
            GoRoute(
              path: '/help',
              builder: (context, state) => const HelpScreen(),
            ),
          ],
          initialLocation: '/help',
        ),
      ),
    );
    await tester.pumpAndSettle();

    final context = tester.element(find.byType(HelpScreen));
    final l = AppLocalizations.of(context)!;

    expect(find.text(l.helpSubtitle), findsOneWidget);
    expect(find.text(l.faqAccountTitle), findsOneWidget);
    expect(find.text(l.faqPetProfileTitle), findsOneWidget);

    await tester.scrollUntilVisible(find.text(l.faqSubscriptionTitle), 200);
    expect(find.text(l.faqSubscriptionTitle), findsOneWidget);
  });
}
