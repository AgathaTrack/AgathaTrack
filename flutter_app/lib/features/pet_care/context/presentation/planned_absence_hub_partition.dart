import '../domain/entities/planned_absence.dart';
import 'planned_absence_date_rules.dart';

class PlannedAbsenceHubOwnershipGroups {
  const PlannedAbsenceHubOwnershipGroups({
    required this.yourAbsences,
    required this.otherPeoplesAbsences,
  });

  final List<PlannedAbsence> yourAbsences;
  final List<PlannedAbsence> otherPeoplesAbsences;

  bool get isEmpty => yourAbsences.isEmpty && otherPeoplesAbsences.isEmpty;
}

class PlannedAbsenceHubTimeline {
  const PlannedAbsenceHubTimeline({
    required this.inProgress,
    required this.upcoming,
    required this.past,
  });

  final List<PlannedAbsence> inProgress;
  final List<PlannedAbsence> upcoming;
  final List<PlannedAbsence> past;

  bool get isEmpty => inProgress.isEmpty && upcoming.isEmpty && past.isEmpty;
}

class PlannedAbsenceHubPartition {
  const PlannedAbsenceHubPartition._();
  static const cancelledStatus = 'cancelled';

  static PlannedAbsenceHubTimeline partitionTimeline(
    List<PlannedAbsence> absences, {
    DateTime? today,
  }) {
    final todayIso = PlannedAbsenceDateRules.startsOnWire(
      today ?? PlannedAbsenceDateRules.todayCalendar(),
    );
    if (todayIso == null) {
      return const PlannedAbsenceHubTimeline(
        inProgress: [],
        upcoming: [],
        past: [],
      );
    }
    final inProgress = <PlannedAbsence>[];
    final upcoming = <PlannedAbsence>[];
    final past = <PlannedAbsence>[];
    for (final absence in absences) {
      if (absence.status == cancelledStatus) continue;
      if (_isInProgress(absence, todayIso)) {
        inProgress.add(absence);
      } else if (absence.startsOn.compareTo(todayIso) > 0) {
        upcoming.add(absence);
      } else if (absence.endsOn.compareTo(todayIso) < 0) {
        past.add(absence);
      } else {
        inProgress.add(absence);
      }
    }
    inProgress.sort((a, b) => a.endsOn.compareTo(b.endsOn));
    upcoming.sort((a, b) => a.startsOn.compareTo(b.startsOn));
    past.sort((a, b) => b.startsOn.compareTo(a.startsOn));
    return PlannedAbsenceHubTimeline(
      inProgress: inProgress,
      upcoming: upcoming,
      past: past,
    );
  }

  static bool _isInProgress(PlannedAbsence absence, String todayIso) =>
      absence.startsOn.compareTo(todayIso) <= 0 &&
      absence.endsOn.compareTo(todayIso) >= 0;

  static ({List<PlannedAbsence> upcoming, List<PlannedAbsence> past}) partition(
    List<PlannedAbsence> absences, {
    DateTime? today,
  }) {
    final timeline = partitionTimeline(absences, today: today);
    return (
      upcoming: [...timeline.inProgress, ...timeline.upcoming],
      past: timeline.past,
    );
  }

  static PlannedAbsenceHubOwnershipGroups partitionByOwnership(
    List<PlannedAbsence> absences, {
    DateTime? today,
  }) {
    final your = <PlannedAbsence>[];
    final other = <PlannedAbsence>[];
    for (final absence in absences) {
      if (absence.status == cancelledStatus) continue;
      if (_isOwnAbsence(absence)) {
        your.add(absence);
      } else {
        other.add(absence);
      }
    }
    return PlannedAbsenceHubOwnershipGroups(
      yourAbsences: your,
      otherPeoplesAbsences: other,
    );
  }

  /// Every in-progress trip from both ownership groups, once each, ordered by
  /// end date (then start date and id for a stable order).
  static List<PlannedAbsence> activeAcrossOwnership(
    PlannedAbsenceHubOwnershipGroups groups, {
    DateTime? today,
  }) {
    final active = [
      ...partitionTimeline(groups.yourAbsences, today: today).inProgress,
      ...partitionTimeline(
        groups.otherPeoplesAbsences,
        today: today,
      ).inProgress,
    ];
    active.sort((a, b) {
      final byEnd = a.endsOn.compareTo(b.endsOn);
      if (byEnd != 0) return byEnd;
      final byStart = a.startsOn.compareTo(b.startsOn);
      return byStart != 0 ? byStart : a.id.compareTo(b.id);
    });
    return active;
  }

  static bool _isOwnAbsence(PlannedAbsence absence) =>
      absence.isOwnAbsence != false;
}
