import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:pet_profile_app/core/network/auth_http_client.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/edit/care_edit_button.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/edit/delete_care.dart';
import 'package:pet_profile_app/features/health_tracking/data/models/health_entry_model.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/command_outcome.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/health_remote_exception.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';

import 'care_editor_test_support.dart';

class _Entries extends HealthEntriesNotifier {
  _Entries(this.deleted, this.error);

  final List<String> deleted;
  final Object? Function() error;

  @override
  Future<List<HealthEntry>> build() async => const [];

  @override
  Future<CommandOutcome> delete(String id) async {
    deleted.add(id);
    if (error() case final Object e) throw e;
    return const CommandOutcome(committed: true);
  }
}

void main() {
  late List<String> deleted;
  late Reloads reloads;
  Object? error;

  setUp(() {
    deleted = [];
    reloads = Reloads();
    error = null;
  });

  Future<void> open(WidgetTester tester) async {
    await tester.pumpWidget(
      careEditorApp(
        server: FakeCareServer((_) => jsonAnswer({})),
        reloads: reloads,
        overrides: [
          healthEntriesNotifierProvider.overrideWith(
            () => _Entries(deleted, () => error),
          ),
        ],
        child: Consumer(
          builder: (context, ref, _) => CareEditButton(
            identifier: 'open',
            label: 'open',
            onPressed: () => deleteCare(
              context,
              ref,
              HealthEntryModel.fromJson(careItemJson()),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tapKey(tester, 'open');
  }

  testWidgets('names the care and deletes nothing until confirmed', (
    tester,
  ) async {
    await open(tester);
    expect(find.textContaining('Pill'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(deleted, isEmpty);
    expect(find.text('open'), findsOneWidget);
  });

  testWidgets('leaves the deleted care and says so', (tester) async {
    await open(tester);
    await tapKey(tester, 'delete_care_confirm');
    expect(deleted, ['e1']);
    expect(find.text('Care deleted'), findsOneWidget);
    expect(find.text('open'), findsNothing);
  });

  testWidgets('a refusal keeps the care open and shows it as it is now', (
    tester,
  ) async {
    error = const HealthRemoteException(409, 'raw', code: 'care_item_closed');
    await open(tester);
    await tapKey(tester, 'delete_care_confirm');
    expect(find.textContaining('can no longer be deleted'), findsOneWidget);
    expect(find.textContaining('raw'), findsNothing);
    expect(find.text('open'), findsOneWidget);
    expect(reloads.count, 1);
  });

  testWidgets('a lost connection offers another try', (tester) async {
    error = http.ClientException('raw');
    await open(tester);
    await tapKey(tester, 'delete_care_confirm');
    expect(find.textContaining('Check your connection'), findsOneWidget);
    expect(find.textContaining('raw'), findsNothing);
    expect(find.text('open'), findsOneWidget);
  });

  testWidgets('meets the accessibility guidelines', (tester) async {
    await open(tester);
    await expectAccessible(tester);
  });

  testWidgets('an expired session keeps the care open', (tester) async {
    error = SessionExpiredException();
    await open(tester);
    await tapKey(tester, 'delete_care_confirm');
    expect(find.text('open'), findsOneWidget);
    expect(find.textContaining('Check your connection'), findsOneWidget);
  });

  testWidgets('fits the smallest phone with large French text', (tester) async {
    useSmallestPhone(tester);
    await open(tester);
    expect(tester.takeException(), isNull);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(deleted, isEmpty);
    expect(hasFocus(tester, 'open'), isTrue);
  });
}
