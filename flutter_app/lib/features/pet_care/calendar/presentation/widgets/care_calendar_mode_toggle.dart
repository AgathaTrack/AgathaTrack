import 'package:flutter/material.dart';

import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'care_hub_view_mode.dart';

/// Agenda | Calendar segmented control (D-CAL-001).
class CareCalendarModeToggle extends StatelessWidget {
  const CareCalendarModeToggle({
    super.key,
    required this.mode,
    required this.onModeChanged,
    this.fullWidth = true,
  });

  final CareHubViewMode mode;
  final ValueChanged<CareHubViewMode> onModeChanged;
  final bool fullWidth;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final control = Semantics(
      container: true,
      identifier: 'care_calendar_mode_toggle',
      child: SegmentedButton<CareHubViewMode>(
        segments: [
          ButtonSegment(
            value: CareHubViewMode.agenda,
            label: Text(l.careCalendarAgendaTab),
          ),
          ButtonSegment(
            value: CareHubViewMode.calendar,
            label: Text(l.careCalendarCalendarTab),
          ),
        ],
        selected: {mode},
        onSelectionChanged: (set) => onModeChanged(set.first),
      ),
    );
    if (fullWidth) {
      return control;
    }
    return Align(alignment: AlignmentDirectional.centerStart, child: control);
  }
}
