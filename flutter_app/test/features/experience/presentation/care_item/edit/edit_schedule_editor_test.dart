import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:pet_profile_app/core/network/auth_http_client.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/detail/care_item_schedule_section.dart';
import 'package:pet_profile_app/features/health_tracking/data/models/health_entry_absence_context_model.dart';
import 'package:pet_profile_app/features/health_tracking/data/models/health_entry_model.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/care_item_absence_providers.dart';

import 'care_editor_test_support.dart';

void main() {
  late FakeCareServer server;
  late Reloads reloads;
  late Map<String, dynamic> item;
  late FutureOr<http.Response> Function(http.Request) preview;
  late FutureOr<http.Response> Function(http.Request) save;

  bool isPreview(http.Request r) => r.url.query == 'preview=true';
  List<Map<String, dynamic>> previews() => [
    for (final r in server.sent('PATCH').where(isPreview)) bodyOf(r),
  ];
  List<Map<String, dynamic>> saves() => [
    for (final r in server.sent('PATCH').where((r) => !isPreview(r))) bodyOf(r),
  ];

  setUp(() {
    item = careItemJson();
    preview = (_) => jsonAnswer(datesPreviewJson());
    save = (_) => jsonAnswer({...item, 'status': 'active'});
    server = FakeCareServer((request) {
      if (request.method == 'GET') return jsonAnswer(item);
      return isPreview(request) ? preview(request) : save(request);
    });
    reloads = Reloads();
  });

  Future<void> pump(WidgetTester tester, {HealthEntry? entry}) async {
    useWindow(tester, const Size(800, 1600));
    await tester.pumpWidget(
      careEditorApp(
        server: server,
        reloads: reloads,
        overrides: [
          careItemAbsenceContextProvider('e1').overrideWith(
            (ref) async => const HealthEntryAbsenceContext(
              healthEntryId: 'e1',
              petId: 'pet-1',
              absences: [],
            ),
          ),
        ],
        child: CareItemScheduleSection(
          entry: entry ?? HealthEntryModel.fromJson(item),
          petName: 'Rex',
          muted: false,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester) async {
    await pump(tester);
    await tapKey(tester, 'care_edit_schedule');
  }

  Future<void> everyTwoWeeks(WidgetTester tester) async {
    await tester.tap(find.text('1').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('2').last);
    await tester.pumpAndSettle();
  }

  Future<void> afterItsDone(WidgetTester tester) async {
    await tester.tap(find.text("After it's done"));
    await tester.pumpAndSettle();
  }

  testWidgets('saves the reminder alone, without preview or Undo', (
    tester,
  ) async {
    await open(tester);
    expect(find.text('Pill · Rex'), findsOneWidget);
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isFalse);

    await tester.tap(find.text('3 days'));
    await tester.pumpAndSettle();
    await tapKey(tester, 'edit_schedule_editor_save');

    expect(bodyOf(server.sent('PATCH').single), {
      'fields': {'remind_days_before': 3},
      'field_versions': {'remind_days_before': 'r1'},
    });
    expect(find.text('Schedule updated'), findsOneWidget);
    expect(find.text('Undo'), findsNothing);
    expect(reloads.count, 1);
  });

  testWidgets('a reminder changed elsewhere is explained first', (
    tester,
  ) async {
    await open(tester);
    await tester.tap(find.text('3 days'));
    await tester.pumpAndSettle();
    item = careItemJson({
      'remind_days_before': 7,
      'field_versions': {'remind_days_before': 'r2'},
    });
    save = (_) => refusal(409, 'fields_changed');
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(find.textContaining('to 7 days before'), findsOneWidget);

    save = (_) => jsonAnswer(item);
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(saves().last['field_versions'], {'remind_days_before': 'r2'});
  });

  testWidgets('a new cadence shows its dates before it can be saved', (
    tester,
  ) async {
    final answer = Completer<http.Response>();
    preview = (_) => answer.future;
    await open(tester);
    await tester.tap(find.text('1').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('2').last);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    const change = {'frequency': 'weekly', 'frequency_interval': 2};
    expect(previews().single, {'fields': change, 'version': 'v1'});
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isFalse);

    answer.complete(jsonAnswer(datesPreviewJson()));
    await tester.pumpAndSettle();
    expect(find.textContaining('Jun 9, 2026'), findsOneWidget);
    expect(saves(), isEmpty);

    await tapKey(tester, 'edit_schedule_editor_save');
    expect(saves().single, {
      'fields': change,
      'version': 'v1',
      'preview_token': 't1',
    });
    expect(find.text('Schedule updated'), findsOneWidget);
    expect(find.text('Undo'), findsNothing);
    expect(reloads.count, 1);
  });

  testWidgets('screen readers reach Save when the dates arrive as the menu '
      'closes and the dialog grows', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester);
    useWindow(tester, const Size(1280, 900));
    await tester.pumpAndSettle();
    await tapKey(tester, 'care_edit_schedule');
    await tester.tap(find.text('Week').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Day').last);
    for (var frame = 0; frame < 60; frame++) {
      await tester.pump(const Duration(milliseconds: 16));
    }
    expect(find.byKey(const Key('care_dates_preview')), findsOneWidget);
    expect(find.semantics.byLabel('Save'), findsOne);
    expect(find.semantics.byLabel('Cancel'), findsOne);
    semantics.dispose();
  });

  testWidgets('an answer about an earlier draft is ignored', (tester) async {
    final slow = Completer<http.Response>();
    preview = (request) {
      final fields = bodyOf(request)['fields'] as Map;
      if (!fields.containsKey('remind_days_before')) return slow.future;
      return jsonAnswer(datesPreviewJson({'preview_token': 't2'}));
    };
    await open(tester);
    await tester.tap(find.text('1').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('2').last);
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.text('3 days'));
    await tester.pumpAndSettle();
    slow.complete(jsonAnswer(datesPreviewJson()));
    await tester.pumpAndSettle();

    await tapKey(tester, 'edit_schedule_editor_save');
    expect(saves().single['preview_token'], 't2');
  });

  testWidgets('a failed preview can be tried again', (tester) async {
    preview = (_) => throw http.ClientException('offline');
    await open(tester);
    await everyTwoWeeks(tester);
    expect(find.byKey(const Key('edit_schedule_error')), findsOneWidget);
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isFalse);

    preview = (_) => jsonAnswer(datesPreviewJson());
    await tapKey(tester, 'edit_schedule_retry');
    expect(find.byKey(const Key('edit_schedule_error')), findsNothing);
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isTrue);
  });

  testWidgets('a type change is confirmed on its own step', (tester) async {
    await open(tester);
    await afterItsDone(tester);
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(saves(), isEmpty);
    expect(find.textContaining('are marked Not recorded'), findsOneWidget);
    expect(find.textContaining('Jun 9, 2026'), findsOneWidget);

    // Back keeps the draft, and nothing was saved.
    await tapKey(tester, 'edit_schedule_editor_cancel');
    expect(find.byKey(const Key('edit_schedule_type_change')), findsNothing);
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isTrue);

    await tapKey(tester, 'edit_schedule_editor_save');
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(saves().single['fields'], {'recurrence_anchor': 'from_completion'});
  });

  testWidgets('system Back on the review step returns to the draft', (
    tester,
  ) async {
    await open(tester);
    await afterItsDone(tester);
    await tapKey(tester, 'edit_schedule_editor_save');
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('edit_schedule_type_change')), findsNothing);
    expect(find.text("After it's done"), findsWidgets);
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isTrue);
  });

  testWidgets('the owner agrees before a change closes the care', (
    tester,
  ) async {
    preview = (_) => jsonAnswer(
      datesPreviewJson({
        'dates': <Object>[],
        'closes_care': true,
        'closure_confirmation': 'c1',
      }),
    );
    save = (_) => jsonAnswer({...item, 'status': 'closed'});
    await open(tester);
    await everyTwoWeeks(tester);
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(saves(), isEmpty);
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(saves().single['closure_confirmation'], 'c1');
    expect(find.text('Care closed'), findsOneWidget);
  });

  testWidgets('others cannot save a change that closes the care', (
    tester,
  ) async {
    preview = (_) => jsonAnswer(
      datesPreviewJson({'dates': <Object>[], 'closes_care': true}),
    );
    await open(tester);
    await everyTwoWeeks(tester);
    expect(find.byKey(const Key('date_move_closes_care')), findsOneWidget);
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isFalse);
  });

  testWidgets('care changed elsewhere keeps the draft on the latest values', (
    tester,
  ) async {
    await open(tester);
    await everyTwoWeeks(tester);
    item = careItemJson({'version': 'v2', 'remind_days_before': 7});
    save = (_) => refusal(409, 'care_item_changed');
    preview = (_) =>
        jsonAnswer(datesPreviewJson({'version': 'v2', 'preview_token': 't2'}));
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(find.byKey(const Key('edit_schedule_notice')), findsOneWidget);
    expect(saves(), hasLength(1));

    save = (_) => jsonAnswer(item);
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(saves().last, {
      'fields': {'frequency': 'weekly', 'frequency_interval': 2},
      'version': 'v2',
      'preview_token': 't2',
    });
  });

  testWidgets('a lost answer to a save that went through counts as saved', (
    tester,
  ) async {
    await open(tester);
    await everyTwoWeeks(tester);
    save = (_) {
      item = careItemJson({'version': 'v2', 'frequency_interval': 2});
      throw http.ClientException('connection lost');
    };
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(saves(), hasLength(1));
    expect(find.text('Schedule updated'), findsOneWidget);
  });

  testWidgets('settings that do not work together say so', (tester) async {
    preview = (_) => refusal(400, 'schedule_invalid');
    await open(tester);
    await everyTwoWeeks(tester);
    expect(find.textContaining("don't work together"), findsOneWidget);
    expect(find.byKey(const Key('edit_schedule_retry')), findsNothing);
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isFalse);
  });

  testWidgets('several times of day keep the fixed schedule', (tester) async {
    item = careItemJson({
      'schedule_times': ['08:00', '20:00'],
    });
    await open(tester);
    expect(
      find.text('Several times of day need a Fixed schedule.'),
      findsOneWidget,
    );
    await afterItsDone(tester);
    expect(previews(), isEmpty);
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isFalse);
  });

  testWidgets('late care is saved without a preview', (tester) async {
    await open(tester);
    await tapKey(tester, 'edit_schedule_more');
    await tapKey(tester, 'care_item_if_done_late');
    await tester.tap(find.text('Move this and following').last);
    await tester.pumpAndSettle();
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(previews(), isEmpty);
    expect(saves().single, {
      'fields': {'late_completion_choice': 'shift_following'},
      'version': 'v1',
    });
  });

  testWidgets('losing access closes the editor and says so', (tester) async {
    preview = (_) => refusal(403, 'forbidden');
    await open(tester);
    await everyTwoWeeks(tester);
    expect(find.byKey(const Key('edit_schedule_editor_save')), findsNothing);
    expect(reloads.count, 1);
  });

  testWidgets('one-time care shows no schedule type', (tester) async {
    item = careItemJson({'frequency': 'once'});
    await open(tester);
    expect(find.text('Schedule type'), findsNothing);
    expect(find.byKey(const Key('edit_schedule_more')), findsNothing);
  });

  testWidgets('fits a 320 px screen with large text', (tester) async {
    await pump(tester);
    useWindow(tester, const Size(320, 640));
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpAndSettle();
    await tapKey(tester, 'care_edit_schedule');
    await tapKey(tester, 'edit_schedule_more');
    expect(tester.takeException(), isNull);
  });

  testWidgets('people who only log care cannot edit the schedule', (
    tester,
  ) async {
    await pump(
      tester,
      entry: HealthEntryModel.fromJson(
        item,
      ).copyWith(permissions: const CareItemPermissions(canManage: false)),
    );
    expect(find.byKey(const Key('care_edit_schedule')), findsNothing);
  });

  for (final size in const [Size(390, 844), Size(1000, 900)]) {
    testWidgets('meets the accessibility guidelines at ${size.width}', (
      tester,
    ) async {
      await pump(tester);
      useWindow(tester, size);
      await tester.pumpAndSettle();
      await tapKey(tester, 'care_edit_schedule');
      await expectAccessible(tester);
      await tester.ensureVisible(find.text("After it's done"));
      await afterItsDone(tester);
      await expectAccessible(tester);
      await expectKeyboardStaysIn(tester, 'edit_schedule_editor_save');
      await tapKey(tester, 'edit_schedule_editor_save');
      await expectAccessible(tester);
    });
  }

  testWidgets('an expired session keeps the draft', (tester) async {
    await open(tester);
    await everyTwoWeeks(tester);
    server.answer = (_) => throw SessionExpiredException();
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(find.byKey(const Key('edit_schedule_editor_save')), findsOneWidget);
    expect(find.text('Schedule updated'), findsNothing);
    expect(saves(), hasLength(1));
  });
}
