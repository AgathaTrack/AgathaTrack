import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/widgets.dart';

import '../../features/auth/auth.dart';

class AuthChangeNotifier extends ChangeNotifier {
  AuthState _authState;
  bool _webSessionProbePending = kIsWeb;

  AuthChangeNotifier(this._authState);

  void update(AuthState newState) {
    final wasLoggedIn = _authState.isLoggedIn;
    final isNowLoggedIn = newState.isLoggedIn;
    final loadingChanged = _authState.isLoading != newState.isLoading;
    if (!newState.isLoading) {
      _webSessionProbePending = false;
    }
    _authState = newState;
    if (wasLoggedIn != isNowLoggedIn || loadingChanged) {
      notifyListeners();
    }
  }

  bool get isLoggedIn => _authState.isLoggedIn;
  bool get isLoading =>
      _authState.isLoading || (_webSessionProbePending && kIsWeb);
  bool get hasToken => _authState.accessToken != null;
}
