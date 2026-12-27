import '../../../core/utils/calendar_date.dart';
import '../data/care_item_remote_datasource.dart';
import '../domain/care_item_fields.dart';
import '../domain/date_move_preview.dart';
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

  Future<CareOutcome<DateMovePreview>> previewMove({
    required String entryId,
    required String occurrenceId,
    required DateTime date,
    required DateMoveScope scope,
  }) {
    return runCareRequest('preview_move', () async {
      return DateMovePreview.fromJson(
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
    required DateMovePreview preview,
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

  Map<String, dynamic> _move(DateTime date, DateMoveScope scope) => {
    'scheduled_date': toCalendarDateString(date),
    'scope': scope.wire,
  };
}
