import 'package:http/http.dart' as http;

import '../../../calendar/domain/entities/care_calendar.dart';
import '../../domain/entities/absence_care_plan.dart';
import '../../domain/entities/away_plan_readiness.dart';
import '../../domain/entities/care_period_coverage.dart';
import '../../domain/entities/carer_candidate.dart';
import '../../domain/entities/per_pet_away_plan_status.dart';
import '../../domain/entities/pet_planned_absence_row.dart';
import '../../domain/entities/planned_absence.dart';
import '../../domain/repositories/care_context_repository.dart';
import '../datasources/care_context_remote_datasource.dart';

class CareContextRepositoryImpl implements CareContextRepository {
  CareContextRepositoryImpl(this._remote);

  final CareContextRemoteDataSource _remote;

  @override
  Future<CareCalendarResult> getCareCalendar({
    required String petId,
    required String startsOn,
    required String endsOn,
    String view = 'month',
    http.Client? httpClient,
  }) {
    return _remote.fetchCareCalendar(
      petId: petId,
      startsOn: startsOn,
      endsOn: endsOn,
      view: view,
      client: httpClient,
    );
  }

  @override
  Future<CarePeriodCoverageResult> getCarePeriodCoverage({
    required String petId,
    required String startsOn,
    required String endsOn,
    String? plannedAbsenceId,
  }) {
    return _remote.fetchCarePeriodCoverage(
      petId: petId,
      startsOn: startsOn,
      endsOn: endsOn,
      plannedAbsenceId: plannedAbsenceId,
    );
  }

  @override
  Future<CreatePlannedAbsenceResult> createPlannedAbsence({
    required String startsOn,
    required String endsOn,
    required List<String> petIds,
    String? title,
  }) {
    return _remote.createPlannedAbsence(
      startsOn: startsOn,
      endsOn: endsOn,
      petIds: petIds,
      title: title,
    );
  }

  @override
  Future<List<PlannedAbsence>> listPlannedAbsences({String scope = 'all'}) {
    return _remote.listPlannedAbsences(scope: scope);
  }

  @override
  Future<PlannedAbsence> getPlannedAbsence(String absenceId) {
    return _remote.fetchPlannedAbsence(absenceId);
  }

  @override
  Future<PerPetAwayPlanStatus> getPerPetAwayPlanStatus({
    required String absenceId,
    required String petId,
  }) => _remote.fetchPerPetAwayPlanStatus(absenceId: absenceId, petId: petId);

  @override
  Future<AwayPlanReadiness> getAwayPlanReadiness(String absenceId) =>
      _remote.fetchAwayPlanReadiness(absenceId);

  @override
  Future<AbsenceCarePlan> getAbsenceCarePlan(String absenceId) =>
      _remote.fetchAbsenceCarePlan(absenceId);

  @override
  Future<PlannedAbsence> updateHandoverNote({
    required String absenceId,
    String? handoverNote,
  }) => _remote.updateHandoverNote(
    absenceId: absenceId,
    handoverNote: handoverNote,
  );

  @override
  Future<PlannedAbsence> updatePlannedAbsenceDetails({
    required String absenceId,
    required String startsOn,
    required String endsOn,
    String? title,
    String? handoverNote,
    bool confirmGuestAccessWiden = false,
  }) => _remote.updatePlannedAbsenceDetails(
    absenceId: absenceId,
    startsOn: startsOn,
    endsOn: endsOn,
    title: title,
    handoverNote: handoverNote,
    confirmGuestAccessWiden: confirmGuestAccessWiden,
  );

  @override
  Future<void> recordHandoverDownload(String absenceId) =>
      _remote.recordHandoverDownload(absenceId);

  @override
  Future<List<CarerCandidate>> getCarerCandidates(
    String petId, {
    String? plannedAbsenceId,
  }) => _remote.fetchCarerCandidates(petId, plannedAbsenceId: plannedAbsenceId);

  @override
  Future<void> patchPerPetAwayPlan({
    required String absenceId,
    required String petId,
    required Map<String, dynamic> body,
  }) => _remote.patchPerPetAwayPlan(
    absenceId: absenceId,
    petId: petId,
    body: body,
  );

  @override
  Future<Map<String, dynamic>> createAbsenceCarerInvite({
    required String absenceId,
    required String contactId,
    required List<String> petIds,
  }) => _remote.createAbsenceCarerInvite(
    absenceId: absenceId,
    contactId: contactId,
    petIds: petIds,
  );

  @override
  Future<PlannedAbsence> updatePetCarers({
    required String absenceId,
    required List<Map<String, dynamic>> petCarers,
  }) => _remote.updatePetCarers(absenceId: absenceId, petCarers: petCarers);

  @override
  Future<PlannedAbsence> cancelPlannedAbsence(String absenceId) =>
      _remote.cancelPlannedAbsence(absenceId);

  @override
  Future<Map<String, String>> getAbsenceResolutionNotes(String absenceId) =>
      _remote.fetchAbsenceResolutionNotes(absenceId);

  @override
  Future<PetPlannedAbsenceListResult> listPetPlannedAbsences(String petId) =>
      _remote.fetchPetPlannedAbsences(petId);

  @override
  Future<AddPetToAbsenceResult> addPetToPlannedAbsence({
    required String absenceId,
    required String petId,
    bool confirmGuestAccessWiden = false,
  }) => _remote.addPetToPlannedAbsence(
    absenceId: absenceId,
    petId: petId,
    confirmGuestAccessWiden: confirmGuestAccessWiden,
  );

  @override
  Future<RemovePetFromAbsenceResult> removePetFromPlannedAbsence({
    required String absenceId,
    required String petId,
    bool confirmDeleteAbsence = false,
  }) => _remote.removePetFromPlannedAbsence(
    absenceId: absenceId,
    petId: petId,
    confirmDeleteAbsence: confirmDeleteAbsence,
  );
}
