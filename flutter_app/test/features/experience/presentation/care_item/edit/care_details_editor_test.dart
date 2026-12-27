import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/detail/care_item_details_module.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/people/people.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';

import 'care_editor_test_support.dart';

/// The stored item: name, notes, and a version for each.
class _Item {
  String name = 'Flea drops';
  String notes = 'Between the shoulders';
  int nameVersion = 1;
  int notesVersion = 1;
  bool manages = true;

  Map<String, dynamic> toJson() => {
    'id': 'e1',
    'name': name,
    'notes': notes,
    'remind_days_before': 1,
    if (manages)
      'field_versions': {
        'name': 'n$nameVersion',
        'notes': 't$notesVersion',
        'remind_days_before': 'r1',
      },
  };
}

final _entry = HealthEntry(
  id: 'e1',
  petId: 'pet-1',
  name: 'Flea drops',
  notes: 'Between the shoulders',
  type: HealthEntryType.preventive,
  frequency: HealthFrequency.monthly,
  startDate: DateTime(2026, 6, 1),
  nextDueDate: DateTime(2027, 1, 6),
);

class _NoRoster extends RosterNotifier {
  @override
  Future<Roster> build() async => throw StateError('no roster');
}

const _name = Key('care_details_name');
const _notes = Key('care_details_notes');

void main() {
  late _Item item;
  late FakeCareServer server;
  late Reloads reloads;

  setUp(() {
    item = _Item();
    reloads = Reloads();
    server = FakeCareServer((_) => jsonAnswer(item.toJson()));
  });

  Future<void> pump(WidgetTester tester, {HealthEntry? entry}) async {
    await tester.pumpWidget(
      careEditorApp(
        server: server,
        reloads: reloads,
        overrides: [rosterProvider.overrideWith(_NoRoster.new)],
        child: CareItemDetailsModule(
          entry: entry ?? _entry,
          pet: const Pet(id: 'pet-1', name: 'Rex', species: 'Dog'),
          petId: 'pet-1',
          muted: false,
          isEstablished: false,
          includeEstablished: false,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> openEditor(WidgetTester tester) async {
    await pump(tester);
    await tapKey(tester, 'care_edit_details');
  }

  testWidgets('saves only the changed field, then returns to reading', (
    tester,
  ) async {
    await openEditor(tester);
    expect(find.text('Flea drops'), findsOneWidget);
    expect(isEnabled(tester, 'care_details_save'), isFalse);

    await tester.enterText(find.byKey(_name), 'Tick drops');
    await tester.pump();
    await tapKey(tester, 'care_details_save');

    expect(bodyOf(server.sent('PATCH').single), {
      'fields': {'name': 'Tick drops'},
      'field_versions': {'name': 'n1'},
    });
    expect(find.text('Details saved'), findsOneWidget);
    expect(find.byKey(_name), findsNothing);
    expect(reloads.count, 1);
    final button = tester.widget<TextButton>(
      find.byKey(const Key('care_edit_details')),
    );
    expect(button.focusNode!.hasFocus, isTrue);
  });

  testWidgets('both fields go together, and empty Notes clear them', (
    tester,
  ) async {
    await openEditor(tester);
    await tester.enterText(find.byKey(_name), 'Tick drops');
    await tester.enterText(find.byKey(_notes), '');
    await tester.pump();
    await tapKey(tester, 'care_details_save');
    expect(bodyOf(server.sent('PATCH').single)['fields'], {
      'name': 'Tick drops',
      'notes': '',
    });
  });

  testWidgets('a name is required', (tester) async {
    await openEditor(tester);
    await tester.enterText(find.byKey(_name), '  ');
    await tester.pump();
    expect(find.text('Name is required'), findsOneWidget);
    expect(isEnabled(tester, 'care_details_save'), isFalse);
  });

  testWidgets('a clean draft closes at once; a changed one asks', (
    tester,
  ) async {
    await openEditor(tester);
    await tapKey(tester, 'care_details_cancel');
    expect(find.byKey(_name), findsNothing);

    await tapKey(tester, 'care_edit_details');
    await tester.enterText(find.byKey(_name), 'Other');
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Keep editing'));
    await tester.pumpAndSettle();
    expect(find.text('Other'), findsOneWidget);

    await tapKey(tester, 'care_details_cancel');
    await tester.tap(find.text('Discard changes'));
    await tester.pumpAndSettle();
    expect(find.byKey(_name), findsNothing);
    expect(server.sent('PATCH'), isEmpty);
  });

  testWidgets('Back leaves the editor first, then the screen', (tester) async {
    await openEditor(tester);
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.byKey(_name), findsNothing);
    expect(find.text('other page'), findsNothing);
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('other page'), findsOneWidget);
  });

  testWidgets('going to another page asks about a changed draft', (
    tester,
  ) async {
    await openEditor(tester);
    await tester.enterText(find.byKey(_name), 'Other');
    await tester.tap(find.text('go away'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Keep editing'));
    await tester.pumpAndSettle();
    expect(find.text('Other'), findsOneWidget);

    await tester.tap(find.text('go away'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Discard changes'));
    await tester.pumpAndSettle();
    expect(find.text('other page'), findsOneWidget);
  });

  testWidgets('a conflict keeps the draft and shows what changed', (
    tester,
  ) async {
    await openEditor(tester);
    await tester.enterText(find.byKey(_name), 'Mine');
    await tester.pump();
    server.answer = (request) {
      if (request.method != 'PATCH') return jsonAnswer(item.toJson());
      if (bodyOf(request)['field_versions']['name'] == 'n${item.nameVersion}') {
        return jsonAnswer(item.toJson());
      }
      return refusal(409, 'fields_changed', {
        'fields': ['name'],
      });
    };
    item
      ..name = 'Theirs'
      ..nameVersion = 2
      ..notes = 'Their notes'
      ..notesVersion = 2;
    await tapKey(tester, 'care_details_save');

    expect(find.textContaining('Name is now: Theirs'), findsOneWidget);
    expect(find.text('Mine'), findsOneWidget);
    // Notes were not touched here, so the newer ones are kept.
    expect(find.text('Their notes'), findsOneWidget);

    await tapKey(tester, 'care_details_save');
    expect(bodyOf(server.sent('PATCH').last), {
      'fields': {'name': 'Mine'},
      'field_versions': {'name': 'n2'},
    });
    expect(find.text('Details saved'), findsOneWidget);
  });

  testWidgets('a failed save keeps the draft', (tester) async {
    await openEditor(tester);
    await tester.enterText(find.byKey(_name), 'Mine');
    await tester.pump();
    server.answer = (_) => throw http.ClientException('offline');
    await tapKey(tester, 'care_details_save');
    expect(find.text("Couldn't save. Try again."), findsOneWidget);
    expect(find.text('Mine'), findsOneWidget);
    expect(isEnabled(tester, 'care_details_save'), isTrue);
  });

  testWidgets('a slow save is sent once and cannot be left', (tester) async {
    await openEditor(tester);
    await tester.enterText(find.byKey(_name), 'Mine');
    await tester.pump();
    final answer = Completer<http.Response>();
    server.answer = (_) => answer.future;
    await tester.tap(find.byKey(const Key('care_details_save')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('care_details_save')));
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pump();
    expect(find.byKey(_name), findsOneWidget);
    expect(server.sent('PATCH'), hasLength(1));
    answer.complete(jsonAnswer(item.toJson()));
    await tester.pumpAndSettle();
    expect(find.byKey(_name), findsNothing);
  });

  testWidgets('losing access drops the draft and its Notes', (tester) async {
    await openEditor(tester);
    await tester.enterText(find.byKey(_name), 'Mine');
    await tester.pump();
    server.answer = (_) => refusal(403, 'forbidden');
    await tapKey(tester, 'care_details_save');
    expect(find.byKey(_notes), findsNothing);
    expect(find.text('You can no longer change this care.'), findsOneWidget);
    expect(reloads.count, 1);
  });

  testWidgets('a failed load can be retried', (tester) async {
    server.answer = (_) => http.Response('{}', 500);
    await openEditor(tester);
    expect(find.byKey(_name), findsNothing);
    server.answer = (_) => jsonAnswer(item.toJson());
    await tapKey(tester, 'care_details_editor_retry');
    expect(find.byKey(_name), findsOneWidget);
  });

  testWidgets('More details opens its own editor', (tester) async {
    await pump(tester);
    await tapKey(tester, 'care_more_details');
    expect(find.byKey(const Key('more_details_editor_save')), findsOneWidget);
  });

  testWidgets('people who only log care see no edit action', (tester) async {
    await pump(
      tester,
      entry: _entry.copyWith(
        permissions: const CareItemPermissions(
          canManage: false,
          canClose: false,
          canDelete: false,
        ),
      ),
    );
    expect(find.byKey(const Key('care_edit_details')), findsNothing);
    expect(find.byKey(const Key('care_more_details')), findsNothing);
  });
}
