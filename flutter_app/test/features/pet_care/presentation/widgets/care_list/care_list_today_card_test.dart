import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/widgets/care_family/care_family_icon.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/widgets/health_entry_status.dart';
import 'package:pet_profile_app/core/widgets/care_mark_done_button.dart';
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

OpenOccurrence _slot(String id, DateTime date, CareOccurrenceStatus status) =>
    OpenOccurrence(
      id: id,
      date: date,
      status: status,
      origin: CareOccurrenceOrigin.schedule,
    );

void main() {
  final today = careToday();
  final yesterday = today.subtract(const Duration(days: 1));

  testWidgets(
    'overdue: date on the title line is red, and line 2 says Overdue',
    (tester) async {
      final entry = scheduledEntry(
        id: 'nexgard',
        name: 'NexGard',
        dueInDays: -1,
      );
      await tester.pumpWidget(_host(_card(entry)));

      final date = find.text(formatHealthEntryStatusDate(yesterday));
      expect(date, findsOneWidget);
      final style = tester.widget<Text>(date).style;
      expect(style?.color, AppColorTokens.statusDangerOnTint);
      expect(style?.fontWeight, FontWeight.w400);
      expect(
        tester.getCenter(date).dy,
        closeTo(tester.getCenter(find.text('NexGard')).dy, 0.5),
      );

      // Status is carried by text, not colour alone (WCAG 1.4.1).
      final overdue = find.text('1 overdue');
      expect(overdue, findsOneWidget);
      expect(
        tester.widget<Text>(overdue).style?.color,
        AppColorTokens.statusDangerOnTint,
      );
      expect(
        find.bySemanticsLabel(RegExp('NexGard.*1 overdue')),
        findsOneWidget,
      );
    },
  );

  testWidgets('overdue and not recorded: one line 2 label with both counts', (
    tester,
  ) async {
    final entry = scheduledEntry(
      id: 'heart',
      name: 'Heart tablet',
      fixed: true,
      open: [
        for (var i = 4; i >= 2; i--)
          _slot(
            'nr-$i',
            today.subtract(Duration(days: i)),
            CareOccurrenceStatus.notRecorded,
          ),
        _slot('overdue', yesterday, CareOccurrenceStatus.overdue),
      ],
    );
    await tester.pumpWidget(_host(_card(entry)));

    final date = find.text(formatHealthEntryStatusDate(yesterday));
    expect(date, findsOneWidget);
    expect(
      tester.widget<Text>(date).style?.color,
      AppColorTokens.statusDangerOnTint,
    );

    final count = find.text('1 overdue · 3 not recorded');
    expect(count, findsOneWidget);
    expect(
      tester.widget<Text>(count).style?.color,
      AppColorTokens.statusDangerOnTint,
    );
    expect(
      tester.getTopRight(count).dx,
      closeTo(tester.getTopRight(date).dx, 1),
    );
  });

  testWidgets('not recorded only: line 2 says N not recorded', (tester) async {
    final entry = scheduledEntry(
      id: 'heart',
      name: 'Heart tablet',
      fixed: true,
      open: [
        for (var i = 4; i >= 1; i--)
          _slot(
            'nr-$i',
            today.subtract(Duration(days: i)),
            CareOccurrenceStatus.notRecorded,
          ),
      ],
    );
    await tester.pumpWidget(_host(_card(entry)));

    expect(find.text('4 not recorded'), findsOneWidget);
    expect(find.text('Overdue'), findsNothing);
  });

  testWidgets(
    'due today is not shown as missed: today date normal, one overdue label',
    (tester) async {
      final entry = scheduledEntry(
        id: 'tablet',
        name: 'Tablet',
        open: [
          _slot('yesterday', yesterday, CareOccurrenceStatus.overdue),
          _slot('today', today, CareOccurrenceStatus.due),
        ],
      );
      await tester.pumpWidget(_host(_card(entry)));

      final todayDate = find.text(formatHealthEntryStatusDate(today));
      expect(todayDate, findsOneWidget);
      expect(
        tester.widget<Text>(todayDate).style?.color,
        isNot(AppColorTokens.statusDangerOnTint),
      );
      expect(find.text('1 overdue'), findsOneWidget);
      expect(find.text('2 not recorded'), findsNothing);
      expect(find.bySemanticsLabel(RegExp('1 overdue')), findsWidgets);
    },
  );

  testWidgets('coming up only: no Mark done affordance', (tester) async {
    final entry = scheduledEntry(
      id: 'later',
      name: 'Later dose',
      open: [
        _slot('up-1', today, CareOccurrenceStatus.comingUp),
      ],
    );
  final content = buildCareListTodayContent(entry.schedule!);
    await tester.pumpWidget(
      _host(
        CareListTodayCard(
          entry: entry,
          content: content,
          onOpen: () {},
          onDone: content.showMarkDone ? () {} : null,
        ),
      ),
    );

    expect(find.byType(CareMarkDoneButton), findsNothing);
  });

  testWidgets('completed earlier today: quiet done line under open slot', (
    tester,
  ) async {
    final entry = scheduledEntry(id: 'meds', name: 'Meds', dueInDays: 0);
    final schedule = entry.schedule!;
    final patched = CareItemSchedule(
      entryId: schedule.entryId,
      petId: schedule.petId,
      name: schedule.name,
      careFamily: schedule.careFamily,
      isFixedSchedule: schedule.isFixedSchedule,
      status: schedule.status,
      openOccurrences: schedule.openOccurrences,
      asOf: schedule.asOf,
      completionsToday: [
        CompletionToday(
          occurrenceId: 'done-1',
          scheduledDate: schedule.asOf.date,
          completedOn: schedule.asOf.date,
          time: '08:05',
        ),
      ],
    );
    final content = buildCareListTodayContent(patched);
    await tester.pumpWidget(
      _host(
        CareListTodayCard(
          entry: entry,
          content: content,
          onOpen: () {},
          onDone: () {},
        ),
      ),
    );

    expect(find.textContaining('08:05'), findsOneWidget);
    expect(find.byType(CareMarkDoneButton), findsOneWidget);
  });

  testWidgets('French long label at 390px width does not overflow', (
    tester,
  ) async {
    addTearDown(tester.view.resetPhysicalSize);
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    final entry = scheduledEntry(
      id: 'long',
      name: 'Traitement antiparasitaire mensuel très long',
      dueInDays: -1,
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        locale: const Locale('fr'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(body: _card(entry)),
      ),
    );

    expect(tester.takeException(), isNull);
    expect(find.textContaining('en retard'), findsWidgets);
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
