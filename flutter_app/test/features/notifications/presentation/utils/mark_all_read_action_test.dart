import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/notifications/domain/entities/app_notification.dart';
import 'package:pet_profile_app/features/notifications/domain/entities/notification_kind.dart';
import 'package:pet_profile_app/features/notifications/domain/services/notification_inbox_v2_rules.dart';
import 'package:pet_profile_app/features/notifications/presentation/providers/notification_providers.dart';
import 'package:pet_profile_app/features/notifications/presentation/utils/mark_all_read_action.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../../helpers/fakes.dart';

class _FailingMarkAllNotifier extends TestNotificationsNotifier {
  _FailingMarkAllNotifier(super.notifications);

  @override
  Future<void> markAllAsRead({
    NotificationInboxTab scope = NotificationInboxTab.activity,
  }) async {
    throw Exception('mark all read failed');
  }
}

void main() {
  testWidgets(
    'performMarkAllRead shows failure snackbar when repository fails',
    (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((ref) => FakeAuthNotifier()),
            notificationsProvider.overrideWith(
              () => _FailingMarkAllNotifier([
                AppNotification(
                  id: 'unread',
                  userId: 'user-1',
                  title: 'Unread',
                  message: 'msg',
                  type: NotificationType.general,
                  wireType: 'general',
                  kind: NotificationKind.relationship,
                  isRead: false,
                  createdAt: DateTime.now(),
                ),
              ]),
            ),
          ],
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: const _MarkAllReadHarness(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const ValueKey('trigger_mark_all')));
      await tester.pump();
      await tester.pumpAndSettle();

      final l = AppLocalizations.of(tester.element(find.byType(Scaffold)))!;
      expect(find.text(l.notificationsMarkReadFailed), findsOneWidget);
      expect(find.text(l.notificationsMarkedRead), findsNothing);
    },
  );
}

class _MarkAllReadHarness extends ConsumerWidget {
  const _MarkAllReadHarness();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      body: Center(
        child: FilledButton(
          key: const ValueKey('trigger_mark_all'),
          onPressed: () => performMarkAllRead(
            context,
            ref,
            scope: NotificationInboxTab.activity,
          ),
          child: const Text('Run'),
        ),
      ),
    );
  }
}
