import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_list/care_list_collection.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../../../helpers/care_schedule_entries.dart';

void main() {
  testWidgets('shows care_list_today and care_list_upcoming semantics', (
    tester,
  ) async {
    final List<HealthEntry> entries = [
      scheduledEntry(id: 'due-today', name: 'Due today', dueInDays: 0),
      scheduledEntry(id: 'due-later', name: 'Due later', dueInDays: 14),
    ];

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          healthEntriesNotifierProvider.overrideWith(
            () => _FixedEntries(entries),
          ),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: CareListCollection(
              entries: entries,
              source: CareCommandSource.agenda,
              petNames: const {'pet-1': 'Bella'},
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.bySemanticsIdentifier('care_list_today'), findsOneWidget);
    expect(find.bySemanticsIdentifier('care_list_upcoming'), findsOneWidget);
    expect(
      find.bySemanticsIdentifier('care_list_card_due-today'),
      findsOneWidget,
    );
    expect(find.text('Due today'), findsOneWidget);

    await tester.tap(find.byKey(const Key('care_list_upcoming')));
    await tester.pumpAndSettle();
    expect(
      find.bySemanticsIdentifier('care_list_card_due-later'),
      findsOneWidget,
    );
  });

  group('afterToday seam (#2976)', () {
    final entries = [
      scheduledEntry(id: 'due-today', name: 'Due today', dueInDays: 0),
      scheduledEntry(id: 'due-later', name: 'Due later', dueInDays: 14),
    ];
    final insetLists = find.byKey(const Key('pet_care_collection_inset_list'));

    testWidgets('headings sit above their own groups, no leading divider', (
      tester,
    ) async {
      await _pumpCollection(tester, entries);
      // Collapsed Upcoming is a heading only, with no empty box.
      expect(insetLists, findsOneWidget);
      final today = find.byKey(const Key('care_list_today'));
      final upcoming = find.byKey(const Key('care_list_upcoming'));
      expect(find.descendant(of: insetLists, matching: today), findsNothing);

      await tester.tap(upcoming);
      await tester.pumpAndSettle();
      expect(insetLists, findsNWidgets(2));
      expect(find.descendant(of: insetLists, matching: upcoming), findsNothing);
      expect(
        find.descendant(of: insetLists, matching: find.byType(Divider)),
        findsNothing,
      );
      expect(
        tester.getBottomLeft(upcoming).dy,
        lessThanOrEqualTo(tester.getTopLeft(insetLists.last).dy),
      );
    });

    testWidgets('with it, the seam sits between Today and Upcoming', (
      tester,
    ) async {
      await _pumpCollection(
        tester,
        entries,
        afterToday: const SizedBox(key: Key('seam'), height: 10),
      );
      expect(
        tester.getTopLeft(find.byKey(const Key('seam'))).dy,
        greaterThanOrEqualTo(tester.getBottomLeft(insetLists).dy),
      );
      expect(
        tester.getTopLeft(find.byKey(const Key('seam'))).dy,
        lessThan(
          tester.getTopLeft(find.byKey(const Key('care_list_upcoming'))).dy,
        ),
      );
    });
  });
}

Future<void> _pumpCollection(
  WidgetTester tester,
  List<HealthEntry> entries, {
  Widget? afterToday,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        healthEntriesNotifierProvider.overrideWith(
          () => _FixedEntries(entries),
        ),
      ],
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: CareListCollection(
            entries: entries,
            source: CareCommandSource.agenda,
            afterToday: afterToday,
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

class _FixedEntries extends HealthEntriesNotifier {
  _FixedEntries(this._entries);
  final List<HealthEntry> _entries;

  @override
  Future<List<HealthEntry>> build() async => _entries;
}
