/// What the signed-in person may do with a care item (server policy,
/// PEOPLE-CARE-TEAM-R-053). The server enforces it; the app only uses it to
/// offer actions that will be accepted.
class CareItemPermissions {
  const CareItemPermissions({
    this.canManage = true,
    this.canClose = true,
    this.canDelete = true,
  });

  factory CareItemPermissions.fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return const CareItemPermissions();
    return CareItemPermissions(
      canManage: raw['can_manage'] == true,
      canClose: raw['can_close'] == true,
      canDelete: raw['can_delete'] == true,
    );
  }

  /// Edit details and schedule, move or plan dates, pause, resume, read Notes.
  final bool canManage;

  /// Close care now. Record owner only.
  final bool canClose;

  /// Delete care. Record owner only, never on closed care.
  final bool canDelete;
}
