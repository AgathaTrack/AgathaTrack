import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// Asks, deletes [entry] for good and goes back to where the person came from
/// (CARE-ITEM-R-032). The server allows the owner only, on care that is open.
Future<void> deleteCare(
  BuildContext context,
  WidgetRef ref,
  HealthEntry entry,
) async {
  final l = AppLocalizations.of(context)!;
  final messenger = ScaffoldMessenger.of(context);
  final refresh = ref.read(careDataChangedProvider);
  final entries = ref.read(healthEntriesNotifierProvider.notifier);
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      key: const Key('delete_care_dialog'),
      title: Text(l.careDeleteCare),
      content: Text(
        entry.frequency == HealthFrequency.once
            ? l.deleteEntryNamedConfirm(entry.name)
            : l.deleteRecurringEntryNamedConfirm(entry.name),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(ctx).pop(false),
          child: Text(l.cancel),
        ),
        FilledButton(
          key: const Key('delete_care_confirm'),
          style: FilledButton.styleFrom(
            backgroundColor: Theme.of(ctx).colorScheme.error,
            foregroundColor: Theme.of(ctx).colorScheme.onError,
          ),
          onPressed: () => Navigator.of(ctx).pop(true),
          child: Text(l.delete),
        ),
      ],
    ),
  );
  if (confirmed != true) return;

  void announce(String message) => messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));

  try {
    await entries.delete(entry.id);
  } on HealthRemoteException catch (e) {
    final refused = e.statusCode >= 400 && e.statusCode < 500;
    announce(refused ? l.careDeleteNotAllowed : l.careDeleteFailed);
    if (refused) await refresh();
    return;
  } catch (_) {
    // The answer may be lost: show the care as it is now.
    announce(l.careDeleteFailed);
    await refresh();
    return;
  }
  announce(l.careDeleted);
  if (!context.mounted) return;
  handleShellBack(
    context,
    returnTo: shellReturnToFromState(GoRouterState.of(context)),
    defaultPath: '/pc/events',
  );
}
