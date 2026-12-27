import 'dart:js_interop';

import 'package:web/web.dart' as web;

final JSFunction _warn = ((web.BeforeUnloadEvent event) {
  event.preventDefault();
}).toJS;

/// Lets the browser ask before the tab is closed or reloaded.
void setLeaveWarning({required bool enabled}) {
  web.window.removeEventListener('beforeunload', _warn);
  if (enabled) web.window.addEventListener('beforeunload', _warn);
}
