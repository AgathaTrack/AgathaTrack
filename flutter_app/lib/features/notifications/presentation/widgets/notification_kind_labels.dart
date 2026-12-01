import '../../../../l10n/app_localizations.dart';
import '../../domain/entities/notification_kind.dart';

/// User-facing category label for a notification kind (v2 inbox).
String notificationKindLabel(AppLocalizations l, NotificationKind kind) {
  switch (kind) {
    case NotificationKind.relationship:
      return l.notificationKindRelationship;
    case NotificationKind.administrative:
      return l.notificationKindUpdate;
    case NotificationKind.account:
      return l.notificationKindAccountSecurity;
    case NotificationKind.suggestion:
      return l.notificationKindSuggestion;
    case NotificationKind.care:
      return l.notificationKindCare;
  }
}
