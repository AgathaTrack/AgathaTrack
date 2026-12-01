import 'package:flutter/material.dart';

import '../../../../../core/utils/calendar_date.dart';
import '../../../../../core/utils/constants.dart';
import '../../../../../core/widgets/form/app_form_info_button.dart';
import '../../../../../l10n/app_localizations.dart';
import 'pet_form_labeled_field.dart';

enum PetNeuterSelection { yes, no, unknown }

PetNeuterSelection? petNeuterSelectionFromState({
  required bool? isNeutered,
  required DateTime? neuteredDate,
}) {
  if (isNeutered == true || neuteredDate != null) return PetNeuterSelection.yes;
  if (isNeutered == false) return PetNeuterSelection.no;
  return PetNeuterSelection.unknown;
}

class PetFormNeuteredSection extends StatelessWidget {
  const PetFormNeuteredSection({
    super.key,
    this.species = '',
    required this.isNeutered,
    required this.neuteredDate,
    required this.onNeuteredChanged,
    required this.onPickNeuteredDate,
    required this.onClearNeuteredDate,
  });

  final String species;
  final bool? isNeutered;
  final DateTime? neuteredDate;
  final ValueChanged<bool?> onNeuteredChanged;
  final VoidCallback onPickNeuteredDate;
  final VoidCallback onClearNeuteredDate;

  bool get _notApplicable =>
      AppConstants.speciesWithoutNeutering.contains(species);

  void _onSelectionChanged(PetNeuterSelection selection) {
    switch (selection) {
      case PetNeuterSelection.yes:
        onNeuteredChanged(true);
      case PetNeuterSelection.no:
        onNeuteredChanged(false);
      case PetNeuterSelection.unknown:
        onNeuteredChanged(null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l = AppLocalizations.of(context)!;

    if (_notApplicable) {
      return PetFormLabeledField(
        label: l.petNeuterQuestionA11y,
        child: Container(
          key: const Key('pet_neuter_not_applicable'),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
          decoration: BoxDecoration(
            color: theme.colorScheme.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(8),
          ),
          child: Text(
            l.petNeuterNotApplicable,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ),
      );
    }

    final selection = petNeuterSelectionFromState(
      isNeutered: isNeutered,
      neuteredDate: neuteredDate,
    );

    return PetFormLabeledField(
      label: l.petNeuterQuestionA11y,
      subtitle: l.petNeuterSubtitle,
      labelTrailing: AppFormInfoButton(
        message: l.petNeuterTooltip,
        semanticsIdentifier: 'pet_neuter_info',
      ),
      // The Yes/No/Unknown group and the date button supply their own semantics; the default
      // text-field wrapper would merge the field label over all of them.
      isTextField: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            container: true,
            explicitChildNodes: true,
            label: l.petNeuterQuestionA11y,
            child: LayoutBuilder(
              builder: (context, constraints) {
                final narrow = constraints.maxWidth < 390;
                final segmentStyle = ButtonStyle(
                  padding: WidgetStatePropertyAll(
                    EdgeInsets.symmetric(
                      horizontal: narrow ? 4 : 8,
                      vertical: 12,
                    ),
                  ),
                );
                Text segmentLabel(String text) => Text(
                  text,
                  softWrap: true,
                  textAlign: TextAlign.center,
                  maxLines: narrow ? 2 : 1,
                );

                return SegmentedButton<PetNeuterSelection>(
                  key: const Key('pet_neuter_segmented'),
                  showSelectedIcon: !narrow,
                  style: segmentStyle,
                  segments: [
                    ButtonSegment(
                      value: PetNeuterSelection.yes,
                      label: segmentLabel(l.petNeuterYes),
                    ),
                    ButtonSegment(
                      value: PetNeuterSelection.no,
                      label: segmentLabel(l.petNeuterNo),
                    ),
                    ButtonSegment(
                      value: PetNeuterSelection.unknown,
                      label: segmentLabel(l.petNeuterUnknown),
                    ),
                  ],
                  selected: {selection ?? PetNeuterSelection.unknown},
                  onSelectionChanged: (values) {
                    _onSelectionChanged(values.first);
                  },
                );
              },
            ),
          ),
          if (selection == PetNeuterSelection.yes) ...[
            const SizedBox(height: 12),
            // A button named by its merged "Date" + value text. No ExcludeSemantics: the clear
            // IconButton must stay a separate, reachable node.
            Semantics(
              container: true,
              button: true,
              child: InkWell(
                key: const Key('pet_neutered_date_field'),
                onTap: onPickNeuteredDate,
                child: InputDecorator(
                  decoration: InputDecoration(
                    labelText: l.date,
                    suffixIcon: neuteredDate != null
                        ? IconButton(
                            icon: const Icon(Icons.clear, size: 18),
                            tooltip: l.clearDate,
                            onPressed: onClearNeuteredDate,
                          )
                        : const Icon(Icons.calendar_today, size: 18),
                  ),
                  child: Text(
                    neuteredDate != null
                        ? formatCalendarDateMedium(neuteredDate!)
                        : l.petFormSelectDate,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: neuteredDate != null
                          ? null
                          : theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
