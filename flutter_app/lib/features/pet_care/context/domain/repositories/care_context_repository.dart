import '../../../calendar/domain/entities/care_calendar.dart';
import '../entities/absence_care_plan.dart';
import '../entities/away_plan_readiness.dart';
import '../entities/care_period_coverage.dart';
import '../entities/carer_candidate.dart';
import '../entities/per_pet_away_plan_status.dart';
import '../entities/pet_planned_absence_row.dart';
import '../entities/planned_absence.dart';

import 'package:http/http.dart' as http;

abstract class CareContextRepository {
  Future<CareCalendarResult> getCareCalendar({
    required String petId,
    required String startsOn,
    required String endsOn,
    String view = 'month',
    http.Client? httpClient,
  });

  Future<CarePeriodCoverageResult> getCarePeriodCoverage({
    required String petId,
    required String startsOn,
    required String endsOn,
    String? plannedAbsenceId,
  });

  Future<CreatePlannedAbsenceResult> createPlannedAbsence({
    required String startsOn,
    required String endsOn,
    required List<String> petIds,
    String? title,
  });

  Future<List<PlannedAbsence>> listPlannedAbsences({String scope = 'all'});

  Future<PlannedAbsence> getPlannedAbsence(String absenceId);

  Future<PerPetAwayPlanStatus> getPerPetAwayPlanStatus({
    required String absenceId,
    required String petId,
  });

  Future<AwayPlanReadiness> getAwayPlanReadiness(String absenceId);

  Future<AbsenceCarePlan> getAbsenceCarePlan(String absenceId);

  Future<PlannedAbsence> updateHandoverNote({
    required String absenceId,
    String? handoverNote,
  });

  Future<PlannedAbsence> updatePlannedAbsenceDetails({
    required String absenceId,
    required String startsOn,
    required String endsOn,
    String? title,
    String? handoverNote,
    bool confirmGuestAccessWiden = false,
  });

  Future<void> recordHandoverDownload(String absenceId);

  Future<List<CarerCandidate>> getCarerCandidates(
    String petId, {
    String? plannedAbsenceId,
  });

  Future<void> patchPerPetAwayPlan({
    required String absenceId,
    required String petId,
    required Map<String, dynamic> body,
  });

  /// AP-18: explicit [petIds] (current pet plus any chosen siblings).
  Future<Map<String, dynamic>> createAbsenceCarerInvite({
    required String absenceId,
    required String contactId,
    required List<String> petIds,
  });

  Future<PlannedAbsence> updatePetCarers({
    required String absenceId,
    required List<Map<String, dynamic>> petCarers,
  });

  /// Cancels (soft-deletes) the whole absence plan via the existing
  /// `POST /api/planned-absences/:id/cancel` endpoint. There is no hard
  /// delete — this is what the edit screen's "Delete" action calls.
  Future<PlannedAbsence> cancelPlannedAbsence(String absenceId);

  Future<Map<String, String>> getAbsenceResolutionNotes(String absenceId);

  Future<PetPlannedAbsenceListResult> listPetPlannedAbsences(String petId);

  Future<AddPetToAbsenceResult> addPetToPlannedAbsence({
    required String absenceId,
    required String petId,
    bool confirmGuestAccessWiden = false,
  });

  Future<RemovePetFromAbsenceResult> removePetFromPlannedAbsence({
    required String absenceId,
    required String petId,
    bool confirmDeleteAbsence = false,
  });
}
