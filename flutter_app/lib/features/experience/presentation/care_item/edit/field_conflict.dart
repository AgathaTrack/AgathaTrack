import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// The answer to a partial save (CARE-SCHEDULE-MANAGEMENT-R-015).
sealed class FieldsOutcome {
  const FieldsOutcome();
}

class FieldsSaved extends FieldsOutcome {
  const FieldsSaved();
}

/// Someone else changed a field being saved. Nothing was written; saving again
/// uses the versions in [latest], so it is a decision made knowing them.
class FieldsConflict extends FieldsOutcome {
  const FieldsConflict(this.latest);

  final CareItemFields latest;
}

class FieldsFailed extends FieldsOutcome {
  const FieldsFailed(this.failure);

  final CareCommandFailure failure;
}

/// Saves [changes] read at [saved]. Safe to repeat after a lost answer: the
/// server accepts a value that is already stored.
Future<FieldsOutcome> saveCareFields(
  CareItemEditService service, {
  required String entryId,
  required Map<String, Object> changes,
  required CareItemFields saved,
}) async {
  final outcome = await service.saveFields(
    entryId: entryId,
    changes: changes,
    versions: saved.versions,
  );
  switch (outcome) {
    case CareSucceeded():
      return const FieldsSaved();
    case CareFailed(failure: CareConflictFailure(code: 'fields_changed')):
      final latest = await service.loadFields(entryId);
      return switch (latest) {
        CareSucceeded(:final value) when value.canSave => FieldsConflict(value),
        CareSucceeded() => const FieldsFailed(CareUnknownFailure(403)),
        CareFailed(:final failure) => FieldsFailed(failure),
      };
    case CareFailed(:final failure):
      return FieldsFailed(failure);
  }
}

String careEditFailureText(AppLocalizations l, CareCommandFailure failure) {
  return switch (failure) {
    CareConflictFailure(code: 'care_item_closed') => l.careEditClosed,
    CareNotOpenFailure() => l.careEditGone,
    _ => l.careCommandFailed,
  };
}
