import 'package:flutter/foundation.dart' show kIsWeb;

bool get _designReviewEnabled {
  final host = Uri.base.host.toLowerCase();
  return host == '127.0.0.1' ||
      host == 'localhost' ||
      host.endsWith('.replit.dev');
}

/// Web deep links and refresh: honour the browser path (path URL strategy).
String resolveRouterInitialLocation() {
  if (_designReviewEnabled && Uri.base.path == '/preview/guardian-desk') {
    return '/preview/guardian-desk';
  }
  if (kIsWeb) {
    final path = Uri.base.path;
    if (path.isNotEmpty && path != '/') {
      final query = Uri.base.query;
      return query.isEmpty ? path : '$path?$query';
    }
    final fragment = Uri.base.fragment;
    if (fragment.startsWith('/')) {
      return fragment;
    }
  }
  return '/';
}
