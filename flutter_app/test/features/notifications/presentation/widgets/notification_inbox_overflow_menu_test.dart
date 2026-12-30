import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/notifications/presentation/widgets/notification_inbox_overflow_menu.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  testWidgets('overflow menu disables mark all read when callback null', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: NotificationInboxOverflowMenu(onOpenSettings: () {}),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byIcon(Icons.more_vert));
    await tester.pumpAndSettle();

    final menuItem = tester.widget<PopupMenuItem<dynamic>>(
      find.byKey(const ValueKey('notification_overflow_mark_all_read')),
    );
    expect(menuItem.enabled, isFalse);
  });

  testWidgets('overflow menu invokes mark-all-read and settings callbacks', (
    tester,
  ) async {
    var markAllReadCount = 0;
    var settingsCount = 0;

    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: NotificationInboxOverflowMenu(
            onMarkAllRead: () => markAllReadCount++,
            onOpenSettings: () => settingsCount++,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byIcon(Icons.more_vert));
    await tester.pumpAndSettle();

    final context = tester.element(find.byType(NotificationInboxOverflowMenu));
    final l = AppLocalizations.of(context)!;

    await tester.tap(find.text(l.markAllRead));
    await tester.pumpAndSettle();
    expect(markAllReadCount, 1);

    await tester.tap(find.byIcon(Icons.more_vert));
    await tester.pumpAndSettle();
    await tester.tap(find.text(l.notificationSettingsTooltip));
    await tester.pumpAndSettle();
    expect(settingsCount, 1);
  });
}
