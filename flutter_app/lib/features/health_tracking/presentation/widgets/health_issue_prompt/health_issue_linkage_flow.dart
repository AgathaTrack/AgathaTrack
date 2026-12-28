import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:uuid/uuid.dart';

import '../../../../../core/utils/calendar_date.dart';
import '../../../../../l10n/app_localizations.dart';
import '../../../../care_taxonomy/care_taxonomy.dart';
import '../../../../pet_profile/pet_profile.dart';
import '../../../domain/entities/health_entry.dart';
import '../../../domain/entities/health_issue.dart';
import '../../controllers/care_schedule_controller.dart';
import '../../providers/health_issue_providers.dart';
import '../care_schedule_command_feedback.dart';
import 'health_issue_linkage_prompt.dart';
import 'health_issue_prompt_eligibility.dart';

/// Orchestrates vet health-issue prompts and linkage after save/completion.
class HealthIssueLinkageFlow {
  const HealthIssueLinkageFlow._();

  static Future<void> maybePromptAfterUnplannedVetSave(
    BuildContext context,
    WidgetRef ref, {
    required String petId,
    required String entryId,
    required CareSetting careSetting,
    required CarePlanningMode carePlanning,
    String? healthIssueId,
  }) async {
    if (!shouldPromptUnplannedVetSave(
      careSetting: careSetting,
      carePlanning: carePlanning,
      healthIssueId: healthIssueId,
    )) {
      return;
    }

    await _runPrompt(
      context,
      ref,
      petId: petId,
      entryId: entryId,
      prompt: showUnplannedVetHealthIssuePrompt,
    );
  }

  static Future<void> maybePromptAfterPlannedVetCompletion(
    BuildContext context,
    WidgetRef ref, {
    required String petId,
    required String entryId,
    String? careSettingWire,
    String? carePlanningWire,
    String? healthIssueId,
    String? careFamily,
    bool entryClassificationComplete = false,
  }) async {
    var setting = CareSettingWire.fromWire(careSettingWire);
    var planning = CarePlanningModeWire.fromWire(carePlanningWire);
    var linkedIssueId = healthIssueId;

    if (!entryClassificationComplete) {
      try {
        final entry = await ref
            .read(careScheduleControllerProvider)
            .getEntry(entryId);
        if (entry == null) return;
        setting = entry.careSetting;
        planning = entry.carePlanning;
        linkedIssueId = entry.healthIssueId;
        careFamily ??= entry.careFamily?.wireValue;
      } catch (_) {
        return;
      }
    }

    if (!shouldPromptPlannedVetCompletion(
      careSetting: setting ?? CareSetting.other,
      carePlanning: planning ?? CarePlanningMode.planned,
      healthIssueId: linkedIssueId,
    )) {
      return;
    }

    final familyQuery = careFamily == null || careFamily.isEmpty
        ? ''
        : '?family=$careFamily';

    await _runPrompt(
      context,
      ref,
      petId: petId,
      entryId: entryId,
      prompt: (context) => showPlannedVetCompletionHealthIssuePrompt(
        context,
        offerNextVisit: ref.read(canManageCareItemsProvider(petId)),
      ),
      onPlanNextVisit: () {
        if (!context.mounted) return;
        context.push('/pet/$petId/care/add$familyQuery');
      },
    );
  }

  /// Convenience when a full [HealthEntry] is already loaded.
  static Future<void> maybePromptAfterPlannedVetCompletionForEntry(
    BuildContext context,
    WidgetRef ref,
    HealthEntry entry,
  ) {
    return maybePromptAfterPlannedVetCompletion(
      context,
      ref,
      petId: entry.petId,
      entryId: entry.id,
      careSettingWire: entry.careSetting?.wireValue,
      carePlanningWire: entry.carePlanning?.wireValue,
      healthIssueId: entry.healthIssueId,
      careFamily: entry.careFamily?.wireValue,
    );
  }

  static Future<void> _runPrompt(
    BuildContext context,
    WidgetRef ref, {
    required String petId,
    required String entryId,
    required Future<VetHealthIssuePromptChoice?> Function(BuildContext) prompt,
    VoidCallback? onPlanNextVisit,
  }) async {
    final choice = await prompt(context);
    if (!context.mounted || choice == null) return;

    switch (choice) {
      case VetHealthIssuePromptChoice.dismiss:
        return;
      case VetHealthIssuePromptChoice.planNextVisit:
        onPlanNextVisit?.call();
        return;
      case VetHealthIssuePromptChoice.linkExisting:
        await _linkExistingIssue(context, ref, petId: petId, entryId: entryId);
      case VetHealthIssuePromptChoice.addNew:
        await _addNewIssue(context, ref, petId: petId, entryId: entryId);
    }
  }

  static Future<void> _linkExistingIssue(
    BuildContext context,
    WidgetRef ref, {
    required String petId,
    required String entryId,
  }) async {
    final l = AppLocalizations.of(context)!;
    final issues = await ref.read(petHealthIssuesProvider(petId).future);
    if (!context.mounted) return;

    if (issues.isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l.createHealthIssuesHint)));
      return;
    }

    final picked = await showHealthIssuePickerSheet(context, issues);
    if (!context.mounted || picked == null) return;

    try {
      final outcome = await ref
          .read(careScheduleControllerProvider)
          .linkHealthIssue(petId, picked.id, entryId);
      if (!context.mounted) return;
      showCareScheduleCommandSnackBar(
        context,
        outcome: outcome,
        successMessage: l.healthIssueLinked,
        failureMessage: l.healthIssueLinkFailed,
      );
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l.healthIssueLinkFailed)));
    }
  }

  static Future<void> _addNewIssue(
    BuildContext context,
    WidgetRef ref, {
    required String petId,
    required String entryId,
  }) async {
    final l = AppLocalizations.of(context)!;
    final draft = await showAddHealthIssueFromVetPrompt(context);
    if (!context.mounted || draft == null) return;

    try {
      final issue = HealthIssue(
        id: const Uuid().v4(),
        petId: petId,
        title: draft.title,
        description: draft.description,
        startDate: calendarDateOnly(DateTime.now()),
      );
      final outcome = await ref
          .read(careScheduleControllerProvider)
          .createAndLinkHealthIssue(petId, issue, entryId);
      if (!context.mounted) return;
      showCareScheduleCommandSnackBar(
        context,
        outcome: outcome,
        successMessage: l.healthIssueLinked,
        failureMessage: l.healthIssueLinkFailed,
      );
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l.healthIssueLinkFailed)));
    }
  }
}
