import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/widgets/app_logo_title.dart';
import '../../../../core/widgets/shell_plain_back_button.dart';
import '../../../../core/widgets/async_state/async_error_state.dart';
import '../../../../core/widgets/async_state/labelled_progress.dart';
import '../../../../l10n/app_localizations.dart';
import '../../domain/entities/app_notification.dart';
import '../../domain/entities/notification_scope.dart';
import '../../domain/services/notification_inbox_v2_rules.dart';
import '../../domain/services/notification_scope_rules.dart';
import '../providers/notification_inbox_session.dart';
import '../providers/notification_providers.dart';
import '../utils/mark_all_read_action.dart';
import '../utils/mark_all_read_eligibility.dart';
import '../utils/notification_navigation.dart';
import '../widgets/notification_inbox_list.dart';
import '../widgets/notification_inbox_tab_bar.dart';
import '../widgets/notification_inbox_v2_explainer.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key, this.backPath = '/', this.scope});

  final String backPath;

  /// When null, scope is inferred from [backPath] (`/o/*` → organisation).
  final NotificationScope? scope;

  @override
  ConsumerState<NotificationsScreen> createState() =>
      _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  NotificationScope get _effectiveScope {
    final explicit = widget.scope;
    if (explicit != null) return explicit;
    return widget.backPath.startsWith('/o/')
        ? NotificationScope.organization
        : NotificationScope.guardian;
  }

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      ref.read(notificationsProvider.notifier).checkDueEntries();
    });
  }

  @override
  Widget build(BuildContext context) {
    final notificationsAsync = ref.watch(notificationsProvider);
    final l = AppLocalizations.of(context)!;
    final selectedTab = ref.watch(notificationInboxSessionTabProvider);

    final prefs = ref.watch(notificationPreferencesProvider).valueOrNull;
    final mutedIds = prefs?.mutedPetIds.toSet() ?? {};
    final pets = ref.watch(petListProvider).valueOrNull ?? [];

    List<AppNotification> scoped(List<AppNotification> all) =>
        NotificationScopeRules.filter(
          all,
          _effectiveScope,
          pets,
          mutedPetIds: mutedIds,
        );

    final visible = notificationsAsync.valueOrNull == null
        ? const <AppNotification>[]
        : scoped(notificationsAsync.valueOrNull!);

    final markAllEligible = MarkAllReadEligibility.isEligible(
      isLoading: notificationsAsync.isLoading,
      notifications: visible,
      tab: selectedTab,
    );

    return Scaffold(
      appBar: AppBar(
        title: AppLogoTitle(title: l.notifications),
        leading: ShellPlainBackButton(
          onPressed: () => context.go(widget.backPath),
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.settings_outlined),
            tooltip: l.notificationSettingsTooltip,
            onPressed: () => context.push('/notifications/settings'),
          ),
          TextButton.icon(
            key: const Key('mark_all_read_button'),
            icon: const Icon(Icons.done_all, size: 18),
            label: Text(l.markAllRead),
            onPressed: markAllEligible
                ? () => performMarkAllRead(context, ref, scope: selectedTab)
                : null,
          ),
        ],
      ),
      body: notificationsAsync.when(
        loading: () => Center(child: LabelledProgress(label: l.loadingLabel)),
        error: (error, _) => AsyncErrorState(
          title: l.notificationsLoadError,
          onRetry: () => ref.read(notificationsProvider.notifier).refresh(),
        ),
        data: (allNotifications) {
          final notifications = scoped(allNotifications);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              NotificationInboxTabBar(
                selected: selectedTab,
                onSelected: (tab) =>
                    ref
                            .read(notificationInboxSessionTabProvider.notifier)
                            .state =
                        tab,
                activityIndicatorCount:
                    NotificationInboxV2Rules.activityTabIndicatorCount(visible),
                forYouShowDot: NotificationInboxV2Rules.forYouTabShowDot(
                  visible,
                ),
              ),
              NotificationInboxV2Explainer(
                onOpenActions: (context) =>
                    navigateToNotificationActions(context),
              ),
              Expanded(
                child: NotificationInboxList(
                  notifications: notifications,
                  selectedTab: selectedTab,
                  listScope: _effectiveScope,
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
