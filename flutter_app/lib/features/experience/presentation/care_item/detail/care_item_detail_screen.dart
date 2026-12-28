import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'package:pet_profile_app/core/utils/calendar_date.dart';
import 'package:pet_profile_app/core/widgets/async_state/async_state.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/core/experience/app_experience.dart';
import 'package:pet_profile_app/core/router/experience_shell_scaffold.dart';
import 'package:pet_profile_app/core/router/unsaved_draft.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_care/pet_care.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import '../care_item_history.dart';
import '../edit/delete_care.dart';
import '../edit/edit_schedule_editor.dart';
import 'care_item_detail_body_host.dart';
import 'care_item_menu.dart';

/// Care Item detail at `/pet/:petId/events/:entryId`.
class CareItemDetailScreen extends ConsumerWidget {
  const CareItemDetailScreen({
    super.key,
    required this.petId,
    required this.entryId,
  });

  final String petId;
  final String entryId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final experience = AppExperience.petCare;
    final petsAsync = ref.watch(allPetsIncludingOrgProvider);
    final entryAsync = ref.watch(
      petHealthEntryByIdProvider((petId: petId, entryId: entryId)),
    );
    final historyAsync = ref.watch(entryHistoryProvider(entryId));

    final routeTitle = l.careItemScreenTitle;
    final location = GoRouterState.of(context).uri.path;

    Widget routeShell({required Widget child, List<Widget>? actions}) {
      return ExperienceShellScaffold(
        experience: experience,
        currentLocation: location,
        screenTitle: routeTitle,
        contextualActions: actions ?? const [],
        child: child,
      );
    }

    return petsAsync.when(
      loading: () =>
          routeShell(child: const Center(child: CircularProgressIndicator())),
      error: (_, __) => routeShell(
        child: AsyncErrorState(
          title: l.loadErrorYourPets,
          onRetry: () => ref.invalidate(allPetsIncludingOrgProvider),
          retryKey: const Key('care_item_pets_load_retry'),
        ),
      ),
      data: (pets) {
        final pet = pets.where((p) => p.id == petId).firstOrNull;
        if (pet == null) {
          return routeShell(child: AsyncErrorState(title: l.petNotFound));
        }

        return entryAsync.when(
          loading: () => routeShell(
            child: const Center(child: CircularProgressIndicator()),
          ),
          error: (_, __) => routeShell(
            child: AsyncErrorState(
              title: l.loadErrorCareItem,
              onRetry: () => ref.invalidate(petHealthEntryByIdProvider),
              retryKey: const Key('care_item_entry_load_retry'),
            ),
          ),
          data: (entry) {
            if (entry == null) {
              return routeShell(child: AsyncErrorState(title: l.entryNotFound));
            }

            final isClosed = isHealthEntrySeriesClosed(entry);
            final careClosedReason = entry.careClosedReason;
            final openOccurrencesAsync = ref.watch(
              entryOccurrencesProvider(entryId),
            );
            final viewerRole = PetViewerRoleResolver.resolve(
              pet: pet,
              experience: experience,
            );
            final canManage = entry.permissions.canManage;
            final canCloseCare =
                !isClosed &&
                entry.permissions.canClose &&
                viewerRole == PetViewerRole.guardian;
            final startedOpenCount = entry.schedule != null
                ? partitionOpenOccurrences(entry.schedule!).started.length
                : 0;
            final establishmentsAsync = ref.watch(
              petCareEstablishmentsProvider(petId),
            );
            final allEntries =
                ref.watch(petHealthEntriesByIdProvider(petId)).valueOrNull ??
                const [];
            final isEstablished = establishmentsAsync.maybeWhen(
              data: (establishments) => establishedRhythmEntryIds(
                establishments,
                allEntries,
              ).contains(entry.id),
              orElse: () => false,
            );

            // One editor or draft at a time: an open one is closed first.
            Future<void> afterDraft(Future<void> Function() action) async {
              final free = await ref.read(unsavedDraftProvider).leave(context);
              if (free && context.mounted) await action();
            }

            void onSeeHistory() => showPetEventHistory(
              context,
              ref,
              petId: petId,
              entryId: entryId,
              muted: isClosed,
            );

            Future<void> onCloseCare() async {
              final choice = await showCloseCareConfirmDialog(
                context,
                startedOpenCount: startedOpenCount,
              );
              if (choice != CloseCareDialogResult.confirmClose ||
                  !context.mounted) {
                return;
              }
              await ref
                  .read(healthEntriesNotifierProvider.notifier)
                  .closeEvent(entryId);
              PetEventOccurrenceActions.invalidateOccurrenceData(ref, entryId);
              ref.invalidate(petHealthEntryByIdProvider);
            }

            Future<void> onPause() async {
              final fixed =
                  entry.schedule?.isFixedSchedule ??
                  entry.recurrenceAnchor == RecurrenceAnchor.fromDueDate;
              final asOf =
                  entry.schedule?.asOf.date ?? calendarDateOnly(DateTime.now());
              final ok = await showPostponeSheet(
                context,
                ref,
                entryId: entryId,
                isFixedSchedule: fixed,
                asOf: asOf,
                endDate: entry.repeatEndDate,
              );
              if (ok == true) {
                PetEventOccurrenceActions.invalidateOccurrenceData(
                  ref,
                  entryId,
                );
                ref.invalidate(petHealthEntryByIdProvider);
              }
            }

            Future<void> onResume() async {
              await ref.read(healthEntriesNotifierProvider.notifier).refresh();
              final freshEntry =
                  ref
                      .read(healthEntriesNotifierProvider)
                      .valueOrNull
                      ?.where((e) => e.id == entryId)
                      .firstOrNull ??
                  entry;
              if (!context.mounted) return;
              final asOf =
                  freshEntry.schedule?.asOf.date ??
                  calendarDateOnly(DateTime.now());
              final suggested = _resumeSuggestion(freshEntry, asOf);
              final ok = await showResumeDateSheet(
                context,
                ref,
                entryId: entryId,
                suggestedDate: suggested,
                asOf: asOf,
              );
              if (ok == true) {
                PetEventOccurrenceActions.invalidateOccurrenceData(
                  ref,
                  entryId,
                );
                ref.invalidate(petHealthEntryByIdProvider);
              }
            }

            Future<void> onPlanAnotherDate() async {
              final asOf =
                  entry.schedule?.asOf.date ?? calendarDateOnly(DateTime.now());
              final reserved =
                  openOccurrencesAsync.valueOrNull
                      ?.map((o) => o.scheduledDate)
                      .toList() ??
                  (entry.nextDueDate != null
                      ? [entry.nextDueDate!]
                      : <DateTime>[]);
              final added = await showPlanAnotherDateSheet(
                context,
                ref,
                entryId: entryId,
                asOf: asOf,
                reservedDates: reserved,
              );
              if (added == true) {
                PetEventOccurrenceActions.invalidateOccurrenceData(
                  ref,
                  entryId,
                );
                ref.invalidate(petHealthEntryByIdProvider);
              }
            }

            return routeShell(
              actions: [
                if (canManage && !isClosed)
                  CareItemMenu(
                    entry: entry,
                    isClosed: isClosed,
                    onPause: () => afterDraft(onPause),
                    onResume: () => afterDraft(onResume),
                    onPlanAnotherDate: () => afterDraft(onPlanAnotherDate),
                    onDelete: entry.permissions.canDelete
                        ? () =>
                              afterDraft(() => deleteCare(context, ref, entry))
                        : null,
                  ),
              ],
              child: CareItemDetailBodyHost(
                key: ValueKey(
                  '$entryId-${entry.isPaused}-$isClosed-${entry.isCompleted}',
                ),
                petId: petId,
                entry: entry,
                pet: pet,
                historyAsync: historyAsync,
                entryId: entryId,
                isClosed: isClosed,
                isEstablished: isEstablished,
                onSeeHistory: onSeeHistory,
                careClosedReason: careClosedReason,
                onCloseCare: canCloseCare
                    ? () => afterDraft(onCloseCare)
                    : null,
                onChangeEndDate: canManage && !isClosed
                    ? () => editCareSchedule(
                        context,
                        ref,
                        entry: entry,
                        petName: pet.name,
                        showMore: true,
                      )
                    : null,
              ),
            );
          },
        );
      },
    );
  }
}

/// The server's usual next date, or the last day of the care when that date
/// falls after it: resuming there keeps the care open.
DateTime _resumeSuggestion(HealthEntry entry, DateTime today) {
  final suggested = entry.schedule?.resumeDefaultDate ?? today;
  final end = entry.repeatEndDate;
  if (end == null || !suggested.isAfter(end) || end.isBefore(today)) {
    return suggested;
  }
  return end;
}
