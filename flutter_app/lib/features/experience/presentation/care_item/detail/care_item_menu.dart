import 'package:flutter/material.dart';

import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';

/// Care item overflow menu (D-CIE-017): Plan another date, Pause/Resume, Delete care.
class CareItemMenu extends StatelessWidget {
  const CareItemMenu({
    super.key,
    required this.entry,
    required this.isClosed,
    required this.onPause,
    required this.onResume,
    this.onPlanAnotherDate,
    this.onDelete,
  });

  final HealthEntry entry;
  final bool isClosed;
  final VoidCallback onPause;
  final VoidCallback onResume;
  final VoidCallback? onPlanAnotherDate;

  /// Null for everyone but the record owner.
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;

    return Semantics(
      identifier: 'care_item_menu',
      child: PopupMenuButton<CareItemMenuAction>(
        key: const Key('care_item_menu'),
        tooltip: l.careItemMenuTooltip,
        onSelected: (action) {
          switch (action) {
            case CareItemMenuAction.pause:
              onPause();
            case CareItemMenuAction.resume:
              onResume();
            case CareItemMenuAction.planAnotherDate:
              onPlanAnotherDate?.call();
            case CareItemMenuAction.delete:
              onDelete?.call();
          }
        },
        itemBuilder: (context) {
          final items = <PopupMenuEntry<CareItemMenuAction>>[];
          if (onPlanAnotherDate != null && !isClosed && !entry.isPaused) {
            items.add(
              PopupMenuItem(
                value: CareItemMenuAction.planAnotherDate,
                child: Text(l.carePlanAnotherDate),
              ),
            );
          }
          if (!isClosed && !entry.isPaused && entry.status == 'active') {
            items.add(
              PopupMenuItem(
                value: CareItemMenuAction.pause,
                child: Text(l.careItemMenuPause),
              ),
            );
          }
          if (entry.isPaused) {
            items.add(
              PopupMenuItem(
                value: CareItemMenuAction.resume,
                child: Text(l.careItemMenuResume),
              ),
            );
          }
          if (onDelete != null && !isClosed) {
            items.add(
              PopupMenuItem(
                key: const Key('care_item_menu_delete'),
                value: CareItemMenuAction.delete,
                child: Text(
                  l.careDeleteCare,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ),
            );
          }
          return items;
        },
      ),
    );
  }
}

enum CareItemMenuAction { pause, resume, planAnotherDate, delete }
