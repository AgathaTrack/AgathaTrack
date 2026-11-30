import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/widgets/care_family/care_family_icon.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/widgets/health_entry_status.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_list/care_list_card.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../../../helpers/care_schedule_entries.dart';

Widget _host(Widget child) => MaterialApp(
  theme: AppTheme.lightTheme,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  supportedLocales: AppLocalizations.supportedLocales,
  home: Scaffold(body: child),
);

CareListTodayCard _card(HealthEntry entry) => CareListTodayCard(
  entry: entry,
  content: buildCareListTodayContent(entry.schedule!),
  onOpen: () {},
  onDone: () {},
);

void main() {
  final today = careToday();
  final yesterday = today.subtract(const Duration(days: 1));

  testWidgets('overdue: date sits on the title line in red, with no pill', (
    tester,
  ) async {
    final entry = scheduledEntry(id: 'nexgard', name: 'NexGard', dueInDays: -1);
    await tester.pumpWidget(_host(_card(entry)));

    final date = find.text(formatHealthEntryStatusDate(yesterday));
    expect(date, findsOneWidget);
    final style = tester.widget<Text>(date).style;
    expect(style?.color, AppColorTokens.danger);
    expect(style?.fontWeight, FontWeight.w400);
    expect(find.text('Overdue'), findsNothing);
    expect(
      tester.getCenter(date).dy,
      closeTo(tester.getCenter(find.text('NexGard')).dy, 0.5),
    );
  });

  testWidgets('not recorded stack: last due date stays, count sits on line 2', (
    tester,
  ) async {
    final entry = scheduledEntry(
      id: 'heart',
      name: 'Heart tablet',
      fixed: true,
      open: [
        for (var i = 4; i >= 2; i--)
          OpenOccurrence(
            id: 'nr-$i',
            date: today.subtract(Duration(days: i)),
            status: CareOccurrenceStatus.notRecorded,
            origin: CareOccurrenceOrigin.schedule,
          ),
        OpenOccurrence(
          id: 'overdue',
          date: yesterday,
          status: CareOccurrenceStatus.overdue,
          origin: CareOccurrenceOrigin.schedule,
        ),
      ],
    );
    await tester.pumpWidget(_host(_card(entry)));

    final date = find.text(formatHealthEntryStatusDate(yesterday));
    expect(date, findsOneWidget);
    expect(tester.widget<Text>(date).style?.color, AppColorTokens.danger);

    final count = find.text('4 not recorded');
    expect(count, findsOneWidget);
    expect(
      tester.widget<Text>(count).style?.color,
      isNot(AppColorTokens.danger),
    );
    expect(
      tester.getTopRight(count).dx,
      closeTo(tester.getTopRight(date).dx, 1),
    );
    expect(find.text('Overdue'), findsNothing);
  });

  testWidgets('icon is centred on the title and subtitle block', (
    tester,
  ) async {
    final entry = scheduledEntry(id: 'nexgard', name: 'NexGard', dueInDays: -1);
    await tester.pumpWidget(_host(_card(entry)));

    final title = tester.getRect(find.text('NexGard'));
    final subtitle = tester.getRect(
      find.byWidgetPredicate(
        (w) => w is Text && (w.data ?? '').contains(' · '),
      ),
    );
    final blockCentre = (title.top + subtitle.bottom) / 2;
    final iconCentre = tester.getCenter(find.byType(CareFamilyIcon)).dy;

    expect(iconCentre, closeTo(blockCentre, 1));
  });
}
