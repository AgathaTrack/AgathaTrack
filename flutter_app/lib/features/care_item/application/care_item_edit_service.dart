import '../../../core/utils/calendar_date.dart';
import '../data/care_item_remote_datasource.dart';
import '../domain/care_item_fields.dart';
import '../domain/care_dates_preview.dart';
import 'care_command_outcome.dart';
import 'care_request.dart';

/// Reads and saves for the focused editors on Care details and Care date.
class CareItemEditService {
  const CareItemEditService(this._remote);

  final CareItemRemoteDataSource _remote;

  Future<CareOutcome<CareItemFields>> loadFields(String entryId) {
    return runCareRequest(
      'load_fields',
      () async => CareItemFields.fromJson(await _remote.getCareItem(entryId)),
    );
  }

  /// Saves [changes] (wire names) read at [versions], all or nothing.
  Future<CareOutcome<void>> saveFields({
    required String entryId,
    required Map<String, Object> changes,
    required Map<String, String> versions,
  }) {
    return runCareRequest('save_fields', () async {
      await _remote.patchCareItem(entryId, {
        'fields': changes,
        'field_versions': {
          for (final field in changes.keys) field: ?versions[field],
        },
      });
    });
  }

  Future<CareOutcome<CareDatesPreview>> previewMove({
    required String entryId,
    required String occurrenceId,
    required DateTime date,
    required DateMoveScope scope,
  }) {
    return runCareRequest('preview_move', () async {
      return CareDatesPreview.fromJson(
        await _remote.postOccurrenceAction(
          entryId,
          occurrenceId,
          'reschedule?preview=true',
          _move(date, scope),
        ),
      );
    });
  }

  /// Saves exactly the move that [preview] described.
  Future<CareOutcome<DateMoveResult>> saveMove({
    required String entryId,
    required String occurrenceId,
    required DateTime date,
    required DateMoveScope scope,
    required CareDatesPreview preview,
  }) {
    return runCareRequest('change_date', () async {
      final body = await _remote
          .postOccurrenceAction(entryId, occurrenceId, 'reschedule', {
            ..._move(date, scope),
            'version': preview.version,
            'preview_token': preview.token,
            if (preview.closesCare)
              'closure_confirmation': ?preview.closureConfirmation,
          });
      final entry = body['entry'];
      return DateMoveResult(
        closed: entry is Map && entry['status'] == 'closed',
        undoToken: body['undo_token'] as String?,
      );
    });
  }

  /// What saving [changes] (wire names) would do to the care's dates.
  Future<CareOutcome<CareDatesPreview>> previewSettings({
    required String entryId,
    required Map<String, Object?> changes,
    required String version,
  }) {
    return runCareRequest('preview_settings', () async {
      return CareDatesPreview.fromJson(
        await _remote.patchCareSettings(entryId, {
          'fields': changes,
          'version': version,
        }, preview: true),
      );
    });
  }

  /// Saves [changes] together, or nothing. With a [preview], saves exactly the
  /// effect it described. True when the care closed.
  Future<CareOutcome<bool>> saveSettings({
    required String entryId,
    required Map<String, Object?> changes,
    required String version,
    CareDatesPreview? preview,
  }) {
    return runCareRequest('save_settings', () async {
      final entry = await _remote.patchCareSettings(entryId, {
        'fields': changes,
        'version': preview?.version ?? version,
        'preview_token': ?preview?.token,
        if (preview?.closesCare ?? false)
          'closure_confirmation': ?preview?.closureConfirmation,
      });
      return entry['status'] == 'closed';
    });
  }

  Map<String, dynamic> _move(DateTime date, DateMoveScope scope) => {
    'scheduled_date': toCalendarDateString(date),
    'scope': scope.wire,
  };
}
