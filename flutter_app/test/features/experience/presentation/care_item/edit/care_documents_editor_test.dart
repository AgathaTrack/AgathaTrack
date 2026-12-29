import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/detail/care_item_documents_section.dart';
import 'package:pet_profile_app/features/health_tracking/application/health_documents_providers.dart';
import 'package:pet_profile_app/features/health_tracking/data/models/health_entry_model.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_document.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry_photo.dart';
import 'package:pet_profile_app/features/health_tracking/domain/repositories/health_documents_repository.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/pet_event_view_providers.dart';

import 'care_editor_test_support.dart';

class _Documents implements HealthDocumentsRepository {
  _Documents(this.files);

  final List<HealthDocument> files;

  @override
  Future<List<HealthDocument>> listEntryDocuments(
    String entryId, {
    String? occurrenceId,
  }) async => List.of(files);

  @override
  Future<HealthDocument> uploadEntryDocument(
    String entryId,
    Uint8List bytes,
    String filename, {
    String caption = '',
    String? occurrenceId,
  }) => throw UnimplementedError();

  @override
  Future<void> removeEntryDocument(String entryId, String documentId) async =>
      files.removeWhere((f) => f.id == documentId);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _Documents documents;

  setUp(() {
    documents = _Documents([
      const HealthDocument(id: 'd1', url: '/uploads/plan.pdf'),
    ]);
  });

  Future<void> pump(
    WidgetTester tester, {
    bool canEdit = true,
    Size size = const Size(390, 844),
  }) async {
    useWindow(tester, size);
    await tester.pumpWidget(
      careEditorApp(
        server: FakeCareServer((_) => jsonAnswer(careItemJson())),
        reloads: Reloads(),
        overrides: [
          healthDocumentsRepositoryProvider.overrideWithValue(documents),
          healthEntryPhotosProvider('e1').overrideWith(
            (ref) async => [
              for (final f in documents.files)
                HealthEntryPhoto(id: f.id, eventId: 'e1', photoPath: f.url),
            ],
          ),
        ],
        child: CareItemDocumentsSection(
          entry: HealthEntryModel.fromJson(careItemJson()),
          petName: 'Rex',
          muted: false,
          canEdit: canEdit,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('a file is removed at once, after a question', (tester) async {
    await pump(tester);
    expect(find.text('Manage documents'), findsOneWidget);
    await tapKey(tester, 'care_manage_documents');
    expect(find.text('Pill · Rex'), findsOneWidget);

    final remove = find.byTooltip('Remove document');
    expect(tester.getSize(remove).shortestSide, greaterThanOrEqualTo(48));
    await tester.tap(remove);
    await tester.pumpAndSettle();
    expect(documents.files, hasLength(1));
    await tester.tap(find.widgetWithText(FilledButton, 'Delete'));
    await tester.pumpAndSettle();
    expect(documents.files, isEmpty);

    // Nothing is left to save, and the section shows the result.
    await tapKey(tester, 'care_documents_editor_close');
    expect(find.text('Manage documents'), findsNothing);
    expect(find.byKey(const Key('care_manage_documents')), findsOneWidget);
  });

  testWidgets('people who only log care see the files without the action', (
    tester,
  ) async {
    await pump(tester, canEdit: false);
    expect(find.byKey(const Key('care_item_documents_module')), findsOneWidget);
    expect(find.byKey(const Key('care_manage_documents')), findsNothing);
  });

  testWidgets('the first file is added from the empty section', (tester) async {
    documents.files.clear();
    await pump(tester);
    await tapKey(tester, 'care_manage_documents');
    await tester.tap(find.text('Add document').last);
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.photo_library), findsOneWidget);
    expect(find.byIcon(Icons.camera_alt), findsOneWidget);
  });

  testWidgets('people who only log care see no empty section', (tester) async {
    documents.files.clear();
    await pump(tester, canEdit: false);
    expect(find.byKey(const Key('care_item_documents_module')), findsNothing);
  });

  testWidgets('meets the accessibility guidelines', (tester) async {
    await pump(tester);
    await tapKey(tester, 'care_manage_documents');
    await expectAccessible(tester);
  });

  testWidgets('fits the smallest phone with large French text', (tester) async {
    useSmallestPhone(tester);
    await pump(tester, size: const Size(320, 640));
    await tapKey(tester, 'care_manage_documents');
    expect(tester.takeException(), isNull);
    await tapKey(tester, 'care_documents_editor_close');
    expect(hasFocus(tester, 'care_manage_documents'), isTrue);
  });
}
