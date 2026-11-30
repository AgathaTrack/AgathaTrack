import 'package:flutter/material.dart';

import '../../../../../l10n/app_localizations.dart';
import '../../../../care_taxonomy/care_taxonomy.dart';

/// Segmented control for planned vs record (unplanned) care entry modes.
class CarePlanningToggle extends StatelessWidget {
  const CarePlanningToggle({
    super.key,
    required this.value,
    required this.onChanged,
    this.enabled = true,
  });

  final CarePlanningMode value;
  final ValueChanged<CarePlanningMode> onChanged;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Semantics(
      label: l10n.carePlanningToggleLabel,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final narrow = constraints.maxWidth < 390;
          return InputDecorator(
            decoration: InputDecoration(
              labelText: l10n.carePlanningToggleLabel,
              helperText: l10n.carePlanningFieldHelper,
              helperMaxLines: 4,
              border: const OutlineInputBorder(),
            ),
            child: SegmentedButton<CarePlanningMode>(
              key: const Key('care_planning_toggle'),
              showSelectedIcon: !narrow,
              style: ButtonStyle(
                padding: WidgetStatePropertyAll(
                  EdgeInsets.symmetric(
                    horizontal: narrow ? 6 : 12,
                    vertical: 12,
                  ),
                ),
              ),
              segments: [
                ButtonSegment(
                  value: CarePlanningMode.planned,
                  label: Text(
                    l10n.carePlanningPlanned,
                    softWrap: true,
                    textAlign: TextAlign.center,
                    maxLines: narrow ? 2 : 1,
                  ),
                ),
                ButtonSegment(
                  value: CarePlanningMode.unplanned,
                  label: Text(
                    l10n.carePlanningUnplanned,
                    softWrap: true,
                    textAlign: TextAlign.center,
                    maxLines: narrow ? 2 : 1,
                  ),
                ),
              ],
              selected: {value},
              onSelectionChanged: enabled
                  ? (selection) => onChanged(selection.first)
                  : null,
            ),
          );
        },
      ),
    );
  }
}
