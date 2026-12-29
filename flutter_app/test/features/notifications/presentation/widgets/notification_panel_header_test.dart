import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/notifications/presentation/widgets/notification_panel_header.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  testWidgets('NotificationPanelHeader shows close and overflow chrome', (
    tester,
  ) async {
    late AppLocalizations l;

    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Builder(
          builder: (context) {
            l = AppLocalizations.of(context)!;
            return Scaffold(
              body: NotificationPanelHeader(
                l: l,
                theme: Theme.of(context),
                onClose: () {},
                onOpenSettings: () {},
                onMarkAllRead: () {},
              ),
            );
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.bySemanticsIdentifier('notification_panel_close'),
      findsOneWidget,
    );
    expect(
      find.bySemanticsIdentifier('notification_inbox_overflow_menu'),
      findsOneWidget,
    );
    expect(find.text(l.notifications), findsOneWidget);
  });
}
