import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/notifications/domain/entities/app_notification.dart';
import 'package:pet_profile_app/features/notifications/domain/entities/notification_kind.dart';
import 'package:pet_profile_app/features/notifications/domain/services/notification_pet_care_inbox_filter.dart';

void main() {
  AppNotification n(String wireType) => AppNotification(
    id: wireType,
    userId: 'u',
    title: wireType,
    message: 'm',
    type: NotificationType.general,
    wireType: wireType,
    isRead: false,
    createdAt: DateTime.utc(2026, 1, 1),
  );

  test('hides frozen foster placement notifications', () {
    expect(
      NotificationPetCareInboxFilter.isFrozenDomainNotification(
        n('pendingFosterPlacementReceived'),
      ),
      isTrue,
    );
    expect(
      NotificationPetCareInboxFilter.isFrozenDomainNotification(
        n('shareInviteReceived'),
      ),
      isFalse,
    );
  });

  test('visibleActivityRows drops frozen and announcements', () {
    final rows = NotificationPetCareInboxFilter.visibleActivityRows([
      n('pendingFosterPlacementReceived'),
      n('adminMessageReceived'),
      n('shareInviteReceived'),
    ]);
    expect(rows.map((e) => e.wireType), ['shareInviteReceived']);
  });
}
