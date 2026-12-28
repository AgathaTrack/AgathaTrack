import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:pet_profile_app/core/network/auth_http_client.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/edit/change_date_editor.dart';

import 'care_editor_test_support.dart';

DateMoveTarget _target({
  bool fixed = true,
  bool recurring = true,
  bool onSchedule = true,
}) => DateMoveTarget(
  entryId: 'e1',
  occurrenceId: 'o1',
  itemContext: 'Pill · Rex',
  date: DateTime(2027, 1, 6),
  today: DateTime(2027, 1, 4),
  isFixedSchedule: fixed,
  isRecurring: recurring,
  onSchedule: onSchedule,
);

Map<String, dynamic> _date(String date, {bool estimated = false}) => {
  'date': date,
  'times': <String>[],
  'estimated': estimated,
};

Map<String, dynamic> _preview(
  List<Map<String, dynamic>> dates, {
  String version = 'v1',
  String token = 'p1',
  List<Map<String, dynamic>> warnings = const [],
  bool closes = false,
  String? confirmation,
}) => {
  'version': version,
  'preview_token': token,
  'previous_dates': [_date('2027-01-06'), _date('2027-01-13')],
  'dates': dates,
  'warnings': warnings,
  'closes_care': closes,
  'can_close': confirmation != null,
  'closure_confirmation': confirmation,
};

Map<String, dynamic> _occurrence({
  String date = '2027-01-06',
  String status = 'pending',
}) => {
  'occurrence': {
    'id': 'o1',
    'scheduled_date': date,
    'status': status,
    'occurrence_status': status == 'pending' ? 'coming_up' : 'done',
    'origin': 'schedule',
  },
  'entry': {
    'id': 'e1',
    'pet_id': 'pet-1',
    'name': 'Pill',
    'recurrence_anchor': 'from_due_date',
    'status': 'active',
    'as_of': {'date': '2027-01-04', 'time': '09:00', 'timezone': 'UTC'},
    'open_occurrences': <Object>[],
  },
};

bool _isPreview(http.Request r) => r.url.queryParameters['preview'] == 'true';

/// The weekly example from the spec: 6 Jan moved to 8 Jan.
http.Response _weekly(http.Request request) {
  if (request.url.path.endsWith('/undo')) return jsonAnswer({'undone': true});
  if (request.method == 'GET') return jsonAnswer(_occurrence());
  if (!_isPreview(request)) {
    return jsonAnswer({
      'undo_token': 'u1',
      'entry': {'status': 'active'},
    });
  }
  return jsonAnswer(
    bodyOf(request)['scope'] == 'following'
        ? _preview([_date('2027-01-08'), _date('2027-01-15')], token: 'all')
        : _preview([_date('2027-01-08'), _date('2027-01-13')], token: 'one'),
  );
}

void main() {
  late FakeCareServer server;
  late Reloads reloads;

  setUp(() {
    server = FakeCareServer(_weekly);
    reloads = Reloads();
  });

  Future<void> open(WidgetTester tester, {DateMoveTarget? target}) async {
    await tester.pumpWidget(
      careEditorApp(
        server: server,
        reloads: reloads,
        child: Consumer(
          builder: (context, ref, _) => TextButton(
            onPressed: () => changeCareDate(
              context,
              ref,
              target: target ?? _target(),
              onChanged: () async => reloads.count++,
            ),
            child: const Text('open'),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
  }

  Future<void> pick(WidgetTester tester, int day) async {
    await tester.tap(find.byKey(const Key('change_date_picker')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('$day').last);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
  }

  List<http.Request> saves() => server
      .sent('POST')
      .where((r) => !_isPreview(r) && r.url.path.endsWith('/reschedule'))
      .toList();

  testWidgets('previews each scope and saves the one shown', (tester) async {
    await open(tester);
    expect(isEnabled(tester, 'change_date_editor_save'), isFalse);
    await pick(tester, 8);
    expect(find.text('Fri, Jan 8, 2027'), findsNWidgets(2));
    expect(find.text('Wed, Jan 13, 2027'), findsOneWidget);
    expect(
      find.text('Before: Wed, Jan 6, 2027 · Wed, Jan 13, 2027'),
      findsOneWidget,
    );

    await tapKey(tester, 'change_date_scope_following');
    expect(find.text('Fri, Jan 15, 2027'), findsOneWidget);
    expect(find.text('Wed, Jan 13, 2027'), findsNothing);

    await tapKey(tester, 'change_date_editor_save');
    expect(bodyOf(saves().single), {
      'scheduled_date': '2027-01-08',
      'scope': 'following',
      'version': 'v1',
      'preview_token': 'all',
    });
    expect(find.text('Date changed'), findsOneWidget);
    expect(reloads.count, 1);
  });

  for (final (layout, size) in [
    ('dialog', const Size(1280, 720)),
    ('sheet', const Size(390, 844)),
  ]) {
    testWidgets('Cancel and Save stay reachable by screen readers once the '
        'preview grows the $layout', (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final semantics = tester.ensureSemantics();
      await open(tester, target: _target(fixed: false));
      await pick(tester, 8);
      expect(find.semantics.byLabel('Save'), findsOne);
      expect(find.semantics.byLabel('Cancel'), findsOne);
      semantics.dispose();
    });
  }

  testWidgets('Undo names this move, and says when it is too late', (
    tester,
  ) async {
    await open(tester);
    await pick(tester, 8);
    await tapKey(tester, 'change_date_editor_save');
    server.answer = (_) => refusal(409, 'undo_unavailable');
    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    expect(bodyOf(server.requests.last)['undo_token'], 'u1');
    expect(find.textContaining("can't be undone"), findsOneWidget);
    expect(reloads.count, 2);
  });

  testWidgets('a late preview for the other scope is ignored', (tester) async {
    await open(tester);
    await pick(tester, 8);
    final slow = Completer<http.Response>();
    server.answer = (request) => bodyOf(request)['scope'] == 'following'
        ? slow.future
        : _weekly(request);
    await tester.tap(find.byKey(const Key('change_date_scope_following')));
    await tester.pump();
    expect(isEnabled(tester, 'change_date_editor_save'), isFalse);
    await tapKey(tester, 'change_date_scope_this');
    slow.complete(
      jsonAnswer(_preview([_date('2027-01-08'), _date('2027-01-15')])),
    );
    await tester.pumpAndSettle();
    expect(find.text('Wed, Jan 13, 2027'), findsOneWidget);
    expect(find.text('Fri, Jan 15, 2027'), findsNothing);
  });

  testWidgets('a failed preview blocks Save and can be retried', (
    tester,
  ) async {
    server.answer = (_) => http.Response('{}', 500);
    await open(tester);
    await pick(tester, 8);
    expect(find.byKey(const Key('change_date_error')), findsOneWidget);
    expect(isEnabled(tester, 'change_date_editor_save'), isFalse);
    server.answer = _weekly;
    await tapKey(tester, 'change_date_retry');
    expect(isEnabled(tester, 'change_date_editor_save'), isTrue);
  });

  testWidgets('a date the server refuses says so', (tester) async {
    server.answer = (_) => refusal(400, 'invalid_date');
    await open(tester);
    await pick(tester, 28);
    expect(find.textContaining('Choose a closer date'), findsOneWidget);
    expect(isEnabled(tester, 'change_date_editor_save'), isFalse);
  });

  testWidgets('warnings show before saving', (tester) async {
    server.answer = (_) => jsonAnswer(
      _preview(
        [_date('2027-01-08')],
        warnings: [
          {
            'code': 'interval_changed',
            'previous_gap_days': 9,
            'usual_gap_days': 7,
          },
        ],
      ),
    );
    await open(tester);
    await pick(tester, 8);
    expect(find.textContaining('9'), findsWidgets);
    expect(saves(), isEmpty);
  });

  testWidgets('closing the care needs a second yes and has no Undo', (
    tester,
  ) async {
    server.answer = (request) => _isPreview(request)
        ? jsonAnswer(_preview([], closes: true, confirmation: 'agree'))
        : jsonAnswer({
            'undo_token': null,
            'entry': {'status': 'closed'},
          });
    await open(tester);
    await pick(tester, 12);
    expect(find.byKey(const Key('date_move_closes_care')), findsOneWidget);

    await tapKey(tester, 'change_date_editor_save');
    await tester.tap(find.text('Keep editing'));
    await tester.pumpAndSettle();
    expect(saves(), isEmpty);

    await tapKey(tester, 'change_date_editor_save');
    await tester.tap(find.text('Save and close care'));
    await tester.pumpAndSettle();
    expect(bodyOf(saves().single)['closure_confirmation'], 'agree');
    expect(find.text('Care closed'), findsOneWidget);
    expect(find.text('Undo'), findsNothing);
  });

  testWidgets('only the owner can save a move that closes the care', (
    tester,
  ) async {
    server.answer = (_) => jsonAnswer(_preview([], closes: true));
    await open(tester);
    await pick(tester, 12);
    expect(find.textContaining('only the owner'), findsOneWidget);
    expect(isEnabled(tester, 'change_date_editor_save'), isFalse);
  });

  testWidgets('a change elsewhere asks for a fresh review', (tester) async {
    await open(tester);
    await pick(tester, 8);
    server.answer = (request) {
      if (request.method == 'GET') return jsonAnswer(_occurrence());
      if (!_isPreview(request)) return refusal(409, 'care_item_changed');
      return jsonAnswer(
        _preview([_date('2027-01-08'), _date('2027-01-20')], version: 'v2'),
      );
    };
    await tapKey(tester, 'change_date_editor_save');
    expect(find.byKey(const Key('change_date_notice')), findsOneWidget);
    expect(find.text('Wed, Jan 20, 2027'), findsOneWidget);

    server.answer = _weekly;
    await tapKey(tester, 'change_date_editor_save');
    expect(bodyOf(saves().last)['version'], 'v2');
  });

  testWidgets('a lost answer is checked, never sent twice', (tester) async {
    await open(tester);
    await pick(tester, 8);
    server.answer = (request) {
      if (request.method == 'GET') {
        return jsonAnswer(_occurrence(date: '2027-01-08'));
      }
      throw http.ClientException('lost');
    };
    await tapKey(tester, 'change_date_editor_save');
    expect(saves(), hasLength(1));
    expect(find.byKey(const Key('change_date_picker')), findsNothing);
    expect(find.text('Date changed'), findsOneWidget);
  });

  testWidgets('a date recorded elsewhere closes the editor', (tester) async {
    await open(tester);
    await pick(tester, 8);
    server.answer = (_) => refusal(409, 'occurrence_not_open');
    await tapKey(tester, 'change_date_editor_save');
    expect(find.textContaining("wasn't moved"), findsOneWidget);
    expect(reloads.count, 1);
  });

  testWidgets("After it's done offers one date and explains the rest", (
    tester,
  ) async {
    server.answer = (_) => jsonAnswer(
      _preview([_date('2027-01-08'), _date('2027-01-15', estimated: true)]),
    );
    await open(tester, target: _target(fixed: false));
    expect(find.byKey(const Key('change_date_scope_this')), findsNothing);
    expect(
      find.text('Later dates depend on when this care is done.'),
      findsOneWidget,
    );
    await pick(tester, 8);
    expect(find.textContaining('Estimated, if done on Jan 8'), findsOneWidget);
  });

  testWidgets('one-time and already moved dates have no series choice', (
    tester,
  ) async {
    await open(tester, target: _target(recurring: false));
    expect(find.byKey(const Key('change_date_scope_this')), findsNothing);
    await tapKey(tester, 'change_date_editor_cancel');
    await open(tester, target: _target(onSchedule: false));
    expect(find.byKey(const Key('change_date_scope_this')), findsNothing);
  });

  testWidgets('sheet on a phone: a swipe asks before dropping a draft', (
    tester,
  ) async {
    useWindow(tester, const Size(390, 844));
    await open(tester);
    expect(find.byType(BottomSheet), findsOneWidget);
    await pick(tester, 8);
    final handle = find.byKey(const Key('care_editor_handle'));
    await tester.fling(handle, const Offset(0, 200), 1000);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Keep editing'));
    await tester.pumpAndSettle();
    expect(find.byType(BottomSheet), findsOneWidget);
    await tester.tapAt(const Offset(10, 10));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Discard changes'));
    await tester.pumpAndSettle();
    expect(find.byType(BottomSheet), findsNothing);
    expect(saves(), isEmpty);
  });

  testWidgets('dialog on a wide screen, closed at once when unchanged', (
    tester,
  ) async {
    useWindow(tester, const Size(1200, 900));
    await open(tester);
    expect(find.byType(Dialog), findsOneWidget);
    expect(
      tester.getSize(find.byKey(const Key('change_date_picker'))).width,
      lessThanOrEqualTo(520),
    );
    await tester.tapAt(const Offset(10, 10));
    await tester.pumpAndSettle();
    expect(find.byType(Dialog), findsNothing);
  });

  testWidgets('fits a small phone at twice the text size', (tester) async {
    useWindow(tester, const Size(320, 568));
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await open(tester);
    expect(tester.takeException(), isNull);
    expect(
      find.byKey(const Key('change_date_editor_save')).hitTestable(),
      findsOneWidget,
    );
  });

  for (final size in const [Size(390, 844), Size(1000, 900)]) {
    testWidgets('meets the accessibility guidelines at ${size.width}', (
      tester,
    ) async {
      useWindow(tester, size);
      await open(tester);
      await expectAccessible(tester);
      await pick(tester, 8);
      await expectAccessible(tester);
      await expectKeyboardStaysIn(tester, 'change_date_editor_save');
    });
  }

  testWidgets('an expired session keeps the editor open', (tester) async {
    await open(tester);
    await pick(tester, 8);
    server.answer = (_) => throw SessionExpiredException();
    await tapKey(tester, 'change_date_editor_save');
    expect(saves(), hasLength(1));
    expect(find.byKey(const Key('change_date_picker')), findsOneWidget);
    expect(find.text('Date changed'), findsNothing);
  });
}
