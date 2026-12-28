import 'package:flutter/material.dart';

import '../../../../l10n/app_localizations.dart';
import '../../application/care_command_outcome.dart';

/// Asks the owner to agree that a change closes the care for good
/// (CARE-SCHEDULE-MANAGEMENT-R-014). True only on an explicit yes.
Future<bool> showClosesCareDialog(BuildContext context) async {
  final l = AppLocalizations.of(context)!;
  final agreed = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      key: const Key('closes_care_dialog'),
      title: Text(l.careClosesNowTitle),
      content: Text(l.careClosesNowBody),
      actions: [
        TextButton(
          key: const Key('closes_care_cancel'),
          onPressed: () => Navigator.of(ctx).pop(false),
          child: Text(l.careKeepEditing),
        ),
        FilledButton(
          key: const Key('closes_care_confirm'),
          style: FilledButton.styleFrom(
            backgroundColor: Theme.of(ctx).colorScheme.error,
            foregroundColor: Theme.of(ctx).colorScheme.onError,
          ),
          onPressed: () => Navigator.of(ctx).pop(true),
          child: Text(l.careClosesNowConfirm),
        ),
      ],
    ),
  );
  return agreed ?? false;
}

/// Sends a change and, when it would close the care, asks the owner first and
/// repeats it with their agreement. Null when they went back to editing.
Future<CareOutcome<T>?> sendWithClosureReview<T>(
  BuildContext context,
  Future<CareOutcome<T>> Function(String? confirmation) send,
) async {
  var outcome = await send(null);
  while (outcome is CareFailed<T>) {
    final failure = outcome.failure;
    if (failure is! CareClosesNowFailure || failure.ownerOnly) break;
    if (!context.mounted || !await showClosesCareDialog(context)) return null;
    outcome = await send(failure.confirmation);
  }
  return outcome;
}
