import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:pet_profile_app/features/care_item/application/care_completion_service.dart';
import 'package:pet_profile_app/features/care_item/application/care_item_providers.dart';
import 'package:pet_profile_app/features/care_item/data/care_item_remote_datasource.dart';
import 'package:pet_profile_app/features/care_item/presentation/sheets/postpone_sheet.dart';
import 'package:pet_profile_app/features/care_item/presentation/sheets/resume_date_sheet.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// Every resume body the server saw.
late List<Map<String, dynamic>> _sent;
bool? _popped;

Future<void> _openResume(
  WidgetTester tester,
  http.Response Function(Map<String, dynamic> body) answer,
) async {
  _sent = [];
  _popped = null;
  final client = MockClient((request) async {
    final body = json.decode(request.body) as Map<String, dynamic>;
    _sent.add(body);
    return answer(body);
  });
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        careCompletionServiceProvider.overrideWithValue(
          CareCompletionService(
            CareItemRemoteDataSource(client: client, baseUrl: 'http://t'),
          ),
        ),
      ],
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Consumer(
          builder: (context, ref, _) => Scaffold(
            body: TextButton(
              onPressed: () async => _popped = await showResumeDateSheet(
                context,
                ref,
                entryId: 'e1',
                suggestedDate: DateTime(2027, 1, 12),
                asOf: DateTime(2027, 1, 5),
              ),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(const Key('resume_confirm')));
  await tester.pumpAndSettle();
}

http.Response _needsConfirmation(Map<String, dynamic> body) =>
    body['closure_confirmation'] == 'agree'
    ? http.Response(
        json.encode({
          'entry': {
            'id': 'e1',
            'status': 'closed',
            'open_occurrences': <Object>[],
            'as_of': {'date': '2027-01-05', 'time': '09:00', 'timezone': 'UTC'},
          },
        }),
        200,
      )
    : http.Response(
        json.encode({
          'error': 'closes',
          'code': 'closure_confirmation_required',
          'closure_confirmation': 'agree',
        }),
        409,
      );

Future<void> _pumpPostpone(
  WidgetTester tester, {
  required bool fixed,
  required DateTime until,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: PostponeSheet(
            entryId: 'e1',
            isFixedSchedule: fixed,
            asOf: DateTime(2027, 1, 5),
            initialUntil: until,
            endDate: DateTime(2027, 1, 10),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('a resume that closes care is saved only after an explicit yes', (
    tester,
  ) async {
    await _openResume(tester, _needsConfirmation);
    expect(find.byKey(const Key('closes_care_dialog')), findsOneWidget);
    expect(find.textContaining('cannot be reopened'), findsOneWidget);
    expect(_sent, hasLength(1));

    await tester.tap(find.byKey(const Key('closes_care_confirm')));
    await tester.pumpAndSettle();
    expect(_sent.last, {'date': '2027-01-12', 'closure_confirmation': 'agree'});
    expect(_popped, isTrue);
    expect(find.text('Care closed'), findsOneWidget);
  });

  testWidgets('going back from the closure review sends nothing more', (
    tester,
  ) async {
    await _openResume(tester, _needsConfirmation);
    await tester.tap(find.byKey(const Key('closes_care_cancel')));
    await tester.pumpAndSettle();
    expect(_sent, hasLength(1));
    expect(find.byKey(const Key('resume_confirm')), findsOneWidget);
    expect(find.byKey(const Key('resume_date_error')), findsNothing);
  });

  testWidgets('people who cannot close care are told why, in the sheet', (
    tester,
  ) async {
    await _openResume(
      tester,
      (_) => http.Response(
        json.encode({'error': 'no', 'code': 'closure_owner_only'}),
        403,
      ),
    );
    expect(find.byKey(const Key('closes_care_dialog')), findsNothing);
    expect(find.textContaining('only the owner can do that'), findsOneWidget);
    expect(_popped, isNull);
  });

  const warning = Key('postpone_after_end_warning');

  testWidgets('postponing past the end date warns first', (tester) async {
    await _pumpPostpone(tester, fixed: false, until: DateTime(2027, 1, 12));
    expect(find.byKey(warning), findsOneWidget);
    expect(find.textContaining('stay paused'), findsNothing);
  });

  testWidgets('a fixed schedule also says it stays paused for the owner', (
    tester,
  ) async {
    await _pumpPostpone(tester, fixed: true, until: DateTime(2027, 1, 12));
    expect(find.textContaining('stay paused until the owner'), findsOneWidget);
  });

  testWidgets('no warning on the last day of the care', (tester) async {
    await _pumpPostpone(tester, fixed: true, until: DateTime(2027, 1, 10));
    expect(find.byKey(warning), findsNothing);
  });
}
