import 'package:pet_profile_app/features/care_item/care_item.dart';

/// Moving a date is schedule management, not logging (PEOPLE-CARE-TEAM-R-053).
bool occurrenceShowsReschedule(OccurrenceDetail detail) {
  if (!detail.item.permissions.canManage) return false;
  final occ = detail.occurrence;
  if (!occ.isOpen) return false;
  if (occ.isClosedNotRecorded) return false;
  return true;
}
