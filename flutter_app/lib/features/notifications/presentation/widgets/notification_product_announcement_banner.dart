import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../l10n/app_localizations.dart';
import '../../domain/entities/app_notification.dart';
import '../providers/notification_providers.dart';

/// Collapsed product announcements (`adminMessageReceived`) — one dismissible row.
class NotificationProductAnnouncementBanner extends ConsumerWidget {
  const NotificationProductAnnouncementBanner({
    super.key,
    required this.announcements,
  });

  final List<AppNotification> announcements;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (announcements.isEmpty) return const SizedBox.shrink();

    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final latest = announcements.first;
    final summary = announcements.length == 1
        ? latest.title
        : l.notificationProductAnnouncementsSummary(announcements.length);

    return Material(
      color: theme.colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              Icons.campaign_outlined,
              color: theme.colorScheme.primary,
              size: 22,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l.notificationProductAnnouncementsTitle,
                    style: theme.textTheme.titleSmall,
                  ),
                  const SizedBox(height: 2),
                  Text(summary, style: theme.textTheme.bodyMedium),
                ],
              ),
            ),
            IconButton(
              tooltip: l.notificationProductAnnouncementsDismiss,
              onPressed: () => _dismissAll(ref),
              icon: const Icon(Icons.close),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _dismissAll(WidgetRef ref) async {
    final notifier = ref.read(notificationsProvider.notifier);
    for (final announcement in announcements) {
      if (!announcement.isRead) {
        await notifier.markAsRead(announcement.id);
      }
    }
  }
}
