import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/features/auth/auth.dart';
import '../../../../../core/providers/api_base_url_provider.dart';
import '../../data/datasources/care_context_remote_datasource.dart';
import '../../data/repositories/care_context_repository_impl.dart';
import '../away_planning_dashboard_tile_state.dart';
import '../../domain/entities/absence_care_plan.dart';
import '../../domain/entities/away_plan_readiness.dart';
import '../../domain/entities/care_period_coverage.dart';
import '../../domain/entities/carer_candidate.dart';
import '../../domain/entities/per_pet_away_plan_status.dart';
import '../../domain/entities/pet_planned_absence_row.dart';
import '../../domain/entities/planned_absence.dart';
import '../../domain/repositories/care_context_repository.dart';

final careContextRemoteDataSourceProvider =
    Provider<CareContextRemoteDataSource>((ref) {
      final baseUrl = ref.watch(apiBaseUrlProvider);
      return CareContextRemoteDataSource(
        baseUrl: baseUrl,
        client: ref.watch(authHttpClientProvider),
      );
    });

/// Waits until persisted-session bootstrap finishes so deep-linked screens do not
/// fire authenticated API calls before the access token is available.
final _careContextAuthBootstrapProvider = FutureProvider<void>((ref) async {
  while (ref.read(authProvider).isLoading) {
    await Future<void>.delayed(const Duration(milliseconds: 16));
  }
});

Future<void> _ensureCareContextAuthReady(Ref ref) async {
  final auth = ref.watch(authProvider);
  if (auth.isLoading) {
    await ref.watch(_careContextAuthBootstrapProvider.future);
  }
  if (ref.read(authProvider).accessToken == null) {
    throw StateError('Care context requires a signed-in session');
  }
}

/// Shared session-bootstrap gate for care-context HTTP (calendar, away hub, etc.).
Future<void> ensureCareContextAuthReady(Ref ref) =>
    _ensureCareContextAuthReady(ref);

final careContextRepositoryProvider = Provider<CareContextRepository>(
  (ref) =>
      CareContextRepositoryImpl(ref.watch(careContextRemoteDataSourceProvider)),
);

typedef CarePeriodPreviewKey = ({
  String petId,
  String startsOn,
  String endsOn,
  String? plannedAbsenceId,
});

final carePeriodCoverageProvider =
    FutureProvider.family<CarePeriodCoverageResult, CarePeriodPreviewKey>((
      ref,
      key,
    ) async {
      return ref
          .read(careContextRepositoryProvider)
          .getCarePeriodCoverage(
            petId: key.petId,
            startsOn: key.startsOn,
            endsOn: key.endsOn,
            plannedAbsenceId: key.plannedAbsenceId,
          );
    });

/// Session failures propagate as errors (not an empty list) so the Away hub shows
/// its error state instead of an honest-looking empty state.
final plannedAbsencesListProvider = FutureProvider<List<PlannedAbsence>>((
  ref,
) async {
  await _ensureCareContextAuthReady(ref);
  return ref.read(careContextRepositoryProvider).listPlannedAbsences();
});

final petPlannedAbsencesProvider =
    FutureProvider.family<PetPlannedAbsenceListResult, String>((
      ref,
      petId,
    ) async {
      return ref
          .read(careContextRepositoryProvider)
          .listPetPlannedAbsences(petId);
    });

final plannedAbsenceDetailProvider =
    FutureProvider.family<PlannedAbsence, String>((ref, absenceId) async {
      await _ensureCareContextAuthReady(ref);
      return ref
          .read(careContextRepositoryProvider)
          .getPlannedAbsence(absenceId);
    });

typedef PerPetAwayPlanStatusKey = ({String absenceId, String petId});

final perPetAwayPlanStatusProvider =
    FutureProvider.family<PerPetAwayPlanStatus, PerPetAwayPlanStatusKey>((
      ref,
      key,
    ) async {
      return ref
          .read(careContextRepositoryProvider)
          .getPerPetAwayPlanStatus(absenceId: key.absenceId, petId: key.petId);
    });

final awayPlanReadinessProvider =
    FutureProvider.family<AwayPlanReadiness, String>((ref, absenceId) async {
      return ref
          .read(careContextRepositoryProvider)
          .getAwayPlanReadiness(absenceId);
    });

final absenceCarePlanProvider = FutureProvider.family<AbsenceCarePlan, String>((
  ref,
  absenceId,
) async {
  return ref.read(careContextRepositoryProvider).getAbsenceCarePlan(absenceId);
});

class DismissedPlannerSuggestionsNotifier extends StateNotifier<Set<String>> {
  DismissedPlannerSuggestionsNotifier() : super({});

  void dismiss(String key) {
    state = {...state, key};
  }
}

final dismissedPlannerSuggestionsProvider =
    StateNotifierProvider.family<
      DismissedPlannerSuggestionsNotifier,
      Set<String>,
      String
    >((ref, absenceId) {
      return DismissedPlannerSuggestionsNotifier();
    });

final carerCandidatesProvider = FutureProvider.autoDispose
    .family<List<CarerCandidate>, String>((ref, petId) async {
      return ref.read(careContextRepositoryProvider).getCarerCandidates(petId);
    });

final awayPlanningDashboardTileProvider =
    FutureProvider<AwayPlanningDashboardTileState>((ref) async {
      try {
        await _ensureCareContextAuthReady(ref);
      } on StateError {
        return AwayPlanningDashboardTileState.prompt;
      }
      try {
        final absences = await ref
            .read(careContextRepositoryProvider)
            .listPlannedAbsences(scope: 'upcoming');
        if (absences.isEmpty) return AwayPlanningDashboardTileState.prompt;
        final upcoming = absences.first;
        try {
          final readiness = await ref
              .read(careContextRepositoryProvider)
              .getAwayPlanReadiness(upcoming.id);
          return AwayPlanningDashboardTileState.stateful(
            absence: upcoming,
            tileCopy: readiness.tileCopy,
          );
        } catch (_) {
          return AwayPlanningDashboardTileState.prompt;
        }
      } catch (_) {
        return AwayPlanningDashboardTileState.prompt;
      }
    });
