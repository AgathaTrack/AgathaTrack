import 'package:flutter/material.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/router/shell_return_navigation.dart';
import '../../../../core/widgets/async_state/async_state.dart';
import '../../../../core/widgets/shell_plain_back_button.dart';
import '../../../../core/widgets/form/app_form_breakpoints.dart';
import '../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/core/providers/api_base_url_provider.dart';
import '../../../care_taxonomy/care_taxonomy.dart';
import '../../../../core/router/care_origin_add.dart';
import '../../../../core/router/care_origin_exit.dart';
import '../../../pet_profile/pet_profile.dart';
import '../../domain/entities/health_entry.dart';
import '../controllers/health_entry_form_controller.dart';
import '../controllers/health_entry_form_outcomes.dart';
import '../widgets/health_entry_form/health_entry_document_handler.dart';
import '../widgets/health_entry_form/health_entry_form_actions_bar.dart';
import '../widgets/health_entry_form/health_entry_form_screen_body.dart';
import '../widgets/health_issue_prompt/health_issue_linkage_flow.dart';

/// All pet event types on the add form (W18).
const kAllPetEventTypes = HealthEntryType.values;

/// Retired edit paths open the care itself, where each part has its own editor.
String? legacyPetEventEditRedirectForPath(String path) {
  final match =
      RegExp(
        r'^/pet/([^/]+)/(?:health|other)/edit/([^/]+)$',
      ).firstMatch(path) ??
      RegExp(r'^/pet/([^/]+)/events/([^/]+)/edit$').firstMatch(path);
  if (match == null) return null;
  return '/pet/${match.group(1)}/events/${match.group(2)}';
}

String? redirectLegacyPetEventEditPath(GoRouterState state) {
  final path = legacyPetEventEditRedirectForPath(state.uri.path);
  if (path == null || state.uri.query.isEmpty) return path;
  return '$path?${state.uri.query}';
}

/// Adds care or records it. Saved care is edited from its own screen.
class HealthEntryFormScreen extends ConsumerStatefulWidget {
  const HealthEntryFormScreen({
    super.key,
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
    try {
      final state = GoRouterState.of(context);
      if (isCareOriginAddRoute(state)) {
        ref.read(careOriginAbandonProvider)?.call(ref, state);
      }
    } catch (_) {}
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _params = HealthEntryFormParams(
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
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _controller.captureBaseline();
    });
  }

  HealthEntryFormController get _controller =>
      ref.read(healthEntryFormControllerProvider(_params).notifier);

  HealthEntryDocumentHandler get _documents => HealthEntryDocumentHandler(
    ref: ref,
    context: context,
    controller: _controller,
    entryId: null,
    isMounted: () => mounted,
  );

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final form = ref.watch(healthEntryFormControllerProvider(_params));
    final isPhone =
        AppFormBreakpoints.layoutForWidth(MediaQuery.sizeOf(context).width) ==
        AppFormLayoutSize.phone;
    final petId = widget.petId;
    final notAllowed =
        petId != null && !ref.watch(canManageCareItemsProvider(petId));
    final showForm = !form.isLoading && !notAllowed;

    Widget body;
    if (form.isLoading) {
      body = Center(child: LabelledProgress(label: l.loadingLabel));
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
          isLoading: _isSubmitting,
          onSave: _submit,
          onCancel: _leave,
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(
          form.isRecordMode ? l.recordHealthEntry : l.addHealthEntry2,
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        leading: ShellPlainBackButton(onPressed: _leave),
      ),
      body: body,
      bottomNavigationBar: isPhone && showForm
          ? HealthEntryFormStickyActionsBar(
              params: _params,
              isLoading: _isSubmitting,
              onSave: _submit,
              onCancel: _leave,
            )
          : null,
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
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(l.errorWithMessage('$error'))));
      case HealthEntrySubmitSuccess(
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
        _leave();
      case HealthEntrySubmitNeedsMarkCompleted():
        break;
    }
  }

  /// Back to the care surface this started from, the pet, or all care.
  void _leave() {
    final origin = ref.read(careOriginExitProvider);
    if (isCareOriginAddRoute(GoRouterState.of(context)) &&
        (origin?.call(context, ref) ?? false)) {
      return;
    }
    final petId = widget.petId;
    if (petId != null && petId.isNotEmpty) {
      goToPetDetail(context, petId);
    } else {
      context.go('/pc/events');
    }
  }
}
