import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../../core/theme/experience_colors.dart';
import '../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import '../../domain/entities/app_notification.dart';
import '../../domain/entities/notification_kind.dart';
import '../../domain/entities/notification_scope.dart';
import '../utils/notification_accent.dart';
import 'notification_kind_labels.dart';

/// Single notification row in the notifications list.
class NotificationTile extends ConsumerWidget {
  const NotificationTile({
    super.key,
    required this.notification,
    required this.onTap,
    required this.listScope,
    this.showActionNeeded = false,
  });

  final AppNotification notification;
  final VoidCallback onTap;
  final NotificationScope listScope;

  /// When true, shows an "Action needed" trailing chip (D9: administrative +
  /// open referenced object heuristic).
  final bool showActionNeeded;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final l = AppLocalizations.of(context)!;
    final xp = context.experienceColors;
    final accent = resolveNotificationAccent(context, listScope);
    final isUnread = !notification.isRead;
    final isAdministrative =
        notification.kind == NotificationKind.administrative;
    final kindLabel = notificationKindLabel(l, notification.kind);
    final isUrgent =
        isAdministrative &&
        notification.priority == NotificationPriority.urgent;
    final isResolved = isAdministrative && notification.resolvedAt != null;
    final stateLabel = isAdministrative
        ? (isResolved ? l.issueStatusResolved : l.notificationActionNeeded)
        : (isUnread ? l.notificationUnread : l.notificationRead);
    final semantics = <String>[
      kindLabel,
      notification.type.label,
      notification.title,
      formatNotificationRelativeTime(notification.createdAt),
      stateLabel,
      if (isUrgent) l.notificationUrgent,
      if (notification.petName != null && notification.petName!.isNotEmpty)
        'pet: ${notification.petName}',
    ];

    IconData icon;
    Color iconColor;

    final hasOrg =
        notification.organizationId != null &&
        notification.organizationId!.isNotEmpty;
    final hasPet = notification.petId != null && notification.petId!.isNotEmpty;
    final isOrgOnly = hasOrg && !hasPet;
    final useOrgAccent =
        listScope == NotificationScope.organization || isOrgOnly;

    switch (notification.type) {
      case NotificationType.overdue:
        icon = Icons.warning_amber_rounded;
        iconColor = theme.colorScheme.error;
        break;
      case NotificationType.dueSoon:
        icon = Icons.schedule;
        iconColor = xp.warning;
        break;
      case NotificationType.reminder:
        icon = Icons.schedule;
        iconColor = accent.primary;
        break;
      case NotificationType.completed:
        icon = Icons.check_circle;
        iconColor = xp.success;
        break;
      case NotificationType.general:
        icon = useOrgAccent ? Icons.business : Icons.notifications;
        iconColor = accent.primary;
        break;
    }

    final pets = ref.watch(petListProvider).valueOrNull ?? [];
    final pet = notification.petId != null
        ? pets.where((p) => p.id == notification.petId).firstOrNull
        : null;
    final petColor = pet != null ? resolvePetAccentColor(context, pet) : null;
    final organizationLabel = _organizationLabel(ref, notification, l);
    if (organizationLabel != null) {
      semantics.add(organizationLabel);
    }

    final tileColor = isUnread ? accent.unreadSurface : null;
    final stripColor = petColor ?? accent.primary.withAlpha(180);

    return Semantics(
      button: true,
      onTap: onTap,
      label: semantics.join(', '),
      child: ExcludeSemantics(
        child: InkWell(
          onTap: onTap,
          child: Container(
            color: tileColor,
            child: IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    width: 4,
                    decoration: BoxDecoration(
                      color: stripColor,
                      borderRadius: const BorderRadius.only(
                        topRight: Radius.circular(2),
                        bottomRight: Radius.circular(2),
                      ),
                    ),
                  ),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: CircleAvatar(
                              radius: 18,
                              backgroundColor: iconColor.withAlpha(30),
                              child: ExcludeSemantics(
                                child: Icon(icon, color: iconColor, size: 20),
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (organizationLabel != null)
                                  Padding(
                                    padding: const EdgeInsets.only(bottom: 2),
                                    child: Text(
                                      organizationLabel,
                                      style: theme.textTheme.labelMedium
                                          ?.copyWith(
                                            color: theme
                                                .colorScheme
                                                .onSurfaceVariant,
                                            fontWeight: FontWeight.w600,
                                          ),
                                    ),
                                  ),
                                if (notification.petName != null &&
                                    notification.petName!.isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(bottom: 2),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          Icons.pets,
                                          size: 13,
                                          color: petColor ?? accent.primary,
                                        ),
                                        const SizedBox(width: 4),
                                        Flexible(
                                          child: Text(
                                            notification.petName!,
                                            style: theme.textTheme.labelMedium
                                                ?.copyWith(
                                                  color:
                                                      petColor ??
                                                      accent.primary,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                Text(
                                  notification.title,
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    fontWeight: isUnread
                                        ? FontWeight.bold
                                        : FontWeight.normal,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  notification.message,
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: theme.colorScheme.onSurfaceVariant,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 4,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    Text(
                                      formatNotificationRelativeTime(
                                        notification.createdAt,
                                      ),
                                      style: theme.textTheme.labelSmall
                                          ?.copyWith(
                                            color: theme
                                                .colorScheme
                                                .onSurfaceVariant,
                                          ),
                                    ),
                                    _KindChip(
                                      label: kindLabel,
                                      color: accent.primary,
                                    ),
                                    if (!isAdministrative && isUnread)
                                      _StatusChip(
                                        icon: Icons.mark_email_unread_outlined,
                                        label: l.notificationUnread,
                                        color: accent.primary,
                                      ),
                                    if (showActionNeeded)
                                      _StatusChip(
                                        icon: Icons.assignment_late_outlined,
                                        label: l.notificationActionNeeded,
                                        color: xp.organizationPrimary,
                                      ),
                                    if (isResolved)
                                      _StatusChip(
                                        icon: Icons.check_circle_outline,
                                        label: l.issueStatusResolved,
                                        color: xp.success,
                                      ),
                                    if (isUrgent)
                                      _StatusChip(
                                        icon: Icons.priority_high,
                                        label: l.notificationUrgent,
                                        color: theme.colorScheme.error,
                                      ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _KindChip extends StatelessWidget {
  const _KindChip({required this.label, required this.color});

  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: color.withAlpha(20),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color,
          fontSize: 10,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

String? _organizationLabel(
  WidgetRef ref,
  AppNotification notification,
  AppLocalizations l,
) {
  if (notification.kind != NotificationKind.administrative) {
    return null;
  }
  final orgId = notification.organizationId;
  if (orgId == null || orgId.isEmpty) {
    return null;
  }
  final pets = ref.watch(petListProvider).valueOrNull ?? const [];
  for (final pet in pets) {
    if (pet.organizationId == orgId &&
        pet.organizationName != null &&
        pet.organizationName!.isNotEmpty) {
      return l.notificationFromOrganization(pet.organizationName!);
    }
  }
  return null;
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({
    required this.icon,
    required this.label,
    required this.color,
  });

  final IconData icon;
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        border: Border.all(color: color, width: 1),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: color),
          const SizedBox(width: 3),
          Text(
            label,
            style: TextStyle(
              color: color,
              fontSize: 10,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

String formatNotificationRelativeTime(DateTime dateTime) {
  final now = DateTime.now();
  final diff = now.difference(dateTime);
  if (diff.inMinutes < 60) {
    return '${diff.inMinutes}m ago';
  } else if (diff.inHours < 24) {
    return '${diff.inHours}h ago';
  } else {
    return DateFormat.Hm().format(dateTime);
  }
}
