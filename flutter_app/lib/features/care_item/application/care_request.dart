import 'dart:async';
import 'dart:developer' as developer;

import 'package:http/http.dart' as http;

import '../../../core/network/auth_http_client.dart';
import '../data/care_item_remote_datasource.dart';
import 'care_command_outcome.dart';

/// Runs one care request and maps every answer to a [CareOutcome].
Future<CareOutcome<T>> runCareRequest<T>(
  String action,
  Future<T> Function() call,
) async {
  try {
    return CareSucceeded(await call());
  } on CareHttpException catch (e) {
    final failure = mapCareHttpFailure(e);
    _log(action, failure, statusCode: e.statusCode);
    return CareFailed(failure);
  } on SessionExpiredException {
    const failure = CareNetworkFailure();
    _log(action, failure);
    return const CareFailed(failure);
  } on http.ClientException {
    const failure = CareNetworkFailure();
    _log(action, failure);
    return const CareFailed(failure);
  } on TimeoutException {
    const failure = CareNetworkFailure();
    _log(action, failure);
    return const CareFailed(failure);
  } on FormatException {
    const failure = CareUnknownFailure();
    _log(action, failure);
    return const CareFailed(failure);
  }
}

/// Error class and HTTP status only — no names, dates, notes or weights.
void _log(String action, CareCommandFailure failure, {int? statusCode}) {
  developer.log(
    '$action failed: ${failure.runtimeType}'
    '${statusCode == null ? '' : ' (HTTP $statusCode)'}',
    name: 'care.completion',
  );
}

/// HTTP answer → failure (§18.10, DN-9).
CareCommandFailure mapCareHttpFailure(CareHttpException e) {
  if (_isAlreadyUpdated(e)) return const CareNotOpenFailure();
  if (e.code == 'closure_owner_only') return const CareClosesNowFailure();
  if (e.closureConfirmation != null) {
    return CareClosesNowFailure(confirmation: e.closureConfirmation);
  }
  if (e.statusCode == 400) return CareValidationFailure(e.code ?? 'invalid');
  if (e.statusCode == 404) return const CareNotOpenFailure(gone: true);
  if (e.statusCode == 409) {
    return e.code == 'occurrence_not_open'
        ? const CareNotOpenFailure()
        : CareConflictFailure(e.code);
  }
  return CareUnknownFailure(e.statusCode);
}

/// Stale or empty bulk scope — show "Already updated", never raw JSON (FR-9).
bool _isAlreadyUpdated(CareHttpException e) {
  if (e.code == 'occurrence_not_open' || e.code == 'nothing_to_update') {
    return e.statusCode == 409 || e.statusCode == 400;
  }
  return false;
}
