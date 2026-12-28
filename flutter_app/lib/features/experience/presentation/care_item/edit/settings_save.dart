import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';

/// The answer to a settings save (CARE-SCHEDULE-MANAGEMENT-R-018).
sealed class SettingsOutcome {
  const SettingsOutcome();
}

class SettingsSaved extends SettingsOutcome {
  const SettingsSaved({this.closed = false});

  /// The change closed the care.
  final bool closed;
}

/// Nothing was saved, or its answer was lost. The draft now sits on the latest
/// values, so saving again is a decision made knowing them.
class SettingsReview extends SettingsOutcome {
  const SettingsReview({required this.uncertain});

  /// The connection failed; otherwise the care itself had changed.
  final bool uncertain;
}

class SettingsNoAccess extends SettingsOutcome {
  const SettingsNoAccess();
}

class SettingsRefused extends SettingsOutcome {
  const SettingsRefused(this.failure);

  final CareCommandFailure failure;
}

/// Saves what [changes] reads from [form] at that moment, all or nothing.
Future<SettingsOutcome> saveCareSettings(
  WidgetRef ref, {
  required String entryId,
  required HealthEntryFormController form,
  required Map<String, Object?> Function() changes,
  CareDatesPreview? preview,
}) async {
  final outcome = await ref
      .read(careItemEditServiceProvider)
      .saveSettings(
        entryId: entryId,
        changes: changes(),
        version: form.saved?.version ?? '',
        preview: preview,
      );
  switch (outcome) {
    case CareSucceeded(:final value):
      return SettingsSaved(closed: value);
    case CareFailed(failure: CareUnknownFailure(statusCode: 403)):
      return const SettingsNoAccess();
    case CareFailed(:final failure)
        when failure is CareValidationFailure ||
            failure is CareNotOpenFailure ||
            (failure is CareConflictFailure &&
                failure.code == 'care_item_closed'):
      return SettingsRefused(failure);
    case CareFailed(:final failure):
      return _checkAgain(form, changes, failure, preview);
  }
}

/// Reads the care again before anything can be sent twice.
Future<SettingsOutcome> _checkAgain(
  HealthEntryFormController form,
  Map<String, Object?> Function() changes,
  CareCommandFailure failure,
  CareDatesPreview? preview,
) async {
  final HealthEntry? latest;
  try {
    latest = await form.reloadKeepingDraft();
  } catch (_) {
    return SettingsRefused(failure);
  }
  final uncertain =
      failure is CareNetworkFailure || failure is CareUnknownFailure;
  if (latest == null) return const SettingsRefused(CareNotOpenFailure());
  if (isHealthEntrySeriesClosed(latest)) {
    return uncertain && (preview?.closesCare ?? false)
        ? const SettingsSaved(closed: true)
        : const SettingsRefused(CareConflictFailure('care_item_closed'));
  }
  if (!latest.permissions.canManage) return const SettingsNoAccess();
  // Everything asked for is already stored: the save went through.
  if (uncertain && changes().isEmpty) return const SettingsSaved();
  return SettingsReview(uncertain: uncertain);
}
