import 'package:flutter/material.dart';

import '../../../../../core/utils/calendar_date.dart';
import '../../../../../core/utils/calendar_date_picker.dart';
import '../../../../../l10n/app_localizations.dart';
import '../../controllers/health_entry_form_controller.dart';
import '../../../domain/entities/health_entry.dart';
import 'health_entry_frequency_labels.dart';

/// How often care repeats: cadence, interval and, unless shown elsewhere, the
/// last date.
class HealthEntryFrequencySection extends StatelessWidget {
  const HealthEntryFrequencySection({
    super.key,
    required this.frequency,
    required this.frequencyInterval,
    required this.repeatEndDate,
    required this.controller,
    this.label,
    this.showRepeatEnd = true,
  });

  final HealthFrequency frequency;
  final int frequencyInterval;
  final DateTime? repeatEndDate;
  final HealthEntryFormController controller;

  /// Label of the cadence field; **Frequency** when omitted.
  final String? label;
  final bool showRepeatEnd;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DropdownButtonFormField<HealthFrequency>(
          isExpanded: true,
          initialValue: frequency,
          decoration: InputDecoration(labelText: label ?? l.frequency),
          items: HealthFrequency.values
              .where((f) => f != HealthFrequency.custom)
              .map(
                (f) => DropdownMenuItem(
                  value: f,
                  child: Text(healthEntryFrequencyLabel(l, f)),
                ),
              )
              .toList(),
          onChanged: (val) {
            if (val != null) controller.setFrequency(val);
          },
        ),
        if (frequency != HealthFrequency.once) ...[
          const SizedBox(height: 16),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: DropdownButtonFormField<int>(
                  isExpanded: true,
                  initialValue: frequencyInterval,
                  decoration: InputDecoration(labelText: l.every),
                  // Older care can repeat at a longer interval than offered.
                  items: {for (var n = 1; n <= 12; n++) n, frequencyInterval}
                      .map((n) => DropdownMenuItem(value: n, child: Text('$n')))
                      .toList(),
                  onChanged: (val) {
                    if (val != null) controller.setFrequencyInterval(val);
                  },
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: InputDecorator(
                  decoration: InputDecoration(labelText: l.period),
                  child: Text(
                    healthEntryPeriodLabel(l, frequency, frequencyInterval),
                    style: Theme.of(context).textTheme.bodyLarge,
                  ),
                ),
              ),
            ],
          ),
        ],
        if (showRepeatEnd && frequency != HealthFrequency.once) ...[
          const SizedBox(height: 16),
          HealthEntryRepeatEndField(
            repeatEndDate: repeatEndDate,
            onChanged: controller.setRepeatEndDate,
          ),
        ],
      ],
    );
  }
}

/// Last date of repeating care, or **Never**.
class HealthEntryRepeatEndField extends StatelessWidget {
  const HealthEntryRepeatEndField({
    super.key,
    required this.repeatEndDate,
    required this.onChanged,
  });

  final DateTime? repeatEndDate;
  final ValueChanged<DateTime?> onChanged;

  Future<void> _pick(BuildContext context) async {
    final today = calendarDateOnly(DateTime.now());
    final current = repeatEndDate;
    final picked = await showCalendarDatePicker(
      context: context,
      initialDate: current ?? today.add(const Duration(days: 30)),
      firstDate: current != null && current.isBefore(today) ? current : today,
      lastDate: DateTime(2100),
      awaitClosed: true,
    );
    if (picked != null) onChanged(picked);
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final end = repeatEndDate;
    return InputDecorator(
      decoration: InputDecoration(labelText: l.repeatEndsBy),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          ChoiceChip(
            key: const Key('repeat_end_never'),
            label: Text(l.never),
            selected: end == null,
            onSelected: (_) => onChanged(null),
          ),
          ChoiceChip(
            key: const Key('repeat_end_date'),
            label: Text(
              end == null ? l.pickADate : formatHealthEntryCalendarDate(end),
            ),
            selected: end != null,
            onSelected: (_) => _pick(context),
          ),
        ],
      ),
    );
  }
}
