import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/utils/calendar_date.dart';
import 'package:pet_profile_app/features/pet_profile/data/models/pet_model.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/profile_fact_status.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet_access_role.dart';

void main() {
  test('the cached form keeps the viewer access fields', () {
    final cached = PetModel.fromJsonString(
      PetModel.fromJson(const {
        'id': 'p1',
        'name': 'Max',
        'species': 'Dog',
        'is_shared': true,
        'access_role': 'co_parent',
        'can_manage_care_items': false,
        'household_access_tier': 'can_log_care',
        'temporary_care_until': '2027-01-05',
      }).toJsonString(),
    );

    expect(cached.isShared, isTrue);
    expect(cached.accessRole, PetProfileAccessRole.coParent);
    expect(cached.canManageCareItems, isFalse);
    expect(cached.householdAccessTier, 'can_log_care');
    expect(cached.temporaryCareUntil, DateTime(2027, 1, 5));
  });

  test('reads household tier and the last day of temporary care', () {
    final pet = PetModel.fromJson(const {
      'id': 'p1',
      'name': 'Max',
      'species': 'Dog',
      'household_access_tier': 'can_log_care',
      'temporary_care_until': '2027-01-05',
    }).toEntity();

    expect(pet.householdAccessTier, 'can_log_care');
    expect(pet.temporaryCareUntil, DateTime(2027, 1, 5));
  });

  final fullJson = {
    'id': 'test-id',
    'name': 'Buddy',
    'species': 'Dog',
    'breed': 'Golden Retriever',
    'dateOfBirth': '2022-01-15T00:00:00.000',
    'weight': 30.0,
    'gender': 'male',
    'bio': 'A friendly dog',
    'insurance': 'PetPlan Gold',
    'neuteredDate': '2023-03-10T00:00:00.000',
    'neuterDismissed': true,
    'chipId': 'CHIP-12345',
    'chipDismissed': false,
    'photoPath': '/photos/buddy.jpg',
    'vetId': 'vet-abc',
    'colorValue': 4286470082,
    'passedAway': false,
    'is_shared': true,
    'organization_id': 'org-99',
    'organization_name': 'Happy Paws',
    'identificationStatus': 'yes',
    'neuterStatus': 'no',
    'identificationStatusSource': 'user',
    'neuterStatusSource': 'user',
  };

  final fullModel = PetModel(
    id: 'test-id',
    name: 'Buddy',
    species: 'Dog',
    breed: 'Golden Retriever',
    dateOfBirth: DateTime(2022, 1, 15),
    weight: 30.0,
    gender: 'Male',
    bio: 'A friendly dog',
    insurance: 'PetPlan Gold',
    neuteredDate: DateTime(2023, 3, 10),
    neuterDismissed: true,
    chipId: 'CHIP-12345',
    chipDismissed: false,
    photoPath: '/photos/buddy.jpg',
    vetId: 'vet-abc',
    colorValue: 4286470082,
    passedAway: false,
    isShared: true,
    organizationId: 'org-99',
    organizationName: 'Happy Paws',
    identificationStatus: profileFactStatusYes,
    neuterStatus: profileFactStatusNo,
    identificationStatusSource: 'user',
    neuterStatusSource: 'user',
  );

  group('PetModel.fromJson', () {
    test('parses all fields correctly from camelCase JSON', () {
      final model = PetModel.fromJson(fullJson);

      expect(model.id, 'test-id');
      expect(model.name, 'Buddy');
      expect(model.species, 'Dog');
      expect(model.breed, 'Golden Retriever');
      expect(model.dateOfBirth, isNotNull);
      expect(model.dateOfBirth!.year, 2022);
      expect(model.dateOfBirth!.month, 1);
      expect(model.dateOfBirth!.day, 15);
      expect(model.weight, 30.0);
      expect(model.gender, 'Male');
      expect(model.bio, 'A friendly dog');
      expect(model.insurance, 'PetPlan Gold');
      expect(model.neuteredDate, isNotNull);
      expect(model.neuteredDate!.year, 2023);
      expect(model.neuteredDate!.month, 3);
      expect(model.neuteredDate!.day, 10);
      expect(model.neuterDismissed, isTrue);
      expect(model.chipId, 'CHIP-12345');
      expect(model.chipDismissed, isFalse);
      expect(model.photoPath, '/photos/buddy.jpg');
      expect(model.vetId, 'vet-abc');
      expect(model.colorValue, 4286470082);
      expect(model.passedAway, isFalse);
      expect(model.isShared, isTrue);
      expect(model.organizationId, 'org-99');
      expect(model.organizationName, 'Happy Paws');
      expect(model.identificationStatus, profileFactStatusYes);
      expect(model.neuterStatus, profileFactStatusNo);
      expect(model.identificationStatusSource, 'user');
      expect(model.neuterStatusSource, 'user');
    });

    test('parses snake_case profile fact status fields', () {
      final model = PetModel.fromJson({
        'id': 'p1',
        'name': 'Max',
        'species': 'Dog',
        'identification_status': 'no',
        'neuter_status': 'unknown',
      });
      expect(model.identificationStatus, profileFactStatusNo);
      expect(model.neuterStatus, profileFactStatusUnknown);
    });

    test('defaults profile fact statuses to unknown when absent', () {
      final model = PetModel.fromJson({
        'id': 'min-id',
        'name': 'Min',
        'species': 'Cat',
      });
      expect(model.identificationStatus, profileFactStatusUnknown);
      expect(model.neuterStatus, profileFactStatusUnknown);
    });

    test('parses snake_case date_of_birth', () {
      final json = {
        'id': 'test-id',
        'name': 'Buddy',
        'species': 'Dog',
        'date_of_birth': '2022-01-15',
      };
      final model = PetModel.fromJson(json);
      expect(model.dateOfBirth, isNotNull);
      expect(model.dateOfBirth!.year, 2022);
    });

    test('handles null optional fields with defaults', () {
      final json = {'id': 'min-id', 'name': 'Min', 'species': 'Cat'};
      final model = PetModel.fromJson(json);

      expect(model.breed, '');
      expect(model.dateOfBirth, isNull);
      expect(model.weight, isNull);
      expect(model.gender, isNull);
      expect(model.bio, '');
      expect(model.insurance, '');
      expect(model.neuteredDate, isNull);
      expect(model.neuterDismissed, isFalse);
      expect(model.chipId, '');
      expect(model.chipDismissed, isFalse);
      expect(model.photoPath, isNull);
      expect(model.vetId, isNull);
      expect(model.colorValue, isNull);
      expect(model.passedAway, isFalse);
      expect(model.isShared, isFalse);
      expect(model.isFoster, isFalse);
      expect(model.organizationId, isNull);
      expect(model.organizationName, isNull);
    });

    test('passedAway true is parsed correctly', () {
      final json = {
        'id': 'p1',
        'name': 'Max',
        'species': 'Dog',
        'passedAway': true,
      };
      final model = PetModel.fromJson(json);
      expect(model.passedAway, isTrue);
    });

    test('parses legacy UTC timestamp for date of birth', () {
      final json = {
        'id': 'p1',
        'name': 'Buddy',
        'species': 'Dog',
        'dateOfBirth': '2022-01-15T00:00:00.000Z',
      };
      final model = PetModel.fromJson(json);
      expect(model.dateOfBirth!.day, 15);
    });

    test('parses is_foster for fostered org pets', () {
      final json = {
        'id': 'p1',
        'name': 'Max',
        'species': 'Dog',
        'is_foster': true,
      };
      final model = PetModel.fromJson(json);
      expect(model.isFoster, isTrue);
      expect(model.isShared, isFalse);
    });

    test('parses access_role and pet_parent_name wire fields', () {
      final json = {
        'id': 'p1',
        'name': 'Max',
        'species': 'Dog',
        'access_role': 'co_parent',
        'pet_parent_name': 'Alice',
      };
      final model = PetModel.fromJson(json);
      expect(model.accessRole, PetProfileAccessRole.coParent);
      expect(model.petParentName, 'Alice');
    });

    test('falls back to primary_holder_name for pet parent name', () {
      final json = {
        'id': 'p1',
        'name': 'Max',
        'species': 'Dog',
        'primary_holder_name': 'Bob',
      };
      final model = PetModel.fromJson(json);
      expect(model.petParentName, 'Bob');
    });

    test('organization_id as int is coerced to string', () {
      final json = {
        'id': 'p1',
        'name': 'Max',
        'species': 'Dog',
        'organization_id': 42,
      };
      final model = PetModel.fromJson(json);
      expect(model.organizationId, '42');
    });
  });

  group('PetModel.toJson', () {
    test('serializes calendar dates as date-only', () {
      final json = fullModel.toJson();
      expect(json['dateOfBirth'], '2022-01-15');
      expect(json['neuteredDate'], '2023-03-10');
      expect(json['dateOfBirth'], isNot(contains('T')));
    });

    test('produces correct output with all fields', () {
      final json = fullModel.toJson();

      expect(json['id'], 'test-id');
      expect(json['name'], 'Buddy');
      expect(json['species'], 'Dog');
      expect(json['breed'], 'Golden Retriever');
      expect(json['dateOfBirth'], isNotNull);
      expect(json['weight'], 30.0);
      expect(json['gender'], 'Male');
      expect(json['bio'], 'A friendly dog');
      expect(json['insurance'], 'PetPlan Gold');
      expect(json['neuteredDate'], isNotNull);
      expect(json['neuterDismissed'], isTrue);
      expect(json['chipId'], 'CHIP-12345');
      expect(json['chipDismissed'], isFalse);
      expect(json['photoPath'], '/photos/buddy.jpg');
      expect(json['vetId'], 'vet-abc');
      expect(json['colorValue'], 4286470082);
      expect(json['passedAway'], isFalse);
      expect(json['organization_id'], 'org-99');
      expect(json['organization_name'], 'Happy Paws');
      expect(json['identificationStatus'], profileFactStatusYes);
      expect(json['neuterStatus'], profileFactStatusNo);
      expect(json['identificationStatusSource'], 'user');
      expect(json['neuterStatusSource'], 'user');
    });

    test('includes weightEntryDate when requested and weight is set', () {
      final json = fullModel.toJson(includeWeightEntryDate: true);

      expect(json['weightEntryDate'], matches(RegExp(r'^\d{4}-\d{2}-\d{2}$')));
    });

    test('weightEntryDate uses local calendar day at serialization time', () {
      final json = PetModel(
        id: 'test-id',
        name: 'Buddy',
        species: 'Dog',
        weight: 30.0,
      ).toJson(includeWeightEntryDate: true);

      expect(
        json['weightEntryDate'],
        toCalendarDateString(calendarDateOnly(DateTime.now())),
      );
    });

    test('omits weightEntryDate by default', () {
      final json = fullModel.toJson();

      expect(json.containsKey('weightEntryDate'), isFalse);
    });

    test('null optional fields produce null in JSON', () {
      const model = PetModel(id: 'x', name: 'X', species: 'Cat');
      final json = model.toJson();

      expect(json['dateOfBirth'], isNull);
      expect(json['weight'], isNull);
      expect(json['weightEntryDate'], isNull);
      expect(json['gender'], isNull);
      expect(json['neuteredDate'], isNull);
      expect(json['photoPath'], isNull);
      expect(json['vetId'], isNull);
      expect(json['colorValue'], isNull);
      expect(json['organization_id'], isNull);
      expect(json['organization_name'], isNull);
    });
  });

  group('PetModel.toEntity', () {
    test('converts all fields to Pet entity', () {
      final entity = fullModel.toEntity();

      expect(entity, isA<Pet>());
      expect(entity.id, 'test-id');
      expect(entity.name, 'Buddy');
      expect(entity.species, 'Dog');
      expect(entity.breed, 'Golden Retriever');
      expect(entity.dateOfBirth, isNotNull);
      expect(entity.weight, 30.0);
      expect(entity.gender, 'Male');
      expect(entity.bio, 'A friendly dog');
      expect(entity.insurance, 'PetPlan Gold');
      expect(entity.neuteredDate, isNotNull);
      expect(entity.neuterDismissed, isTrue);
      expect(entity.chipId, 'CHIP-12345');
      expect(entity.chipDismissed, isFalse);
      expect(entity.photoPath, '/photos/buddy.jpg');
      expect(entity.vetId, 'vet-abc');
      expect(entity.colorValue, 4286470082);
      expect(entity.passedAway, isFalse);
      expect(entity.isShared, isTrue);
      expect(entity.organizationId, 'org-99');
      expect(entity.organizationName, 'Happy Paws');
    });
  });

  group('PetModel.fromEntity', () {
    test('preserves all fields from Pet entity', () {
      final pet = Pet(
        id: 'test-id',
        name: 'Buddy',
        species: 'Dog',
        breed: 'Golden Retriever',
        dateOfBirth: DateTime(2022, 1, 15),
        weight: 30.0,
        gender: 'Male',
        bio: 'A friendly dog',
        insurance: 'PetPlan Gold',
        neuteredDate: DateTime(2023, 3, 10),
        neuterDismissed: true,
        chipId: 'CHIP-12345',
        chipDismissed: false,
        photoPath: '/photos/buddy.jpg',
        vetId: 'vet-abc',
        colorValue: 4286470082,
        passedAway: true,
        isShared: true,
        organizationId: 'org-99',
        organizationName: 'Happy Paws',
      );
      final model = PetModel.fromEntity(pet);

      expect(model.id, pet.id);
      expect(model.name, pet.name);
      expect(model.species, pet.species);
      expect(model.breed, pet.breed);
      expect(model.dateOfBirth, pet.dateOfBirth);
      expect(model.weight, pet.weight);
      expect(model.gender, pet.gender);
      expect(model.bio, pet.bio);
      expect(model.insurance, pet.insurance);
      expect(model.neuteredDate, pet.neuteredDate);
      expect(model.neuterDismissed, pet.neuterDismissed);
      expect(model.chipId, pet.chipId);
      expect(model.chipDismissed, pet.chipDismissed);
      expect(model.photoPath, pet.photoPath);
      expect(model.vetId, pet.vetId);
      expect(model.colorValue, pet.colorValue);
      expect(model.passedAway, pet.passedAway);
      expect(model.isShared, pet.isShared);
      expect(model.organizationId, pet.organizationId);
      expect(model.organizationName, pet.organizationName);
    });
  });

  group('PetModel JSON round-trip', () {
    test('round-trips through toJson and fromJson', () {
      final json = fullModel.toJson();
      final restored = PetModel.fromJson(json);

      expect(restored.id, fullModel.id);
      expect(restored.name, fullModel.name);
      expect(restored.species, fullModel.species);
      expect(restored.breed, fullModel.breed);
      expect(restored.weight, fullModel.weight);
      expect(restored.gender, fullModel.gender);
      expect(restored.bio, fullModel.bio);
      expect(restored.insurance, fullModel.insurance);
      expect(restored.neuterDismissed, fullModel.neuterDismissed);
      expect(restored.chipId, fullModel.chipId);
      expect(restored.chipDismissed, fullModel.chipDismissed);
      expect(restored.photoPath, fullModel.photoPath);
      expect(restored.vetId, fullModel.vetId);
      expect(restored.colorValue, fullModel.colorValue);
      expect(restored.passedAway, fullModel.passedAway);
    });

    test('round-trips through toJsonString and fromJsonString', () {
      final jsonStr = fullModel.toJsonString();
      final restored = PetModel.fromJsonString(jsonStr);

      expect(restored.id, fullModel.id);
      expect(restored.name, fullModel.name);
      expect(restored.colorValue, fullModel.colorValue);
      expect(restored.passedAway, fullModel.passedAway);
    });
  });

  group('weight-context fields', () {
    test('fromJson parses weight_reference_* and management_context', () {
      final model = PetModel.fromJson({
        'id': 'test-id',
        'name': 'Buddy',
        'species': 'Dog',
        'weight_reference_value': 5.0,
        'weight_reference_authority': 'vet_target',
        'weight_management_context': 'vet_managed',
      });

      expect(model.weightReferenceValue, 5.0);
      expect(model.weightReferenceAuthority, 'vet_target');
      expect(model.weightManagementContext, 'vet_managed');
    });

    test('fromJson defaults weight_management_context to none when absent', () {
      final model = PetModel.fromJson({
        'id': 'test-id',
        'name': 'Buddy',
        'species': 'Dog',
      });

      expect(model.weightManagementContext, 'none');
      expect(model.weightReferenceValue, isNull);
      expect(model.weightReferenceAuthority, isNull);
    });

    test('toJson serializes weight-context fields', () {
      final model = PetModel(
        id: 'test-id',
        name: 'Buddy',
        species: 'Dog',
        weightReferenceValue: 5.0,
        weightReferenceAuthority: 'vet_target',
        weightManagementContext: 'vet_managed',
      );
      final json = model.toJson();

      expect(json['weight_reference_value'], 5.0);
      expect(json['weight_reference_authority'], 'vet_target');
      expect(json['weight_management_context'], 'vet_managed');
    });
  });

  group('Pet.copyWith weight-context clear flags', () {
    test('clearWeightReferenceAuthority sets the field to null', () {
      final pet = Pet(
        id: 'test-id',
        name: 'Buddy',
        species: 'Dog',
        weightReferenceValue: 5.0,
        weightReferenceAuthority: 'vet_target',
        weightManagementContext: 'vet_managed',
      );
      final cleared = pet.copyWith(clearWeightReferenceAuthority: true);

      expect(cleared.weightReferenceAuthority, isNull);
      expect(cleared.weightReferenceValue, 5.0);
      expect(cleared.weightManagementContext, 'vet_managed');
    });

    test('clearWeightReferenceValue sets the field to null', () {
      final pet = Pet(
        id: 'test-id',
        name: 'Buddy',
        species: 'Dog',
        weightReferenceValue: 5.0,
        weightReferenceAuthority: 'vet_target',
        weightManagementContext: 'vet_managed',
      );
      final cleared = pet.copyWith(clearWeightReferenceValue: true);

      expect(cleared.weightReferenceValue, isNull);
      expect(cleared.weightReferenceAuthority, 'vet_target');
    });
  });
}
