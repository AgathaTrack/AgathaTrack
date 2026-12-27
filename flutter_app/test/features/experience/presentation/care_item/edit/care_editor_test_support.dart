import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/core/router/unsaved_draft.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// A care server that keeps every request and answers from [answer].
class FakeCareServer {
  FakeCareServer(this.answer);

  FutureOr<http.Response> Function(http.Request request) answer;
  final List<http.Request> requests = [];

  late final http.Client client = MockClient((request) async {
    requests.add(request);
    return answer(request);
  });

  List<http.Request> sent(String method) =>
      requests.where((r) => r.method == method).toList();
}

http.Response jsonAnswer(Object body, [int status = 200]) =>
    http.Response(json.encode(body), status);

http.Response refusal(
  int status,
  String code, [
  Map<String, dynamic> more = const {},
]) => jsonAnswer({'error': 'no', 'code': code, ...more}, status);

Map<String, dynamic> bodyOf(http.Request request) =>
    json.decode(request.body) as Map<String, dynamic>;

/// Counts reloads after a change.
class Reloads {
  int count = 0;
}

/// [child] on a routed screen, with a Back button and a page to leave for.
Widget careEditorApp({
  required FakeCareServer server,
  required Reloads reloads,
  required Widget child,
  List<Override> overrides = const [],
}) {
  final router = GoRouter(
    initialLocation: '/care',
    routes: [
      GoRoute(
        path: '/care',
        onExit: confirmLeaveDraftOnExit,
        builder: (context, _) => Scaffold(
          appBar: AppBar(
            leading: BackButton(
              onPressed: () => handleShellBack(context, defaultPath: '/other'),
            ),
            actions: [
              TextButton(
                onPressed: () => context.go('/other'),
                child: const Text('go away'),
              ),
            ],
          ),
          body: SingleChildScrollView(child: child),
        ),
      ),
      GoRoute(
        path: '/other',
        builder: (_, __) => const Scaffold(body: Text('other page')),
      ),
      GoRoute(
        path: '/pet/:petId/events/:entryId/edit',
        builder: (_, __) => const Scaffold(body: Text('full form')),
      ),
    ],
  );
  return ProviderScope(
    overrides: [
      careItemHttpClientProvider.overrideWithValue(server.client),
      careDataChangedProvider.overrideWithValue(() async => reloads.count++),
      ...overrides,
    ],
    child: MaterialApp.router(
      theme: AppTheme.lightTheme,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      routerConfig: router,
    ),
  );
}

void useWindow(WidgetTester tester, Size size) {
  tester.view
    ..devicePixelRatio = 1
    ..physicalSize = size;
  addTearDown(tester.view.reset);
}

bool isEnabled(WidgetTester tester, String key) =>
    tester.widget<ButtonStyleButton>(find.byKey(Key(key))).onPressed != null;

Future<void> tapKey(WidgetTester tester, String key) async {
  await tester.ensureVisible(find.byKey(Key(key)));
  await tester.tap(find.byKey(Key(key)));
  await tester.pumpAndSettle();
}
