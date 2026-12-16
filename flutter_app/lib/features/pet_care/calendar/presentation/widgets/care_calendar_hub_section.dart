import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../core/widgets/async_state/async_state.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import '../care_calendar_multi_pet_loader.dart'
    show careCalendarMultiPetProvider, careCalendarPetScopeKey;
import 'package:pet_profile_app/core/utils/calendar_date.dart';
import '../../domain/care_calendar_navigation.dart';
import 'care_calendar_mode_toggle.dart';
import 'care_calendar_surface.dart';
import 'care_hub_view_mode.dart';

export 'care_hub_view_mode.dart';

/// Agenda body or multi-pet calendar for the care block (D-CAL-001).
class CareCalendarHubSection extends ConsumerWidget {
  const CareCalendarHubSection({
    super.key,
    required this.pets,
    required this.agenda,
    required this.mode,
    required this.onModeChanged,
    this.showModeToggle = true,
    this.modeToggleFullWidth = true,
  });

  final List<Pet> pets;
  final Widget agenda;
  final CareHubViewMode mode;
  final ValueChanged<CareHubViewMode> onModeChanged;
  final bool showModeToggle;
  final bool modeToggleFullWidth;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final livePets = pets.where((p) => !p.passedAway).toList();
    final scopeKey = careCalendarPetScopeKey(
      livePets.map((p) => (id: p.id, name: p.name)).toList(growable: false),
    );
    final calendarState =
        mode == CareHubViewMode.calendar && livePets.isNotEmpty
        ? ref.watch(careCalendarMultiPetProvider(scopeKey))
        : null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (showModeToggle) ...[
          CareCalendarModeToggle(
            mode: mode,
            onModeChanged: onModeChanged,
            fullWidth: modeToggleFullWidth,
          ),
          const SizedBox(height: 12),
        ],
        if (mode == CareHubViewMode.agenda)
          agenda
        else if (livePets.isEmpty)
          Text(l.careCalendarEmptyMonthBody)
        else if (calendarState != null && calendarState.loadError != null)
          AsyncErrorState(
            title: l.careCalendarLoadError,
            onRetry: () => ref
                .read(careCalendarMultiPetProvider(scopeKey).notifier)
                .retry(),
            retryKey: const Key('care_calendar_load_retry'),
          )
        else if (calendarState == null || calendarState.isLoading)
          const SizedBox(
            height: 120,
            child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
          )
        else
          CareCalendarMultiPetSurface(
            month: calendarState.month,
            rows: calendarState.perPet,
            accountTodayIso: calendarState.accountTodayIso,
            canGoNextMonth: careCalendarCanGoToNextMonth(
              visibleMonth: calendarState.month,
              accountTodayIso:
                  calendarState.accountTodayIso ??
                  toCalendarDateString(DateTime.now()) ??
                  '',
            ),
            onPreviousMonth: () {
              final prev = DateTime(
                calendarState.month.year,
                calendarState.month.month - 1,
              );
              ref
                  .read(careCalendarMultiPetProvider(scopeKey).notifier)
                  .setMonth(prev);
            },
            onNextMonth: () {
              final next = DateTime(
                calendarState.month.year,
                calendarState.month.month + 1,
              );
              ref
                  .read(careCalendarMultiPetProvider(scopeKey).notifier)
                  .setMonth(next);
            },
            onDayTap: (_, __) {},
          ),
      ],
    );
  }
}
