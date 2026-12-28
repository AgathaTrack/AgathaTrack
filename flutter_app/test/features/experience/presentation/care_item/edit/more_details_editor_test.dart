import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:pet_profile_app/core/network/auth_http_client.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/edit/care_edit_button.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/edit/more_details_editor.dart';
import 'package:pet_profile_app/features/health_tracking/data/models/health_entry_model.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_issue.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/care_provider_contacts_provider.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_issue_providers.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/widgets/care_provider_field.dart';

import 'care_editor_test_support.dart';

class _NoIssues extends HealthIssueNotifier {
  @override
  Future<List<HealthIssue>> build(String arg) async => const [];
}

void main() {
  late FakeCareServer server;
  late Reloads reloads;
  late Map<String, dynamic> item;
  late FutureOr<http.Response> Function() save;

  List<Map<String, dynamic>> saves() => [
    for (final r in server.sent('PATCH')) bodyOf(r),
  ];

  setUp(() {
    item = careItemJson({'care_family': 'dental', 'dosage': 'one swab'});
    save = () => jsonAnswer(item);
    server = FakeCareServer(
      (request) => request.method == 'GET' ? jsonAnswer(item) : save(),
    );
    reloads = Reloads();
  });

  Future<void> open(
    WidgetTester tester, {
    Size size = const Size(800, 1600),
  }) async {
    useWindow(tester, size);
    await tester.pumpWidget(
      careEditorApp(
        server: server,
        reloads: reloads,
        overrides: [
          healthIssueNotifierProvider.overrideWith(_NoIssues.new),
          careProviderContactOptionsProvider.overrideWithValue(
            const AsyncData([
              CareProviderContactOption(id: 'c1', name: 'Dr Ada'),
            ]),
          ),
        ],
        child: Consumer(
          builder: (context, ref, _) => CareEditButton(
            identifier: 'open',
            label: 'open',
            onPressed: () => editMoreDetails(
              context,
              ref,
              entry: HealthEntryModel.fromJson(item),
              petName: 'Rex',
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tapKey(tester, 'open');
  }

  Future<void> typeDose(WidgetTester tester, String text) async {
    await tester.enterText(find.byKey(const Key('more_details_dosage')), text);
    await tester.pumpAndSettle();
  }

  testWidgets('saves only what changed, with the version it was read at', (
    tester,
  ) async {
    await open(tester);
    expect(find.text('Pill · Rex'), findsOneWidget);
    expect(isEnabled(tester, 'more_details_editor_save'), isFalse);
    await typeDose(tester, 'two swabs');
    await tapKey(tester, 'more_details_editor_save');

    final request = server.sent('PATCH').single;
    expect(request.url.path, endsWith('/health-entries/e1/settings'));
    expect(bodyOf(request)['version'], 'v1');
    expect((bodyOf(request)['fields'] as Map)['dosage'], 'two swabs');
    expect(
      (bodyOf(request)['fields'] as Map).keys,
      unorderedEquals(['dosage', 'care_blocks']),
    );
    expect(find.text('Details saved'), findsOneWidget);
    expect(reloads.count, 1);
  });

  testWidgets('a new category is saved with its own defaults', (tester) async {
    await open(tester);
    await tapKey(tester, 'care_family_picker');
    await tester.tap(find.text('Grooming').last);
    await tester.pumpAndSettle();
    await tapKey(tester, 'more_details_editor_save');
    final fields = saves().single['fields'] as Map;
    expect(fields['care_family'], 'grooming');
    expect(fields, contains('care_setting'));
    expect(fields, contains('care_importance'));
  });

  testWidgets('a provider outside this person’s contacts can be cleared', (
    tester,
  ) async {
    item = {...item, 'provider_contact_id': 'theirs'};
    await open(tester);
    final current = find.text('Current provider (not in your contacts)');
    expect(current, findsOneWidget);
    await tester.tap(current);
    await tester.pumpAndSettle();
    await tester.tap(find.text('None').last);
    await tester.pumpAndSettle();
    await tapKey(tester, 'more_details_editor_save');
    expect(saves().single['fields'], {
      'provider_contact_id': null,
      'provider_typed_name': null,
    });
  });

  testWidgets('care changed elsewhere keeps the draft for a new decision', (
    tester,
  ) async {
    await open(tester);
    await typeDose(tester, 'two swabs');
    item = {...item, 'version': 'v2', 'care_setting': 'vet'};
    save = () => refusal(409, 'care_item_changed');
    await tapKey(tester, 'more_details_editor_save');
    expect(find.textContaining('Nothing was saved'), findsOneWidget);
    expect(find.text('two swabs'), findsOneWidget);
    expect(saves(), hasLength(1));

    save = () => jsonAnswer(item);
    await tapKey(tester, 'more_details_editor_save');
    expect(saves().last['version'], 'v2');
    expect(
      (saves().last['fields'] as Map).keys,
      unorderedEquals(['dosage', 'care_blocks']),
    );
  });

  testWidgets('losing access closes the editor and says so', (tester) async {
    await open(tester);
    await typeDose(tester, 'two swabs');
    save = () => refusal(403, 'forbidden');
    await tapKey(tester, 'more_details_editor_save');
    expect(find.byKey(const Key('more_details_dosage')), findsNothing);
    expect(find.byType(SnackBar), findsOneWidget);
    expect(reloads.count, 1);
  });

  testWidgets('a failed load can be tried again', (tester) async {
    final answer = server.answer;
    server.answer = (_) => throw http.ClientException('offline');
    await open(tester);
    expect(find.byKey(const Key('care_editor_load_error')), findsOneWidget);
    expect(isEnabled(tester, 'more_details_editor_save'), isFalse);
    server.answer = answer;
    await tapKey(tester, 'care_editor_load_retry');
    expect(find.byKey(const Key('more_details_dosage')), findsOneWidget);
  });

  testWidgets('leaving with changes asks first', (tester) async {
    await open(tester);
    await typeDose(tester, 'two swabs');
    await tapKey(tester, 'more_details_editor_cancel');
    expect(find.byType(AlertDialog), findsOneWidget);
    expect(saves(), isEmpty);
  });

  testWidgets('fits a 320 px screen', (tester) async {
    await open(tester, size: const Size(320, 640));
    expect(tester.takeException(), isNull);
  });

  for (final size in const [Size(390, 844), Size(1000, 900)]) {
    testWidgets('meets the accessibility guidelines at ${size.width}', (
      tester,
    ) async {
      await open(tester, size: size);
      await expectAccessible(tester);
      await typeDose(tester, 'two swabs');
      await expectKeyboardStaysIn(tester, 'more_details_editor_save');
      await tapKey(tester, 'more_details_editor_cancel');
      await expectAccessible(tester);
    });
  }

  testWidgets('an expired session keeps the draft', (tester) async {
    await open(tester);
    await typeDose(tester, 'two swabs');
    server.answer = (_) => throw SessionExpiredException();
    await tapKey(tester, 'more_details_editor_save');
    expect(find.text('two swabs'), findsOneWidget);
    expect(saves(), hasLength(1));
  });

  testWidgets('focus moves in on opening and back on closing', (tester) async {
    await open(tester);
    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.pump();
    expect(
      ModalRoute.of(FocusManager.instance.primaryFocus!.context!),
      same(
        ModalRoute.of(
          tester.element(find.byKey(const Key('more_details_dosage'))),
        ),
      ),
    );
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('more_details_dosage')), findsNothing);
    expect(hasFocus(tester, 'open'), isTrue);
  });

  testWidgets('fits the smallest phone with large French text', (tester) async {
    useSmallestPhone(tester);
    await open(tester, size: const Size(320, 640));
    expect(tester.takeException(), isNull);
    await tapKey(tester, 'more_details_editor_cancel');
  });
}
