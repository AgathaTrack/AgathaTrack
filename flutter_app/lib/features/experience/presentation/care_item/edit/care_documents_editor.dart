import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import 'package:pet_profile_app/core/providers/api_base_url_provider.dart';
import 'package:pet_profile_app/core/router/unsaved_draft.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'care_editor_frame.dart';
import 'editor_load_state.dart';

/// Opens the documents of [entry]. Each file is added or removed at once, so
/// there is nothing to save here (CARE-ITEM-R-033).
Future<void> manageCareDocuments(
  BuildContext context,
  WidgetRef ref, {
  required HealthEntry entry,
  required String petName,
}) async {
  if (!await ref.read(unsavedDraftProvider).leave(context)) return;
  if (!context.mounted) return;
  await showCareEditor<void>(
    context,
    builder: (_) => _DocumentsEditor(
      entryId: entry.id,
      itemContext: '${entry.name} · $petName',
    ),
  );
  if (context.mounted) {
    ref.read(careScheduleControllerProvider).refreshEntryDocuments(entry.id);
  }
}

class _DocumentsEditor extends ConsumerStatefulWidget {
  const _DocumentsEditor({required this.entryId, required this.itemContext});

  final String entryId;
  final String itemContext;

  @override
  ConsumerState<_DocumentsEditor> createState() => _DocumentsEditorState();
}

class _DocumentsEditorState extends ConsumerState<_DocumentsEditor> {
  late final _params = HealthEntryFormParams(entryId: widget.entryId);
  bool _loaded = false;
  bool _failed = false;

  HealthEntryFormController get _form =>
      ref.read(healthEntryFormControllerProvider(_params).notifier);

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    setState(() => _failed = false);
    try {
      final found = await _form.loadEntry(widget.entryId);
      if (!mounted) return;
      if (found) await _form.loadPhotos();
      if (mounted) {
        setState(() {
          _loaded = found;
          _failed = !found;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final form = ref.watch(healthEntryFormControllerProvider(_params));
    final documents = HealthEntryDocumentHandler(
      ref: ref,
      context: context,
      controller: _form,
      entryId: widget.entryId,
      isMounted: () => mounted,
    );

    return CareEditorFrame.viewer(
      identifier: 'care_documents_editor',
      title: l.careManageDocuments,
      itemContext: widget.itemContext,
      busy: form.isUploadingPhoto,
      children: [
        if (!_loaded)
          EditorLoadState(failed: _failed, onRetry: _load)
        else
          HealthEntryPhotosSection(
            photos: form.photos,
            pendingPhotos: const [],
            isUploading: form.isUploadingPhoto,
            baseUrl: ref.watch(apiBaseUrlProvider),
            onPickCamera: () => documents.pickPhoto(ImageSource.camera),
            onPickGallery: documents.pickDocument,
            onDelete: documents.deletePhoto,
            onRemovePending: (_) {},
          ),
      ],
    );
  }
}
