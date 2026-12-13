import 'package:go_router/go_router.dart';

/// Query flag set only on add-care routes launched from compact Care (#2979).
const careOriginAddQueryParam = 'careOrigin';

/// Normalized add-care path (`/care/add` or `/pet/:id/care/add`) without query.
String careAddPathOnly({String? petId}) =>
    petId == null ? '/care/add' : '/pet/$petId/care/add';

bool isCareOriginAddUri(Uri uri, {String? entryId}) {
  if (entryId != null && entryId.isNotEmpty) return false;
  if (uri.queryParameters[careOriginAddQueryParam] != '1') return false;
  final path = uri.path;
  if (path == '/care/add') return true;
  return RegExp(r'^/pet/[^/]+/care/add$').hasMatch(path);
}

bool isCareOriginAddRoute(GoRouterState state, {String? entryId}) =>
    isCareOriginAddUri(state.uri, entryId: entryId);
