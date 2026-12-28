import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/care_item/detail/care_item_dates_section.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

final _entry = HealthEntry(
  id: 'e1',
  petId: 'p1',
  name: 'Heartworm',
  type: HealthEntryType.preventive,
  frequency: HealthFrequency.monthly,
  startDate: DateTime(2026, 1, 1),
  repeatEndDate: DateTime(2027, 1, 10),
  status: 'paused',
  schedule: CareItemSchedule(
    entryId: 'e1',
    petId: 'p1',
    name: 'Heartworm',
    isFixedSchedule: true,
    status: 'paused',
    openOccurrences: const [],
    asOf: CareAsOf(date: DateTime(2027, 1, 13), time: '09:00', timezone: 'UTC'),
    pausedUntil: DateTime(2027, 1, 12),
    resumeHeld: true,
  ),
);

Future<void> _pump(
  WidgetTester tester, {
  VoidCallback? onClose,
  VoidCallback? onChangeEnd,
}) {
  return tester.pumpWidget(
    ProviderScope(
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: CareItemDatesSection(
            entry: _entry,
            muted: false,
            onCloseCare: onClose,
            onChangeEndDate: onChangeEnd,
          ),
        ),
      ),
    ),
  );
}

void main() {
  const prompt = Key('care_item_resume_held_prompt');

  testWidgets('the owner gets the dates and both ways out', (tester) async {
    final taps = <String>[];
    await _pump(
      tester,
      onClose: () => taps.add('close'),
      onChangeEnd: () => taps.add('end'),
    );
    expect(find.byKey(prompt), findsOneWidget);
    expect(find.textContaining('Jan 12, 2027'), findsOneWidget);
    expect(find.textContaining('Jan 10, 2027'), findsOneWidget);
    await tester.tap(find.byKey(const Key('care_item_resume_held_change_end')));
    await tester.tap(find.byKey(const Key('care_item_resume_held_close')));
    expect(taps, ['end', 'close']);
  });

  testWidgets('others only see that it is paused, with no past date', (
    tester,
  ) async {
    await _pump(tester, onChangeEnd: () {});
    expect(find.byKey(prompt), findsNothing);
    expect(find.byKey(const Key('care_item_paused_banner')), findsOneWidget);
    expect(find.textContaining('Jan 12, 2027'), findsNothing);
  });
}
