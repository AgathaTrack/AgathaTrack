import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:pet_profile_app/core/providers/api_base_url_provider.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/core/router/unsaved_draft.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/auth/auth.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/data/datasources/health_remote_datasource.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../../../helpers/fakes.dart';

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

/// A weekly fixed item as the server returns it; [more] replaces values.
Map<String, dynamic> careItemJson([Map<String, dynamic> more = const {}]) => {
  'id': 'e1',
  'pet_id': 'pet-1',
  'name': 'Pill',
  'type': 'medication',
  'dosage': '',
  'notes': '',
  'frequency': 'weekly',
  'frequency_interval': 1,
  'recurrence_anchor': 'from_due_date',
  'start_date': '2026-06-01',
  'next_due_date': '2026-06-08',
  'remind_days_before': 1,
  'care_family': 'medication',
  'version': 'v1',
  'field_versions': {'remind_days_before': 'r1'},
  ...more,
};

/// A preview that moves the next date to 9 June 2026.
Map<String, dynamic> datesPreviewJson([Map<String, dynamic> more = const {}]) =>
    {
      'version': 'v1',
      'preview_token': 't1',
      'previous_dates': [
        {'date': '2026-06-08', 'times': <String>[], 'estimated': false},
      ],
      'dates': [
        {'date': '2026-06-09', 'times': <String>[], 'estimated': false},
      ],
      'warnings': <Map<String, dynamic>>[],
      'closes_care': false,
      'closure_confirmation': null,
      ...more,
    };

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
  AuthNotifier? auth,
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
    ],
  );
  return ProviderScope(
    overrides: [
      careItemHttpClientProvider.overrideWithValue(server.client),
      healthDataSourceProvider.overrideWithValue(
        HealthRemoteDataSourceImpl(
          baseUrl: 'http://test.local',
          client: server.client,
        ),
      ),
      apiBaseUrlProvider.overrideWithValue('http://test.local'),
      authProvider.overrideWith((ref) => auth ?? FakeAuthNotifier()),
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

/// The smallest phone, twice the text size, in French (the longest labels).
void useSmallestPhone(WidgetTester tester) {
  useWindow(tester, const Size(320, 640));
  tester.platformDispatcher
    ..textScaleFactorTestValue = 2
    ..localesTestValue = const [Locale('fr')];
  addTearDown(tester.platformDispatcher.clearAllTestValues);
}

/// Whether the keyboard focus is on, or inside, the widget with [key].
bool hasFocus(WidgetTester tester, String key) =>
    _isInside(FocusManager.instance.primaryFocus!.context!, Key(key));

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

/// Contrast, 48 px targets and names of everything on screen (WCAG AA).
Future<void> expectAccessible(WidgetTester tester) async {
  final semantics = tester.ensureSemantics();
  await tester.pumpAndSettle();
  await expectLater(tester, meetsGuideline(textContrastGuideline));
  await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
  await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  semantics.dispose();
}

/// Tab reaches [saveKey] and never leaves the open sheet or dialog.
Future<void> expectKeyboardStaysIn(WidgetTester tester, String saveKey) async {
  final route = ModalRoute.of(tester.element(find.byKey(Key(saveKey))));
  var reached = false;
  for (var i = 0; i < 40; i++) {
    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.pump();
    final focused = FocusManager.instance.primaryFocus!.context!;
    expect(
      ModalRoute.of(focused),
      same(route),
      reason: 'Tab $i left the editor',
    );
    reached = reached || _isInside(focused, Key(saveKey));
  }
  expect(reached, isTrue, reason: 'Tab never reached $saveKey');
}

bool _isInside(BuildContext context, Key key) {
  var found = context.widget.key == key;
  context.visitAncestorElements((element) {
    found = found || element.widget.key == key;
    return !found;
  });
  return found;
}
