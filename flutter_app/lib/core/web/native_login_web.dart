import 'dart:js_interop';
import 'dart:ui_web' as ui_web;

import 'package:web/web.dart' as web;

/// Platform view type for the inline native login form on web.
const nativeLoginInlineViewType = 'agatha-native-login-inline';

bool _inlineViewRegistered = false;

/// The form root, kept by reference because it is detached from `document`
/// while the platform-view container is not yet attached.
web.Element? _mountedRoot;

/// Registers the [HtmlElementView] factory that mounts `#agatha-native-login`.
void ensureNativeLoginInlineViewRegistered() {
  if (_inlineViewRegistered) return;
  _inlineViewRegistered = true;

  ui_web.platformViewRegistry.registerViewFactory(nativeLoginInlineViewType, (
    int viewId,
  ) {
    final container = web.document.createElement('div') as web.HTMLDivElement;
    container.style.width = '100%';
    container.style.height = '100%';
    container.style.display = 'block';

    final root =
        web.document.getElementById('agatha-native-login')
            as web.HTMLDivElement?;
    if (root != null) {
      root.style.height = 'auto';
      container.append(root);
      _mountedRoot = root;
    }

    return container;
  });
}

/// Initial slot height before the mounted form has been measured.
const nativeLoginInitialHeight = 268.0;

/// Reports the natural rendered height of the mounted form via
/// `ResizeObserver` (covers text-size, width and validation-error changes).
/// The form root has `height: auto`, so it is measured independently of the
/// slot's assigned height.
class NativeLoginHeightObserver {
  web.ResizeObserver? _observer;
  web.Element? _target;

  void start(void Function(double height) onHeight) {
    final root =
        _mountedRoot ?? web.document.getElementById('agatha-native-login');
    if (root == null) return;
    _target = root;
    void report() {
      final h = root.getBoundingClientRect().height;
      if (h > 0) onHeight(h);
    }

    report();
    _observer = web.ResizeObserver(
      ((JSArray<web.ResizeObserverEntry> _, web.ResizeObserver __) => report())
          .toJS,
    )..observe(root);
  }

  void dispose() {
    final target = _target;
    if (target != null) _observer?.unobserve(target);
    _observer?.disconnect();
    _observer = null;
    _target = null;
  }
}

/// Handle to the JS controller object defined in `web/index.html`
/// (`window.agathaNativeLogin`). Null when the markup is absent.
@JS('agathaNativeLogin')
external _NativeLoginController? get _controller;

extension type _NativeLoginController._(JSObject _) implements JSObject {
  external void configure(
    JSString emailLabel,
    JSString passwordLabel,
    JSString signInLabel,
    JSString forgotLabel,
    JSString emailRequiredLabel,
    JSString passwordRequiredLabel,
  );
  external void attach();
  external void detach();
  external void setError(JSString message);
  external void setBusy(JSBoolean busy);
  external set onSubmit(JSFunction value);
  external set onForgot(JSFunction value);
}

/// Web implementation that drives the native HTML login `<form>` so that
/// password-manager browser extensions can detect and autofill it.
///
/// Authentication itself stays in Dart: the JS form only sources credentials
/// and invokes the registered Dart callbacks. Dart then drives the form's
/// busy/error state once the login future settles.
class NativeLogin {
  bool get isAvailable => _controller != null;

  void attachInline({
    required String emailLabel,
    required String passwordLabel,
    required String signInLabel,
    required String forgotLabel,
    required String emailRequiredLabel,
    required String passwordRequiredLabel,
    required void Function(String email, String password) onSubmit,
    required void Function() onForgot,
  }) {
    final c = _controller;
    if (c == null) return;
    c.onSubmit = ((JSString e, JSString p) => onSubmit(
      e.toDart,
      p.toDart,
    )).toJS;
    c.onForgot = (() => onForgot()).toJS;
    c.configure(
      emailLabel.toJS,
      passwordLabel.toJS,
      signInLabel.toJS,
      forgotLabel.toJS,
      emailRequiredLabel.toJS,
      passwordRequiredLabel.toJS,
    );
    c.attach();
  }

  void detach() => _controller?.detach();

  void setError(String message) => _controller?.setError(message.toJS);

  void setBusy(bool busy) => _controller?.setBusy(busy.toJS);
}

/// Returns the platform implementation of [NativeLogin].
NativeLogin createNativeLogin() => NativeLogin();
