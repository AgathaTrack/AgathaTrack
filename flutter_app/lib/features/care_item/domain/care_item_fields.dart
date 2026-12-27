/// The fields a partial save may write, with the version each was read at
/// (CARE-SCHEDULE-MANAGEMENT-R-015). Read again for every edit: a list row
/// carries no versions.
class CareItemFields {
  const CareItemFields({
    required this.name,
    required this.notes,
    required this.remindDaysBefore,
    required this.versions,
  });

  factory CareItemFields.fromJson(Map<String, dynamic> json) {
    final versions = json['field_versions'];
    return CareItemFields(
      name: json['name'] as String? ?? '',
      notes: json['notes'] as String? ?? '',
      remindDaysBefore: json['remind_days_before'] as int? ?? 1,
      versions: versions is Map
          ? versions.map((k, v) => MapEntry(k.toString(), v.toString()))
          : const {},
    );
  }

  final String name;
  final String notes;
  final int remindDaysBefore;
  final Map<String, String> versions;

  /// False when the person may no longer manage this care: the server sends
  /// no versions then.
  bool get canSave => versions.isNotEmpty;
}
