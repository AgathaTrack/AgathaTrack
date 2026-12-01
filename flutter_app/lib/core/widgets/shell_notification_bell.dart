import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../l10n/app_localizations.dart';
import 'package:pet_profile_app/features/notifications/notifications.dart';
import 'notification_drawer_focus.dart';

/// Notification bell with unread badge for experience/org shells.
class ShellNotificationBell extends ConsumerStatefulWidget {
  const ShellNotificationBell({super.key});

  @override
  ConsumerState<ShellNotificationBell> createState() =>
      _ShellNotificationBellState();
}

class _ShellNotificationBellState extends ConsumerState<ShellNotificationBell> {
  final FocusNode _focusNode = FocusNode(debugLabel: 'notificationBell');

  @override
  void initState() {
    super.initState();
    NotificationDrawerFocus.bellFocusNode = _focusNode;
  }

  @override
  void dispose() {
    if (NotificationDrawerFocus.bellFocusNode == _focusNode) {
      NotificationDrawerFocus.bellFocusNode = null;
    }
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final indicator = ref.watch(notificationBellIndicatorProvider);
    final count = indicator.numericCount;
    final bellTooltip = count > 0
        ? l.drawerItemUnreadSemantics(l.notificationsBellTooltip, count)
        : indicator.showDot
        ? l.notificationsBellTooltip
        : l.notificationsBellTooltip;
    final Widget bellIcon;
    if (count > 0) {
      bellIcon = Badge(
        isLabelVisible: true,
        label: Text('$count'),
        child: const Icon(Icons.notifications_outlined),
      );
    } else if (indicator.showDot) {
      bellIcon = const Badge(
        isLabelVisible: true,
        smallSize: 8,
        child: Icon(Icons.notifications_outlined),
      );
    } else {
      bellIcon = const Icon(Icons.notifications_outlined);
    }

    return Semantics(
      button: true,
      label: bellTooltip,
      child: ExcludeSemantics(
        child: IconButton(
          key: const Key('experience_notification_bell'),
          focusNode: _focusNode,
          icon: bellIcon,
          onPressed: () => Scaffold.of(context).openEndDrawer(),
        ),
      ),
    );
  }
}
