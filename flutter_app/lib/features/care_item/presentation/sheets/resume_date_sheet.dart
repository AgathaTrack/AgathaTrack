import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../../core/utils/calendar_date.dart';
import '../../../../core/utils/calendar_date_picker.dart';
import '../../../../l10n/app_localizations.dart';
import '../../application/care_command_outcome.dart';
import '../../application/care_item_providers.dart';
import 'care_sheet_notice.dart';
import 'closes_care_dialog.dart';

/// Resume on a chosen date, defaulting to the server suggestion (D-CSM-028).
Future<bool?> showResumeDateSheet(
  BuildContext context,
  WidgetRef ref, {
  required String entryId,
  required DateTime suggestedDate,
  required DateTime asOf,
}) {
  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => ResumeDateSheet(
      entryId: entryId,
      suggestedDate: suggestedDate,
      asOf: asOf,
    ),
  );
}

class ResumeDateSheet extends ConsumerStatefulWidget {
  const ResumeDateSheet({
    super.key,
    required this.entryId,
    required this.suggestedDate,
    required this.asOf,
  });

  final String entryId;
  final DateTime suggestedDate;
  final DateTime asOf;

  @override
  ConsumerState<ResumeDateSheet> createState() => _ResumeDateSheetState();
}

class _ResumeDateSheetState extends ConsumerState<ResumeDateSheet> {
  late DateTime _date;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _date = calendarDateOnly(widget.suggestedDate);
  }

  Future<void> _submit() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final l = AppLocalizations.of(context)!;
    final service = ref.read(careCompletionServiceProvider);
    final outcome = await sendWithClosureReview(
      context,
      (confirmation) => service.resumeSeries(
        entryId: widget.entryId,
        resumeOn: _date,
        closureConfirmation: confirmation,
      ),
    );
    if (!mounted) return;
    setState(() => _busy = false);
    switch (outcome) {
      case null:
        return;
      case CareSucceeded(:final value):
        if (value.schedule?.isClosed ?? false) {
          ScaffoldMessenger.of(context)
            ..hideCurrentSnackBar()
            ..showSnackBar(SnackBar(content: Text(l.careClosedAnnouncement)));
        }
        Navigator.of(context).pop(true);
      case CareFailed(failure: CareClosesNowFailure()):
        setState(() => _error = l.careClosesOwnerOnly);
      case CareFailed():
        setState(() => _error = l.careCommandFailed);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    final theme = Theme.of(context);
    return Semantics(
      identifier: 'resume_date_sheet',
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(l.careResumeSheetTitle, style: theme.textTheme.titleLarge),
            const SizedBox(height: 8),
            Text(
              l.careResumeDefaultHint,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 12),
            ListTile(
              key: const Key('resume_date_picker'),
              contentPadding: EdgeInsets.zero,
              title: Text(l.careNewDateTitle),
              subtitle: Text(DateFormat.yMMMd().format(_date)),
              trailing: const Icon(Icons.edit_calendar_outlined),
              onTap: _busy
                  ? null
                  : () async {
                      final today = calendarDateOnly(widget.asOf);
                      final picked = await showCalendarDatePicker(
                        context: context,
                        initialDate: _date,
                        firstDate: today.subtract(const Duration(days: 365)),
                        lastDate: DateTime(today.year + 5),
                        helpText: l.careResumeSheetTitle,
                      );
                      if (picked != null) {
                        setState(() {
                          _date = picked;
                          _error = null;
                        });
                      }
                    },
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              CareSheetNotice(
                key: const Key('resume_date_error'),
                text: _error!,
                isError: true,
              ),
            ],
            const SizedBox(height: 16),
            FilledButton(
              key: const Key('resume_confirm'),
              onPressed: _busy ? null : _submit,
              child: Text(l.careItemMenuResume),
            ),
          ],
        ),
      ),
    );
  }
}
