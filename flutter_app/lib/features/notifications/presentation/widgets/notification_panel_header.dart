import 'package:flutter/material.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'notification_inbox_overflow_menu.dart';

/// Title, close control, and overflow menu for the wide notification drawer (IN-01, IN-02).
class NotificationPanelHeader extends StatelessWidget {
  const NotificationPanelHeader({
    super.key,
    required this.l,
    required this.theme,
    required this.onClose,
    required this.onOpenSettings,
    this.onMarkAllRead,
  });

  final AppLocalizations l;
  final ThemeData theme;
  final VoidCallback onClose;
  final VoidCallback onOpenSettings;
  final VoidCallback? onMarkAllRead;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 4, 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: Text(
              l.notifications,
              style: theme.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          Semantics(
            identifier: 'notification_panel_close',
            button: true,
            label: l.notificationCloseDrawer,
            child: IconButton(
              tooltip: l.notificationCloseDrawer,
              constraints: const BoxConstraints.tightFor(width: 48, height: 48),
              onPressed: onClose,
              icon: const Icon(Icons.close),
            ),
          ),
          NotificationInboxOverflowMenu(
            onOpenSettings: onOpenSettings,
            onMarkAllRead: onMarkAllRead,
          ),
        ],
      ),
    );
  }
}
