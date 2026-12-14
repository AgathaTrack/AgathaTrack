import 'package:flutter/material.dart';
import 'package:pet_profile_app/features/experience/data/pet_profile/services/pet_report_service.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// Sections picker shared by profile export and the Care dock.
class ReportSectionsDialog extends StatefulWidget {
  const ReportSectionsDialog({
    super.key,
    required this.sections,
    required this.l,
    this.petName,
    this.showFosterHistory = false,
  });

  final ReportSections sections;
  final AppLocalizations l;
  final String? petName;
  final bool showFosterHistory;

  @override
  State<ReportSectionsDialog> createState() => _ReportSectionsDialogState();
}

class _ReportSectionsDialogState extends State<ReportSectionsDialog> {
  late bool petProfile;
  late bool weightTracking;
  late bool healthEvents;
  late bool healthIssues;
  late bool familyEvents;
  late bool fosterHistory;
  late bool notifications;
  late bool sharing;
  late bool includeFullLog;

  @override
  void initState() {
    super.initState();
    petProfile = widget.sections.petProfile;
    weightTracking = widget.sections.weightTracking;
    healthEvents = widget.sections.healthEvents;
    healthIssues = widget.sections.healthIssues;
    familyEvents = widget.sections.familyEvents;
    fosterHistory = widget.sections.fosterHistory;
    notifications = widget.sections.notifications;
    sharing = widget.sections.sharing;
    includeFullLog = widget.sections.includeFullLog;
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.l;
    final title = widget.petName == null
        ? l.downloadPetReport
        : l.careDockReportSectionsTitle(widget.petName!);
    return AlertDialog(
      title: Text(title),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CheckboxListTile(
              title: Text(l.petProfile),
              value: petProfile,
              onChanged: (v) => setState(() => petProfile = v ?? true),
            ),
            CheckboxListTile(
              title: Text(l.weightTracking),
              value: weightTracking,
              onChanged: (v) => setState(() => weightTracking = v ?? false),
            ),
            CheckboxListTile(
              title: Text(l.healthEvents),
              value: healthEvents,
              onChanged: (v) => setState(() => healthEvents = v ?? false),
            ),
            if (healthEvents)
              Padding(
                padding: const EdgeInsets.only(left: 32),
                child: CheckboxListTile(
                  title: Text(l.includeFullLog),
                  value: includeFullLog,
                  onChanged: (v) => setState(() => includeFullLog = v ?? false),
                ),
              ),
            CheckboxListTile(
              title: Text(l.healthIssues),
              value: healthIssues,
              onChanged: (v) => setState(() => healthIssues = v ?? false),
            ),
            CheckboxListTile(
              title: Text(l.familyEvents),
              value: familyEvents,
              onChanged: (v) => setState(() => familyEvents = v ?? false),
            ),
            if (widget.showFosterHistory)
              CheckboxListTile(
                title: Text(l.fosterHistory),
                value: fosterHistory,
                onChanged: (v) => setState(() => fosterHistory = v ?? false),
              ),
            CheckboxListTile(
              title: Text(l.notifications),
              value: notifications,
              onChanged: (v) => setState(() => notifications = v ?? false),
            ),
            CheckboxListTile(
              title: Text(l.sharing),
              value: sharing,
              onChanged: (v) => setState(() => sharing = v ?? false),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l.cancel),
        ),
        FilledButton(
          onPressed: () {
            Navigator.of(context).pop(
              ReportSections(
                petProfile: petProfile,
                weightTracking: weightTracking,
                healthEvents: healthEvents,
                healthIssues: healthIssues,
                familyEvents: familyEvents,
                fosterHistory: fosterHistory,
                notifications: notifications,
                sharing: sharing,
                includeFullLog: includeFullLog,
              ),
            );
          },
          child: Text(l.downloadPetReport),
        ),
      ],
    );
  }
}
