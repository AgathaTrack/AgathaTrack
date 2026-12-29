import 'pet_access_role.dart';
import 'profile_fact_status.dart';

/// Represents a pet entity in the domain layer.
///
/// This is the core business object that holds all information
/// about a pet profile. It is immutable and contains no
/// serialization logic.
class Pet {
  /// Creates a new [Pet] instance.
  const Pet({
    required this.id,
    required this.name,
    required this.species,
    this.breed = '',
    this.dateOfBirth,
    this.weight,
    this.gender,
    this.bio = '',
    this.insurance = '',
    this.neuteredDate,
    this.neuterDismissed = false,
    this.chipId = '',
    this.chipDismissed = false,
    this.photoPath,
    this.vetId,
    this.colorValue,
    this.passedAway = false,
    this.isShared = false,
    this.isFoster = false,
    this.organizationId,
    this.organizationName,
    this.fosterPlacementStatus,
    this.fosterName,
    this.fosterEndDate,
    this.petParentName,
    this.accessRole,
    this.canManageCareItems = true,
    this.householdAccessTier,
    this.temporaryCareUntil,
    this.createdAt,
    this.weightReferenceValue,
    this.weightReferenceAuthority,
    this.weightManagementContext = 'none',
    this.homeTimezone = 'UTC',
    this.identificationStatus = profileFactStatusUnknown,
    this.neuterStatus = profileFactStatusUnknown,
    this.identificationStatusSource,
    this.neuterStatusSource,
  });

  final String id;
  final String name;
  final String species;
  final String breed;
  final DateTime? dateOfBirth;
  final double? weight;
  final String? gender;
  final String bio;
  final String insurance;
  final DateTime? neuteredDate;
  final bool neuterDismissed;
  final String chipId;
  final bool chipDismissed;
  final String? photoPath;
  final String? vetId;
  final int? colorValue;
  final bool passedAway;
  final bool isShared;
  final bool isFoster;
  final String? organizationId;
  final String? organizationName;
  final String? fosterPlacementStatus;
  final String? fosterName;
  final DateTime? fosterEndDate;
  final String? petParentName;
  final PetProfileAccessRole? accessRole;

  /// May create and change Care Items for this pet (server policy,
  /// PEOPLE-CARE-TEAM-R-053). People who only log care may not.
  final bool canManageCareItems;

  /// Household tier for the current user (`full_access` or `can_log_care`),
  /// or null when no household grants access.
  final String? householdAccessTier;

  /// Last calendar day of temporary care, set only when the current user
  /// reaches the pet as a temporary carer (PEOPLE-CARE-TEAM-R-055).
  final DateTime? temporaryCareUntil;

  bool get hasHouseholdFullAccess => householdAccessTier == 'full_access';
  final DateTime? createdAt;
  final double? weightReferenceValue;
  final String? weightReferenceAuthority;
  final String weightManagementContext;
  final String homeTimezone;
  final String identificationStatus;
  final String neuterStatus;
  final String? identificationStatusSource;
  final String? neuterStatusSource;

  double? get age {
    if (dateOfBirth == null) return null;
    final now = DateTime.now();
    final diff = now.difference(dateOfBirth!).inDays;
    return diff / 365.25;
  }

  String? get ageDisplay {
    final a = age;
    if (a == null) return null;
    if (a < 1) {
      final months = (a * 12).round();
      return months <= 1 ? '1 month' : '$months months';
    }
    return '${a.toStringAsFixed(1)} yrs';
  }

  /// Legacy rainbow palette — no longer assigned to new pets or used for UI.
  @Deprecated('Per-pet colorValue is deprecated; pet surfaces use brand plum.')
  static const List<int> legacyPalette = [
    0xFF7E57C2,
    0xFF9575CD,
    0xFF5C6BC0,
    0xFF7986CB,
    0xFF4DB6AC,
    0xFF81C784,
    0xFF4FC3F7,
    0xFFBA68C8,
    0xFFF06292,
    0xFFE57373,
    0xFFFFB74D,
    0xFFA1887F,
    0xFF90A4AE,
    0xFF64B5F6,
    0xFFAED581,
  ];

  Pet copyWith({
    String? id,
    String? name,
    String? species,
    String? breed,
    DateTime? dateOfBirth,
    double? weight,
    String? gender,
    String? bio,
    String? insurance,
    DateTime? neuteredDate,
    bool? neuterDismissed,
    String? chipId,
    bool? chipDismissed,
    String? photoPath,
    String? vetId,
    int? colorValue,
    bool? passedAway,
    bool? isShared,
    bool? isFoster,
    String? organizationId,
    String? organizationName,
    String? fosterPlacementStatus,
    String? fosterName,
    DateTime? fosterEndDate,
    String? petParentName,
    PetProfileAccessRole? accessRole,
    bool? canManageCareItems,
    String? householdAccessTier,
    DateTime? temporaryCareUntil,
    DateTime? createdAt,
    double? weightReferenceValue,
    String? weightReferenceAuthority,
    String? weightManagementContext,
    String? homeTimezone,
    String? identificationStatus,
    String? neuterStatus,
    String? identificationStatusSource,
    String? neuterStatusSource,
    bool clearIdentificationStatusSource = false,
    bool clearNeuterStatusSource = false,
    bool clearVetId = false,
    bool clearGender = false,
    bool clearNeuteredDate = false,
    bool clearDateOfBirth = false,
    bool clearWeightReferenceAuthority = false,
    bool clearWeightReferenceValue = false,
  }) {
    return Pet(
      id: id ?? this.id,
      name: name ?? this.name,
      species: species ?? this.species,
      breed: breed ?? this.breed,
      dateOfBirth: clearDateOfBirth ? null : (dateOfBirth ?? this.dateOfBirth),
      weight: weight ?? this.weight,
      gender: clearGender ? null : (gender ?? this.gender),
      bio: bio ?? this.bio,
      insurance: insurance ?? this.insurance,
      neuteredDate: clearNeuteredDate
          ? null
          : (neuteredDate ?? this.neuteredDate),
      neuterDismissed: neuterDismissed ?? this.neuterDismissed,
      chipId: chipId ?? this.chipId,
      chipDismissed: chipDismissed ?? this.chipDismissed,
      photoPath: photoPath ?? this.photoPath,
      vetId: clearVetId ? null : (vetId ?? this.vetId),
      colorValue: colorValue ?? this.colorValue,
      passedAway: passedAway ?? this.passedAway,
      isShared: isShared ?? this.isShared,
      isFoster: isFoster ?? this.isFoster,
      organizationId: organizationId ?? this.organizationId,
      organizationName: organizationName ?? this.organizationName,
      fosterPlacementStatus:
          fosterPlacementStatus ?? this.fosterPlacementStatus,
      fosterName: fosterName ?? this.fosterName,
      fosterEndDate: fosterEndDate ?? this.fosterEndDate,
      petParentName: petParentName ?? this.petParentName,
      accessRole: accessRole ?? this.accessRole,
      canManageCareItems: canManageCareItems ?? this.canManageCareItems,
      householdAccessTier: householdAccessTier ?? this.householdAccessTier,
      temporaryCareUntil: temporaryCareUntil ?? this.temporaryCareUntil,
      createdAt: createdAt ?? this.createdAt,
      weightReferenceValue: clearWeightReferenceValue
          ? null
          : (weightReferenceValue ?? this.weightReferenceValue),
      weightReferenceAuthority: clearWeightReferenceAuthority
          ? null
          : (weightReferenceAuthority ?? this.weightReferenceAuthority),
      weightManagementContext:
          weightManagementContext ?? this.weightManagementContext,
      homeTimezone: homeTimezone ?? this.homeTimezone,
      identificationStatus: identificationStatus ?? this.identificationStatus,
      neuterStatus: neuterStatus ?? this.neuterStatus,
      identificationStatusSource: clearIdentificationStatusSource
          ? null
          : (identificationStatusSource ?? this.identificationStatusSource),
      neuterStatusSource: clearNeuterStatusSource
          ? null
          : (neuterStatusSource ?? this.neuterStatusSource),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is Pet && runtimeType == other.runtimeType && id == other.id;

  @override
  int get hashCode => id.hashCode;
}
