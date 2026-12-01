import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/care_status.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_tile_care_snapshot.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/widgets/pet_tile_status_line.dart';

void main() {
  late AppLocalizations l;

  setUpAll(() async {
    l = await AppLocalizations.delegate.load(const Locale('en'));
  });

  test('overdue snapshot uses count and danger tint', () {
    final data = resolvePetTileCareSnapshotLine(
      l: l,
      pet: const Pet(id: '1', name: 'Miso', species: 'Cat'),
      snapshot: const PetTileCareSnapshot(
        overdueCount: 2,
        dueTodayCount: 0,
        upcomingCount: 0,
        trackedEntryCount: 2,
      ),
    );

    expect(data.label, l.careOverdueCount(2));
    expect(data.showCareStyling, isTrue);
    expect(data.icon, isNotNull);
    expect(data.color, isNotNull);
  });

  test('no planned care copy when track count is zero', () {
    final data = resolvePetTileCareSnapshotLine(
      l: l,
      pet: const Pet(id: '1', name: 'Miso', species: 'Cat'),
      snapshot: const PetTileCareSnapshot(
        overdueCount: 0,
        dueTodayCount: 0,
        upcomingCount: 0,
        trackedEntryCount: 0,
      ),
    );

    expect(data.label, l.petTileStatusNoCarePlanned);
  });

  test('up to date when planned with no open buckets', () {
    final data = resolvePetTileCareSnapshotLine(
      l: l,
      pet: const Pet(id: '1', name: 'Miso', species: 'Cat'),
      snapshot: const PetTileCareSnapshot(
        overdueCount: 0,
        dueTodayCount: 0,
        upcomingCount: 0,
        trackedEntryCount: 3,
      ),
    );

    expect(data.label, l.petTileStatusUpToDate);
  });

  test('legacy follow-up fallback does not invent overdue count', () {
    final data = resolvePetTileStatusLine(
      l: l,
      pet: const Pet(id: '1', name: 'Miso', species: 'Cat'),
      context: PetTileContext.petCare,
      careStatus: CareStatus.timeToFollowUp,
    );

    expect(data.label, l.careStatusUnavailable);
    expect(data.label, isNot(contains('1 overdue')));
  });

  test('passed away suppresses care status', () {
    final data = resolvePetTileStatusLine(
      l: l,
      pet: const Pet(
        id: '1',
        name: 'Old friend',
        species: 'Cat',
        passedAway: true,
      ),
      context: PetTileContext.petCare,
      careStatus: CareStatus.timeToFollowUp,
    );

    expect(data.label, l.passedAway);
  });
}
