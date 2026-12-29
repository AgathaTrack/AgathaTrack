import 'dart:convert';

import '../../domain/entities/pet_access_role.dart';
import '../../domain/entities/pet.dart';
import '../../domain/entities/profile_fact_status.dart';
import '../../../../core/utils/calendar_date.dart';
import '../utils/pet_profile_normalize.dart';

class PetModel {
  const PetModel({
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

  static DateTime? _parseTimestamp(dynamic raw) {
    if (raw == null) return null;
    if (raw is DateTime) return raw;
    return DateTime.tryParse(raw.toString());
  }

  factory PetModel.fromJson(Map<String, dynamic> json) {
    return PetModel(
      id: json['id'] as String,
      name: json['name'] as String,
      species: normalizePetSpecies(json['species'] as String?),
      breed: (json['breed'] as String?) ?? '',
      dateOfBirth: parseCalendarDate(
        json['dateOfBirth'] ?? json['date_of_birth'],
      ),
      weight: (json['weight'] as num?)?.toDouble(),
      gender: normalizePetGender(json['gender'] as String?),
      bio: (json['bio'] as String?) ?? '',
      insurance: (json['insurance'] as String?) ?? '',
      neuteredDate: parseCalendarDate(json['neuteredDate']),
      neuterDismissed: json['neuterDismissed'] == true,
      chipId: (json['chipId'] as String?) ?? '',
      chipDismissed: json['chipDismissed'] == true,
      photoPath: json['photoPath'] as String?,
      vetId: json['vetId'] as String?,
      colorValue: json['colorValue'] as int?,
      passedAway: json['passedAway'] == true,
      isShared: json['is_shared'] == true,
      isFoster: json['is_foster'] == true,
      organizationId: json['organization_id']?.toString(),
      organizationName: json['organization_name'] as String?,
      fosterPlacementStatus: json['foster_placement_status'] as String?,
      fosterName: json['foster_name'] as String?,
      petParentName:
          json['pet_parent_name'] as String? ??
          json['primary_holder_name'] as String? ??
          json['guardian_name'] as String?,
      accessRole: json['access_role'] != null
          ? PetProfileAccessRoleWire.fromWire(json['access_role']?.toString())
          : null,
      canManageCareItems: json['can_manage_care_items'] != false,
      householdAccessTier: json['household_access_tier'] as String?,
      temporaryCareUntil: parseCalendarDate(json['temporary_care_until']),
      createdAt: _parseTimestamp(json['createdAt'] ?? json['created_at']),
      weightReferenceValue: (json['weight_reference_value'] as num?)
          ?.toDouble(),
      weightReferenceAuthority: json['weight_reference_authority'] as String?,
      weightManagementContext:
          (json['weight_management_context'] as String?) ?? 'none',
      homeTimezone:
          (json['homeTimezone'] ?? json['home_timezone'])?.toString() ?? 'UTC',
      identificationStatus: parseProfileFactStatusWire(
        json['identificationStatus'] ?? json['identification_status'],
      ),
      neuterStatus: parseProfileFactStatusWire(
        json['neuterStatus'] ?? json['neuter_status'],
      ),
      identificationStatusSource:
          json['identificationStatusSource'] as String? ??
          json['identification_status_source'] as String?,
      neuterStatusSource:
          json['neuterStatusSource'] as String? ??
          json['neuter_status_source'] as String?,
    );
  }

  factory PetModel.fromEntity(Pet pet) {
    return PetModel(
      id: pet.id,
      name: pet.name,
      species: pet.species,
      breed: pet.breed,
      dateOfBirth: pet.dateOfBirth,
      weight: pet.weight,
      gender: pet.gender,
      bio: pet.bio,
      insurance: pet.insurance,
      neuteredDate: pet.neuteredDate,
      neuterDismissed: pet.neuterDismissed,
      chipId: pet.chipId,
      chipDismissed: pet.chipDismissed,
      photoPath: pet.photoPath,
      vetId: pet.vetId,
      colorValue: pet.colorValue,
      passedAway: pet.passedAway,
      isShared: pet.isShared,
      isFoster: pet.isFoster,
      organizationId: pet.organizationId,
      organizationName: pet.organizationName,
      fosterPlacementStatus: pet.fosterPlacementStatus,
      fosterName: pet.fosterName,
      petParentName: pet.petParentName,
      accessRole: pet.accessRole,
      canManageCareItems: pet.canManageCareItems,
      householdAccessTier: pet.householdAccessTier,
      temporaryCareUntil: pet.temporaryCareUntil,
      createdAt: pet.createdAt,
      weightReferenceValue: pet.weightReferenceValue,
      weightReferenceAuthority: pet.weightReferenceAuthority,
      weightManagementContext: pet.weightManagementContext,
      homeTimezone: pet.homeTimezone,
      identificationStatus: pet.identificationStatus,
      neuterStatus: pet.neuterStatus,
      identificationStatusSource: pet.identificationStatusSource,
      neuterStatusSource: pet.neuterStatusSource,
    );
  }

  factory PetModel.fromJsonString(String jsonString) {
    return PetModel.fromJson(json.decode(jsonString) as Map<String, dynamic>);
  }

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
  final String? petParentName;
  final PetProfileAccessRole? accessRole;
  final bool canManageCareItems;
  final String? householdAccessTier;
  final DateTime? temporaryCareUntil;
  final DateTime? createdAt;
  final double? weightReferenceValue;
  final String? weightReferenceAuthority;
  final String weightManagementContext;
  final String homeTimezone;
  final String identificationStatus;
  final String neuterStatus;
  final String? identificationStatusSource;
  final String? neuterStatusSource;

  Map<String, dynamic> toJson({bool includeWeightEntryDate = false}) {
    return {
      'id': id,
      'name': name,
      'species': species,
      'breed': breed,
      'dateOfBirth': toCalendarDateString(dateOfBirth),
      'weight': weight,
      'gender': gender,
      'bio': bio,
      'insurance': insurance,
      'neuteredDate': toCalendarDateString(neuteredDate),
      'neuterDismissed': neuterDismissed,
      'chipId': chipId,
      'chipDismissed': chipDismissed,
      'photoPath': photoPath,
      'vetId': vetId,
      'colorValue': colorValue,
      'passedAway': passedAway,
      'organization_id': organizationId,
      'organization_name': organizationName,
      'weight_reference_value': weightReferenceValue,
      'weight_reference_authority': weightReferenceAuthority,
      'weight_management_context': weightManagementContext,
      'homeTimezone': homeTimezone,
      'identificationStatus': identificationStatus,
      'neuterStatus': neuterStatus,
      if (identificationStatusSource != null)
        'identificationStatusSource': identificationStatusSource,
      if (neuterStatusSource != null) 'neuterStatusSource': neuterStatusSource,
      if (includeWeightEntryDate && weight != null)
        'weightEntryDate': toCalendarDateString(
          calendarDateOnly(DateTime.now()),
        ),
    };
  }

  /// Local cache form: [toJson] plus the viewer's access, which the server
  /// computes and never reads back, so a cached list keeps it offline.
  Map<String, dynamic> toCacheJson() => {
    ...toJson(),
    'is_shared': isShared,
    'is_foster': isFoster,
    'access_role': accessRole?.toWire(),
    'can_manage_care_items': canManageCareItems,
    'household_access_tier': householdAccessTier,
    'temporary_care_until': toCalendarDateString(temporaryCareUntil),
  };

  String toJsonString() => json.encode(toCacheJson());

  Pet toEntity() {
    return Pet(
      id: id,
      name: name,
      species: species,
      breed: breed,
      dateOfBirth: dateOfBirth,
      weight: weight,
      gender: gender,
      bio: bio,
      insurance: insurance,
      neuteredDate: neuteredDate,
      neuterDismissed: neuterDismissed,
      chipId: chipId,
      chipDismissed: chipDismissed,
      photoPath: photoPath,
      vetId: vetId,
      colorValue: colorValue,
      passedAway: passedAway,
      isShared: isShared,
      isFoster: isFoster,
      organizationId: organizationId,
      organizationName: organizationName,
      fosterPlacementStatus: fosterPlacementStatus,
      fosterName: fosterName,
      petParentName: petParentName,
      accessRole: accessRole,
      canManageCareItems: canManageCareItems,
      householdAccessTier: householdAccessTier,
      temporaryCareUntil: temporaryCareUntil,
      createdAt: createdAt,
      weightReferenceValue: weightReferenceValue,
      weightReferenceAuthority: weightReferenceAuthority,
      weightManagementContext: weightManagementContext,
      homeTimezone: homeTimezone,
      identificationStatus: identificationStatus,
      neuterStatus: neuterStatus,
      identificationStatusSource: identificationStatusSource,
      neuterStatusSource: neuterStatusSource,
    );
  }
}
