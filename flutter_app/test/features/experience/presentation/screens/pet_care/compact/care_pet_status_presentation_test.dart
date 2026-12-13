import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_attention_summary.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  final l = lookupAppLocalizations(const Locale('en'));

  group('household summary', () {
    test('zero attention with muted omitted shows only the qualifier', () {
      const household = CareHouseholdAttention(
        units: CareAttentionUnits.none,
        mutedOmittedPetCount: 1,
      );
      expect(
        careCompactHouseholdSummaryLine(l, household),
        l.careCompactMutedAttentionQualifier(1),
      );
    });

    test('attention totals include muted qualifier when present', () {
      const household = CareHouseholdAttention(
        units: CareAttentionUnits(overdue: 1),
        mutedOmittedPetCount: 2,
      );
      final line = careCompactHouseholdSummaryLine(l, household);
      expect(line, contains('1 overdue'));
      expect(line, contains(l.careCompactMutedAttentionQualifier(2)));
    });
  });

  group('careCompactPetStatusLabel', () {
    test('paused-only uses paused label', () {
      expect(
        careCompactPetStatusLabel(l, status: CarePetStatus.pausedOnly),
        l.careItemPausedStatus,
      );
    });

    test('unavailable never reads as up to date', () {
      expect(
        careCompactPetStatusLabel(l, status: CarePetStatus.unavailable),
        l.careStatusUnavailable,
      );
    });
  });

  test('scope summary switches between household and selected pet', () {
    const household = CareHouseholdAttention(
      units: CareAttentionUnits(dueToday: 1),
      mutedOmittedPetCount: 0,
    );
    expect(
      careCompactScopeSummaryLine(
        l,
        kind: CareScopeKind.all,
        household: household,
      ),
      contains('due today'),
    );
    expect(
      careCompactScopeSummaryLine(
        l,
        kind: CareScopeKind.pet,
        petStatus: CarePetStatus.upToDate,
        petUnits: CareAttentionUnits.none,
        petStatusLabel: l.petTileStatusUpToDate,
      ),
      l.petTileStatusUpToDate,
    );
  });
}
