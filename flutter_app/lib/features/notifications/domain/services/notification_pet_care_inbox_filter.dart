import '../entities/app_notification.dart';

/// Pet Care inbox visibility (Phase 3 §19 — hide frozen Shelter/Fostering emits).
class NotificationPetCareInboxFilter {
  const NotificationPetCareInboxFilter._();

  /// Wire types for frozen Shelter/Fostering domains — not shown in Pet Care.
  static const Set<String> frozenDomainWireTypes = {
    'fosterRequestReceived',
    'fosterRequestResponded',
    'fosterInvitationReceived',
    'fosterApprovalGranted',
    'fosterApprovalDeclined',
    'sessionStartingSoon',
    'sessionEndingSoon',
    'agreementWithdrawn',
    'connectionRequestReceived',
    'pendingFosterPlacementReceived',
    'pendingAdoptionPlacementReceived',
    'pendingCustodyTransferReceived',
    'fosterPlacementAccepted',
    'fosterPlacementDeclined',
    'fosterSessionEndingAwaitingReturn',
    'fosterPeriodEnded',
    'adoptionReadyToConfirm',
    'adoptionConfirmedOrg',
    'adoptionCompleteOwner',
    'adoptionCancelled',
    'adoptionJourneyUpdate',
    'placementActionUpdate',
  };

  static const String productAnnouncementWireType = 'adminMessageReceived';

  static bool isFrozenDomainNotification(AppNotification notification) =>
      frozenDomainWireTypes.contains(notification.wireType);

  static bool isProductAnnouncement(AppNotification notification) =>
      notification.wireType == productAnnouncementWireType;

  /// Removes frozen-domain rows. Product announcements are listed separately.
  static List<AppNotification> visibleActivityRows(
    Iterable<AppNotification> notifications,
  ) {
    return notifications
        .where((n) => !isFrozenDomainNotification(n))
        .where((n) => !isProductAnnouncement(n))
        .toList();
  }

  static List<AppNotification> productAnnouncements(
    Iterable<AppNotification> notifications,
  ) {
    return notifications.where(isProductAnnouncement).toList()
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
  }
}
