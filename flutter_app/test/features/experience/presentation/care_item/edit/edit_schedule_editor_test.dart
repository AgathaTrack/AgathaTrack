import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/detail/care_item_schedule_section.dart';
import 'package:pet_profile_app/features/health_tracking/data/models/health_entry_absence_context_model.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/recurrence_anchor.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/care_item_absence_providers.dart';

import 'care_editor_test_support.dart';

final _entry = HealthEntry(
  id: 'e1',
  petId: 'pet-1',
  name: 'Pill',
  type: HealthEntryType.preventive,
  frequency: HealthFrequency.weekly,
  recurrenceAnchor: RecurrenceAnchor.fromCompletion,
  startDate: DateTime(2026, 6, 1),
);

Map<String, dynamic> _item({int reminder = 1, String version = 'r1'}) => {
  'id': 'e1',
  'name': 'Pill',
  'notes': '',
  'remind_days_before': reminder,
  'field_versions': {'remind_days_before': version},
};

void main() {
  late FakeCareServer server;
  late Reloads reloads;

  setUp(() {
    server = FakeCareServer((_) => jsonAnswer(_item()));
    reloads = Reloads();
  });

  Future<void> pump(WidgetTester tester, {HealthEntry? entry}) async {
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
          entry: entry ?? _entry,
          petId: 'pet-1',
          petName: 'Rex',
          muted: false,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('saves the reminder alone, without Undo', (tester) async {
    await pump(tester);
    expect(find.text("After it's done"), findsOneWidget);
    await tapKey(tester, 'care_edit_schedule');
    expect(find.text('Pill · Rex'), findsOneWidget);
    expect(isEnabled(tester, 'edit_schedule_editor_save'), isFalse);

    await tester.tap(find.text('3 days'));
    await tester.pumpAndSettle();
    expect(isEnabled(tester, 'edit_schedule_more'), isFalse);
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
    await pump(tester);
    await tapKey(tester, 'care_edit_schedule');
    await tester.tap(find.text('3 days'));
    await tester.pumpAndSettle();
    server.answer = (request) => request.method == 'PATCH'
        ? refusal(409, 'fields_changed')
        : jsonAnswer(_item(reminder: 7, version: 'r2'));
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(find.textContaining('to 7 days before'), findsOneWidget);

    server.answer = (_) => jsonAnswer(_item());
    await tapKey(tester, 'edit_schedule_editor_save');
    expect(bodyOf(server.sent('PATCH').last)['field_versions'], {
      'remind_days_before': 'r2',
    });
  });

  testWidgets('other schedule settings open the full form', (tester) async {
    await pump(tester);
    await tapKey(tester, 'care_edit_schedule');
    await tapKey(tester, 'edit_schedule_more');
    expect(find.text('full form'), findsOneWidget);
  });

  testWidgets('one-time care shows no schedule type', (tester) async {
    await pump(tester, entry: _entry.copyWith(frequency: HealthFrequency.once));
    expect(find.text('Schedule type'), findsNothing);
  });

  testWidgets('people who only log care cannot edit the schedule', (
    tester,
  ) async {
    await pump(
      tester,
      entry: _entry.copyWith(
        permissions: const CareItemPermissions(canManage: false),
      ),
    );
    expect(find.byKey(const Key('care_edit_schedule')), findsNothing);
  });
}
