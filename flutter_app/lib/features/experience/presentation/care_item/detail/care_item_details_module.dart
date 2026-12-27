import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'package:pet_profile_app/core/router/unsaved_draft.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_care/pet_care.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../edit/care_details_editor.dart';
import '../edit/care_edit_button.dart';
import 'care_item_established_section.dart';
import 'care_item_info_section.dart';

/// Details card. **Edit details** turns Name and Notes into fields in place;
/// **More details** opens the full form (CARE-ITEM-R-030).
class CareItemDetailsModule extends ConsumerStatefulWidget {
  const CareItemDetailsModule({
    super.key,
    required this.entry,
    required this.pet,
    required this.petId,
    required this.muted,
    required this.isEstablished,
    required this.includeEstablished,
  });

  final HealthEntry entry;
  final Pet pet;
  final String petId;
  final bool muted;
  final bool isEstablished;
  final bool includeEstablished;

  @override
  ConsumerState<CareItemDetailsModule> createState() =>
      _CareItemDetailsModuleState();
}

class _CareItemDetailsModuleState extends ConsumerState<CareItemDetailsModule> {
  /// Set while the editor is open; completes when it closes.
  Completer<void>? _editing;

  bool get _canEdit => widget.entry.permissions.canManage && !widget.muted;

  @override
  void dispose() {
    _editing?.complete();
    super.dispose();
  }

  Future<void> _edit() {
    final editing = Completer<void>();
    setState(() => _editing = editing);
    return editing.future;
  }

  void _close() {
    if (!mounted) return;
    _editing?.complete();
    setState(() => _editing = null);
  }

  Future<void> _openMoreDetails() async {
    if (!await ref.read(unsavedDraftProvider).leave(context)) return;
    if (!mounted) return;
    await context.push(healthEntryEditRoute(widget.entry, widget.petId));
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final entry = widget.entry;
    final muted = widget.muted;
    final editing = _editing != null && _canEdit;

    return CareItemModule(
      key: const Key('care_item_details_module'),
      semanticLabel: l.careItemDetailsTitle,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          CareItemSectionHeader(
            title: l.careItemDetailsTitle,
            icon: Icons.article_outlined,
            trailing: _canEdit
                ? CareEditButton(
                    identifier: 'care_edit_details',
                    label: l.careEditDetails,
                    onPressed: _edit,
                  )
                : null,
          ),
          const SizedBox(height: 12),
          if (editing)
            CareDetailsEditor(
              entryId: entry.id,
              onChanged: ref.read(careDataChangedProvider),
              onClose: _close,
            ),
          CareItemInfoSection(
            entry: entry,
            muted: muted,
            section: CareItemInfoSectionPart.lead,
          ),
          CareCategoryBlocksDetailSection(
            entry: entry,
            pet: widget.pet,
            muted: muted,
            skipDosageLine: entry.primaryDosageLine != null,
          ),
          CareItemInfoSection(
            entry: entry,
            muted: muted,
            section: CareItemInfoSectionPart.trail,
            showNotes: !editing,
          ),
          if (widget.includeEstablished)
            CareItemEstablishedSection(
              pet: widget.pet,
              isEstablished: widget.isEstablished,
            ),
          if (entry.healthIssueId != null &&
              (entry.healthIssueName?.isNotEmpty ?? false)) ...[
            const SizedBox(height: 8),
            _HealthIssueLink(
              petId: widget.petId,
              issueName: entry.healthIssueName!,
              muted: muted,
            ),
          ],
          if (_canEdit)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                key: const Key('care_more_details'),
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: _openMoreDetails,
                child: Text(l.careMoreDetails),
              ),
            ),
        ],
      ),
    );
  }
}

class _HealthIssueLink extends StatelessWidget {
  const _HealthIssueLink({
    required this.petId,
    required this.issueName,
    required this.muted,
  });

  final String petId;
  final String issueName;
  final bool muted;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          l.relatesToHealthIssue,
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
            color: muted ? colorScheme.onSurfaceVariant : null,
          ),
        ),
        const SizedBox(height: 4),
        InkWell(
          key: const Key('care_item_health_issue_link'),
          onTap: muted ? null : () => context.push('/pet/$petId/health-issues'),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  issueName,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: muted
                        ? colorScheme.onSurfaceVariant
                        : colorScheme.primary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Icon(
                Icons.chevron_right,
                color: muted
                    ? colorScheme.onSurfaceVariant
                    : colorScheme.primary,
              ),
            ],
          ),
        ),
      ],
    );
  }
}
