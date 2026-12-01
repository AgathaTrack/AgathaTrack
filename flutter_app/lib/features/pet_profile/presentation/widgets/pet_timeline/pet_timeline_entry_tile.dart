import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../l10n/app_localizations.dart';
import '../../../domain/entities/pet_timeline_segment.dart';
import '../../providers/pet_timeline_providers.dart';
import 'pet_timeline_fill_sheet.dart';
import 'pet_timeline_labels.dart';

class PetTimelineEntryTile extends ConsumerWidget {
  const PetTimelineEntryTile({
    super.key,
    required this.segment,
    required this.petId,
    required this.petName,
  });

  final PetTimelineSegment segment;
  final String petId;
  final String petName;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;

    final headline = petTimelineHeadline(segment, l);
    final subtitle = petTimelineSubtitle(segment, l, petName: petName);

    return Card(
      key: Key('timeline_entry_${segment.kind}_${segment.id}'),
      margin: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ListTile(
            title: Text(headline),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(petTimelineDateRangeLabel(segment, l)),
                if (subtitle != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(subtitle),
                  ),
              ],
            ),
            isThreeLine: subtitle != null,
          ),
          if (segment.isManual)
            _ManualActions(segment: segment, petId: petId, petName: petName),
          if (segment.isGap && segment.fillable)
            _GapFillAction(segment: segment, petId: petId, petName: petName),
        ],
      ),
    );
  }
}

class _GapFillAction extends ConsumerWidget {
  const _GapFillAction({
    required this.segment,
    required this.petId,
    required this.petName,
  });

  final PetTimelineSegment segment;
  final String petId;
  final String petName;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l.petTimelineGapExplanation,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              key: Key('timeline_fill_${segment.id}'),
              onPressed: () => showPetTimelineFillSheet(
                context,
                ref,
                petId: petId,
                petName: petName,
                initialStartDate: segment.startDate,
                initialEndDate: segment.endDate,
              ),
              icon: const Icon(Icons.edit_note_outlined),
              label: Text(l.petTimelineGapAddEvent),
            ),
          ),
        ],
      ),
    );
  }
}

class _ManualActions extends ConsumerWidget {
  const _ManualActions({
    required this.segment,
    required this.petId,
    required this.petName,
  });

  final PetTimelineSegment segment;
  final String petId;
  final String petName;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;

    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
      child: Align(
        alignment: Alignment.centerLeft,
        child: PopupMenuButton<String>(
          key: Key('timeline_menu_${segment.id}'),
          tooltip: l.petTimelineMoreActions,
          icon: const Icon(Icons.more_horiz),
          constraints: const BoxConstraints(minHeight: 48, minWidth: 48),
          onSelected: (value) {
            switch (value) {
              case 'edit':
                showPetTimelineFillSheet(
                  context,
                  ref,
                  petId: petId,
                  petName: petName,
                  existingEntry: segment,
                );
              case 'delete':
                _confirmDelete(context, ref, l);
            }
          },
          itemBuilder: (context) => [
            PopupMenuItem(
              key: Key('timeline_edit_${segment.id}'),
              value: 'edit',
              child: Text(l.edit),
            ),
            PopupMenuItem(
              key: Key('timeline_delete_${segment.id}'),
              value: 'delete',
              child: Text(
                l.delete,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _confirmDelete(
    BuildContext context,
    WidgetRef ref,
    AppLocalizations l,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.deleteEntry),
        content: Text(l.deleteTimelineEntryConfirm),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l.delete),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;

    try {
      await deletePetTimelineManualEntry(ref, petId, segment.id);
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.petTimelineFillError)));
      }
    }
  }
}
