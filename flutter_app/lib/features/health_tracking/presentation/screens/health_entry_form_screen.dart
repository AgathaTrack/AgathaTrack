import 'package:flutter/material.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/router/shell_return_navigation.dart';
import '../../../../core/widgets/async_state/async_state.dart';
import '../../../../core/widgets/app_logo_title.dart';
import '../../../../core/widgets/shell_plain_back_button.dart';
import '../../../../core/widgets/form/app_form_breakpoints.dart';
import '../../../../core/widgets/form/app_form_discard_dialog.dart';
import '../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/core/providers/api_base_url_provider.dart';
import '../../../care_taxonomy/care_taxonomy.dart';
import '../../../../core/router/care_origin_add.dart';
import '../../../../core/router/care_origin_exit.dart';
import '../../../pet_profile/pet_profile.dart';
import '../../domain/entities/health_entry.dart';
import '../../domain/health_remote_exception.dart';
import '../controllers/health_entry_form_controller.dart';
import '../controllers/health_entry_form_outcomes.dart';
import '../providers/health_providers.dart';
import '../widgets/health_entry_form/health_entry_document_handler.dart';
import '../widgets/health_entry_form/health_entry_form_actions_bar.dart';
import '../widgets/health_entry_form/health_entry_form_screen_body.dart';
import '../widgets/health_issue_prompt/health_issue_linkage_flow.dart';

/// All pet event types on the unified edit form (W18).
const kAllPetEventTypes = HealthEntryType.values;

/// Redirects legacy `/pet/:petId/health/edit/:id` and `/other/edit/:id` paths.
String? legacyPetEventEditRedirectForPath(String path) {
  final healthMatch = RegExp(
    r'^/pet/([^/]+)/health/edit/([^/]+)$',
  ).firstMatch(path);
  if (healthMatch != null) {
    return '/pet/${healthMatch.group(1)}/events/${healthMatch.group(2)}/edit';
  }
  final otherMatch = RegExp(
    r'^/pet/([^/]+)/other/edit/([^/]+)$',
  ).firstMatch(path);
  if (otherMatch != null) {
    return '/pet/${otherMatch.group(1)}/events/${otherMatch.group(2)}/edit';
  }
  return null;
}

String? redirectLegacyPetEventEditPath(GoRouterState state) =>
    legacyPetEventEditRedirectForPath(state.uri.path);

class HealthEntryFormScreen extends ConsumerStatefulWidget {
  const HealthEntryFormScreen({
    super.key,
    this.entryId,
    this.petId,
    this.initialType,
    this.allowedTypes,
    this.initialPlanningMode,
    this.initialCareFamily,
    this.initialRoutineName,
    this.initialFrequencyWire,
    this.initialFrequencyInterval,
    this.careRecommendationId,
  });

  final String? entryId;
  final String? petId;
  final HealthEntryType? initialType;

  /// When set, restricts the type dropdown (e.g. pet profile health events).
  final List<HealthEntryType>? allowedTypes;

  /// Initial planning mode for add flows (`planned` default, `unplanned` for record).
  final CarePlanningMode? initialPlanningMode;

  /// Preselects a care family on add (e.g. weight hub → weigh-in routine).
  final CareFamily? initialCareFamily;

  final String? initialRoutineName;
  final String? initialFrequencyWire;
  final int? initialFrequencyInterval;
  final String? careRecommendationId;

  @override
  ConsumerState<HealthEntryFormScreen> createState() =>
      _HealthEntryFormScreenState();
}

class _HealthEntryFormScreenState extends ConsumerState<HealthEntryFormScreen> {
  final _formKey = GlobalKey<FormState>();
  late final HealthEntryFormParams _params;
  bool _isSubmitting = false;

  @override
  void dispose() {
    if (widget.entryId == null) {
      try {
        final state = GoRouterState.of(context);
        if (isCareOriginAddRoute(state)) {
          ref.read(careOriginAbandonProvider)?.call(ref, state);
        }
      } catch (_) {}
    }
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _params = HealthEntryFormParams(
      entryId: widget.entryId,
      petId: widget.petId,
      initialType: widget.initialType,
      allowedTypes: widget.allowedTypes,
      initialPlanningMode: widget.initialPlanningMode,
      initialCareFamily: widget.initialCareFamily,
      initialRoutineName: widget.initialRoutineName,
      initialFrequencyWire: widget.initialFrequencyWire,
      initialFrequencyInterval: widget.initialFrequencyInterval,
      careRecommendationId: widget.careRecommendationId,
    );
    if (widget.entryId != null) {
      Future.microtask(() async {
        final loaded = await _controller.loadEntry(widget.entryId!);
        if (loaded && mounted) {
          await _controller.loadPhotos();
        }
      });
    } else {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _controller.captureBaseline();
      });
    }
  }

  HealthEntryFormController get _controller =>
      ref.read(healthEntryFormControllerProvider(_params).notifier);

  HealthEntryDocumentHandler get _documents => HealthEntryDocumentHandler(
    ref: ref,
    context: context,
    controller: _controller,
    entryId: widget.entryId,
    isMounted: () => mounted,
  );

  Future<bool> _confirmDiscard() async {
    if (!_controller.isDirty || !mounted) return true;
    return confirmDiscardFormChanges(context);
  }

  Future<void> _handleBack() async {
    final form = ref.read(healthEntryFormControllerProvider(_params));
    if (!form.isEdit || !_controller.isDirty) {
      _navigateBack(context, form.isEdit);
      return;
    }
    if (await _confirmDiscard() && mounted) {
      _navigateBack(context, form.isEdit);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final form = ref.watch(healthEntryFormControllerProvider(_params));
    final isPhone =
        AppFormBreakpoints.layoutForWidth(MediaQuery.sizeOf(context).width) ==
        AppFormLayoutSize.phone;
    final saveBlocked = !form.canSubmitEdit;
    final managedPetId = form.isEdit
        ? form.selectedPetIds.firstOrNull
        : widget.petId;
    final notAllowed =
        managedPetId != null &&
        !ref.watch(canManageCareItemsProvider(managedPetId));
    final showForm =
        !form.isLoading &&
        !form.editLoadFailed &&
        !form.editNotFound &&
        !notAllowed;

    Widget body;
    if (form.isLoading) {
      body = Center(child: LabelledProgress(label: l.loadingLabel));
    } else if (form.editNotFound) {
      body = AsyncErrorState(title: l.entryNotFound);
    } else if (form.editLoadFailed) {
      body = AsyncErrorState(
        title: l.loadErrorCareItem,
        onRetry: () => _controller.loadEntry(widget.entryId!),
        retryKey: const Key('health_entry_edit_load_retry'),
      );
    } else if (notAllowed) {
      body = AsyncErrorState(
        key: const Key('health_entry_not_allowed'),
        title: l.careItemManageNotAllowed,
      );
    } else {
      body = HealthEntryFormScreenBody(
        formKey: _formKey,
        params: _params,
        documents: _documents,
        baseUrl: ref.watch(apiBaseUrlProvider),
        actionsBar: HealthEntryFormActionsBar(
          params: _params,
          isLoading: _isSubmitting || saveBlocked,
          onSave: _submit,
          onCancel: _handleBack,
        ),
        onDelete: form.canDelete ? _confirmDelete : null,
      );
    }

    return PopScope(
      canPop: !form.isEdit || !_controller.isDirty,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        if (await _confirmDiscard() && context.mounted) {
          _navigateBack(context, form.isEdit);
        }
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(
            form.isEdit
                ? l.editEntry
                : (form.isRecordMode ? l.recordHealthEntry : l.addHealthEntry2),
            style: theme.textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
          leading: ShellPlainBackButton(onPressed: _handleBack),
        ),
        body: body,
        bottomNavigationBar: isPhone && showForm
            ? HealthEntryFormStickyActionsBar(
                params: _params,
                isLoading: _isSubmitting || saveBlocked,
                onSave: _submit,
                onCancel: _handleBack,
              )
            : null,
      ),
    );
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isSubmitting = true);
    var outcome = await _controller.submit();
    if (!mounted) {
      return;
    }
    setState(() => _isSubmitting = false);

    if (outcome is HealthEntrySubmitNeedsMarkCompleted) {
      final prompt = outcome.prompt;
      final l = AppLocalizations.of(context)!;
      final result = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(l.markAsCompletedTitle),
          content: Text(
            prompt.isPast ? l.markCompletedPast : l.markCompletedToday,
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(l.keepActive),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(l.markCompletedAction),
            ),
          ],
        ),
      );
      if (result == null) return;
      setState(() => _isSubmitting = true);
      outcome = await _controller.submit(
        markCompleted: result,
        skipMarkCompletedCheck: true,
      );
      if (!mounted) return;
      setState(() => _isSubmitting = false);
    }

    final l = AppLocalizations.of(context)!;
    switch (outcome) {
      case HealthEntrySubmitValidationFailed(:final reason):
        if (reason == HealthEntrySubmitValidation.careFamilyRequired) {
          _controller.markCareFamilyValidationAttempted();
        }
        _formKey.currentState!.validate();
      case HealthEntrySubmitDocumentError():
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.documentAddFailed)));
      case HealthEntrySubmitError(:final error):
        await _showSubmitError(error);
      case HealthEntrySubmitSuccess(
        :final isEdit,
        :final petIds,
        :final entryIds,
        :final careSetting,
        :final carePlanning,
        :final linkedHealthIssueId,
        :final careSuggestionRoutineName,
      ):
        final count = petIds.length;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              careSuggestionRoutineName != null
                  ? l.careSuggestionRhythmAdded(careSuggestionRoutineName)
                  : isEdit
                  ? l.entryUpdated
                  : count > 1
                  ? l.entriesCreated(count)
                  : l.entryCreated,
            ),
          ),
        );
        if (petIds.length == 1 && entryIds.length == 1) {
          await HealthIssueLinkageFlow.maybePromptAfterUnplannedVetSave(
            context,
            ref,
            petId: petIds.first,
            entryId: entryIds.first,
            careSetting: careSetting,
            carePlanning: carePlanning,
            healthIssueId: linkedHealthIssueId,
          );
          if (!mounted) return;
        }
        if (isEdit &&
            widget.entryId != null &&
            widget.petId != null &&
            widget.petId!.isNotEmpty) {
          returnToPetEventView(
            context,
            petId: widget.petId!,
            entryId: widget.entryId!,
          );
        } else if (_tryCareOriginExit(context)) {
          return;
        } else if (widget.petId != null && widget.petId!.isNotEmpty) {
          goToPetDetail(context, widget.petId!);
        } else {
          context.go('/pc/events');
        }
      case HealthEntrySubmitNeedsMarkCompleted():
        break;
    }
  }

  /// Refusals keep the draft and say why; a stale draft offers a reload.
  Future<void> _showSubmitError(Object error) async {
    final l = AppLocalizations.of(context)!;
    final code = error is HealthRemoteException ? error.code : null;
    if (code == 'care_item_changed' || code == 'version_required') {
      final reload = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          key: const Key('health_entry_changed_dialog'),
          title: Text(l.careChangedElsewhereTitle),
          content: Text(l.careChangedElsewhereBody),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: Text(l.careKeepEditing),
            ),
            FilledButton(
              key: const Key('health_entry_changed_reload'),
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text(l.careReload),
            ),
          ],
        ),
      );
      if (reload == true && mounted) {
        await _controller.loadEntry(widget.entryId!);
      }
      return;
    }
    final message = switch (code) {
      'closure_owner_only' => l.careClosesOwnerOnly,
      'closure_confirmation_required' => l.careClosesFormError,
      _ => l.errorWithMessage('$error'),
    };
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  bool _tryCareOriginExit(BuildContext context) {
    if (!isCareOriginAddRoute(
      GoRouterState.of(context),
      entryId: widget.entryId,
    )) {
      return false;
    }
    final handler = ref.read(careOriginExitProvider);
    return handler?.call(context, ref) ?? false;
  }

  void _navigateBack(BuildContext context, bool isEdit) {
    if (isEdit &&
        widget.entryId != null &&
        widget.petId != null &&
        widget.petId!.isNotEmpty) {
      returnToPetEventView(
        context,
        petId: widget.petId!,
        entryId: widget.entryId!,
      );
    } else if (_tryCareOriginExit(context)) {
      return;
    } else if (widget.petId != null && widget.petId!.isNotEmpty) {
      goToPetDetail(context, widget.petId!);
    } else {
      context.go('/pc/events');
    }
  }

  Future<void> _confirmDelete() async {
    if (widget.entryId == null) return;
    final form = ref.read(healthEntryFormControllerProvider(_params));
    final l = AppLocalizations.of(context)!;
    final isRecurring = form.frequency != HealthFrequency.once;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.deleteEntry),
        content: Text(
          isRecurring
              ? l.deleteRecurringEntryNamedConfirm(form.name)
              : l.deleteEntryNamedConfirm(form.name),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(AppLocalizations.of(context)!.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
            ),
            child: Text(AppLocalizations.of(context)!.delete),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await ref
          .read(healthEntriesNotifierProvider.notifier)
          .delete(widget.entryId!);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(AppLocalizations.of(context)!.entryDeleted)),
        );
        if (widget.petId != null && widget.petId!.isNotEmpty) {
          goToPetDetail(context, widget.petId!);
        } else {
          context.go('/pc/events');
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(AppLocalizations.of(context)!.failedToDelete('$e')),
          ),
        );
      }
    }
  }
}
