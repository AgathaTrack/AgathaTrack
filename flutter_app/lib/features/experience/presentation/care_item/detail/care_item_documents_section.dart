import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_care/pet_care.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';

import '../edit/care_documents_editor.dart';
import '../edit/care_edit_button.dart';

/// Care-item documents on the detail view — own module above History
/// (D-CIE-041). Without files it is shown only to people who can add one.
class CareItemDocumentsSection extends ConsumerWidget {
  const CareItemDocumentsSection({
    super.key,
    required this.entry,
    required this.petName,
    required this.muted,
    required this.canEdit,
  });

  final HealthEntry entry;
  final String petName;
  final bool muted;
  final bool canEdit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final empty = ref
        .watch(healthEntryPhotosProvider(entry.id))
        .maybeWhen(data: (photos) => photos.isEmpty, orElse: () => false);
    if (empty && !canEdit) return const SizedBox.shrink();

    return CareItemModule(
      key: const Key('care_item_documents_module'),
      semanticLabel: l.careItemDocumentsTitle,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          CareItemSectionHeader(
            title: l.careItemDocumentsTitle,
            icon: Icons.description_outlined,
            trailing: canEdit
                ? CareEditButton(
                    identifier: 'care_manage_documents',
                    label: empty ? l.addPhoto : l.careManageDocuments,
                    icon: empty ? Icons.add : Icons.edit_outlined,
                    onPressed: () => manageCareDocuments(
                      context,
                      ref,
                      entry: entry,
                      petName: petName,
                    ),
                  )
                : null,
          ),
          if (!empty) ...[
            const SizedBox(height: 12),
            PetEventDocumentsStrip(
              entryId: entry.id,
              muted: muted,
              showHeading: false,
            ),
          ],
        ],
      ),
    );
  }
}
