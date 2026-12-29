import 'package:flutter/material.dart';

import '../../../../l10n/app_localizations.dart';

/// Overflow menu: mark all read (selected tab) and notification settings (IN-02).
class NotificationInboxOverflowMenu extends StatelessWidget {
  const NotificationInboxOverflowMenu({
    super.key,
    required this.onOpenSettings,
    this.onMarkAllRead,
  });

  final VoidCallback onOpenSettings;
  final VoidCallback? onMarkAllRead;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return Semantics(
      identifier: 'notification_inbox_overflow_menu',
      label: l.notificationInboxOverflowTooltip,
      child: PopupMenuButton<_NotificationInboxOverflowAction>(
        tooltip: l.notificationInboxOverflowTooltip,
        padding: EdgeInsets.zero,
        icon: const Icon(Icons.more_vert, size: 24),
        style: IconButton.styleFrom(
          minimumSize: const Size(48, 48),
          fixedSize: const Size(48, 48),
        ),
        onSelected: (action) {
          switch (action) {
            case _NotificationInboxOverflowAction.markAllRead:
              onMarkAllRead?.call();
              return;
            case _NotificationInboxOverflowAction.settings:
              onOpenSettings();
              return;
          }
        },
        itemBuilder: (context) => [
          PopupMenuItem(
            key: const ValueKey('notification_overflow_mark_all_read'),
            value: _NotificationInboxOverflowAction.markAllRead,
            enabled: onMarkAllRead != null,
            child: Text(l.markAllRead),
          ),
          PopupMenuItem(
            key: const ValueKey('notification_overflow_settings'),
            value: _NotificationInboxOverflowAction.settings,
            child: Text(l.notificationSettingsTooltip),
          ),
        ],
      ),
    );
  }
}

enum _NotificationInboxOverflowAction { markAllRead, settings }
