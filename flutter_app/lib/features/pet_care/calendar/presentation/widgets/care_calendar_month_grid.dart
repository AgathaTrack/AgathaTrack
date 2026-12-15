import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/core/utils/calendar_date.dart';
import '../../domain/entities/care_calendar.dart';
import 'care_calendar_day_sheet.dart';

class CareCalendarMonthGrid extends StatelessWidget {
  const CareCalendarMonthGrid({
    super.key,
    required this.petId,
    required this.month,
    required this.itemsByDate,
    required this.overlayByDay,
    this.asOfByPetId = const {},
    this.accountToday,
  });

  final String petId;
  final DateTime month;
  final Map<String, List<CareCalendarItem>> itemsByDate;
  final Map<String, List<CareCalendarDayAbsenceOverlay>> overlayByDay;
  final Map<String, DateTime> asOfByPetId;
  final DateTime? accountToday;

  @override
  Widget build(BuildContext context) {
    final markers = itemsByDate.map(
      (key, value) => MapEntry(
        key,
        value
            .map((i) => (petId: petId, petName: '', item: i))
            .toList(growable: false),
      ),
    );
    return CareCalendarMonthGridMarkers(
      month: month,
      markers: markers,
      petId: petId,
      overlayByDay: overlayByDay,
      asOfByPetId: asOfByPetId,
      accountToday: accountToday,
    );
  }
}

class CareCalendarMonthGridMarkers extends StatelessWidget {
  const CareCalendarMonthGridMarkers({
    super.key,
    required this.month,
    required this.markers,
    this.petId,
    this.overlayByDay = const {},
    this.asOfByPetId = const {},
    this.accountToday,
  });

  final DateTime month;
  final Map<
    String,
    List<({String petId, String petName, CareCalendarItem item})>
  >
  markers;
  final String? petId;
  final Map<String, List<CareCalendarDayAbsenceOverlay>> overlayByDay;
  final Map<String, DateTime> asOfByPetId;
  final DateTime? accountToday;

  @override
  Widget build(BuildContext context) {
    final firstOfMonth = DateTime(month.year, month.month);
    final firstWeekday = firstOfMonth.weekday % 7;
    final gridStart = firstOfMonth.subtract(Duration(days: firstWeekday));
    final weekdays = MaterialLocalizations.of(context).narrowWeekdays;

    return Column(
      children: [
        Row(
          children: [
            for (final label in weekdays)
              Expanded(
                child: Center(
                  child: Text(
                    label,
                    style: Theme.of(context).textTheme.labelSmall,
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 4),
        for (var week = 0; week < 6; week++)
          Row(
            children: [
              for (var day = 0; day < 7; day++)
                Expanded(
                  child: CareCalendarDayCell(
                    date: gridStart.add(Duration(days: week * 7 + day)),
                    markers:
                        markers[DateFormat('yyyy-MM-dd').format(
                          gridStart.add(Duration(days: week * 7 + day)),
                        )] ??
                        const [],
                    absenceOverlays:
                        overlayByDay[DateFormat('yyyy-MM-dd').format(
                          gridStart.add(Duration(days: week * 7 + day)),
                        )] ??
                        const [],
                    petId: petId,
                    asOfByPetId: asOfByPetId,
                    accountToday: accountToday,
                    visibleMonth: month,
                  ),
                ),
            ],
          ),
      ],
    );
  }
}

class CareCalendarDayCell extends StatelessWidget {
  const CareCalendarDayCell({
    super.key,
    required this.date,
    required this.markers,
    required this.absenceOverlays,
    this.petId,
    this.asOfByPetId = const {},
    this.accountToday,
    this.visibleMonth,
  });

  final DateTime date;
  final List<({String petId, String petName, CareCalendarItem item})> markers;
  final List<CareCalendarDayAbsenceOverlay> absenceOverlays;
  final String? petId;
  final Map<String, DateTime> asOfByPetId;
  final DateTime? accountToday;
  final DateTime? visibleMonth;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final iso = DateFormat('yyyy-MM-dd').format(date);
    final inVisibleMonth =
        visibleMonth == null ||
        (date.year == visibleMonth!.year && date.month == visibleMonth!.month);
    final isAccountToday =
        accountToday != null &&
        calendarDateOnly(date) == calendarDateOnly(accountToday!);
    final count = markers.length;
    final hasAbsenceOverlay = absenceOverlays.isNotEmpty;
    final hasProjectedOnly =
        count > 0 && markers.every((row) => row.item.isProjected);
    CareCalendarDayAbsenceOverlay? openableEntry;
    for (final entry in absenceOverlays) {
      if (entry.overlay.canOpenAwayPlan) {
        openableEntry = entry;
        break;
      }
    }
    final absenceOnlyTap = count == 0 && openableEntry != null;

    final semanticsParts = <String>[
      if (count > 0) l.careCalendarDaySheetTitle(iso),
      if (hasAbsenceOverlay) l.careCalendarAbsenceOverlayDay,
    ];

    return Semantics(
      button: count > 0 || absenceOnlyTap,
      label: semanticsParts.isEmpty ? null : semanticsParts.join(', '),
      identifier: 'care_calendar_day_$iso',
      child: InkWell(
        onTap: count == 0
            ? (absenceOnlyTap
                  ? () => openPetAwayPlan(
                      context,
                      openableEntry!.overlay.absenceId,
                      openableEntry.petId,
                    )
                  : null)
            : () => _onTap(context, iso, markers),
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(6),
            color: hasAbsenceOverlay
                ? Theme.of(
                    context,
                  ).colorScheme.surfaceContainerHighest.withValues(alpha: 0.55)
                : isAccountToday && inVisibleMonth
                ? AppColorTokens.petCareCarePrimary.withValues(alpha: 0.12)
                : null,
          ),
          child: SizedBox(
            height: 48,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    '${date.day}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  if (count > 0)
                    Badge(
                      isLabelVisible: true,
                      backgroundColor: hasProjectedOnly
                          ? Theme.of(
                              context,
                            ).colorScheme.surfaceContainerHighest
                          : null,
                      label: Text(
                        count > 1 ? '$count' : '•',
                        style: hasProjectedOnly
                            ? Theme.of(context).textTheme.labelSmall
                            : null,
                      ),
                    )
                  else if (hasAbsenceOverlay)
                    Icon(
                      Icons.luggage_outlined,
                      size: 14,
                      color: Theme.of(context).colorScheme.outline,
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _onTap(
    BuildContext context,
    String iso,
    List<({String petId, String petName, CareCalendarItem item})> rows,
  ) async {
    if (rows.length == 1 && rows.first.item.isMaterialised) {
      final item = rows.first.item;
      openOccurrenceScreen(
        context,
        petId: petId ?? rows.first.petId,
        entryId: item.healthEntryId,
        occurrenceId: item.occurrenceId!,
        source: 'care_calendar',
      );
      return;
    }
    final succeeded = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => CareCalendarDaySheet(
        date: iso,
        rows: rows,
        fallbackPetId: petId,
        asOfByPetId: asOfByPetId,
        returnContext: context,
      ),
    );
    // A failure snackbar offers Retry, which needs the sheet. Once the sheet
    // closes without a success, drop that offer rather than leave it dead.
    if (succeeded != true && context.mounted) {
      ScaffoldMessenger.of(context).hideCurrentSnackBar();
    }
  }
}
