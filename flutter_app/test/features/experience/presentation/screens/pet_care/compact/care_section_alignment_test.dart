// Care sections share one heading and content geometry (D-CIE-068).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_recommendation.dart';
import 'package:pet_profile_app/features/care_intelligence/domain/entities/care_safeguard.dart';
import 'package:pet_profile_app/features/care_intelligence/presentation/providers/care_recommendations_provider.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/care_family.dart';

import 'care_compact_test_helpers.dart';

const _suggestion = CareRecommendation(
  id: 'r',
  petId: 'pet-rex',
  careFamily: CareFamily.weightMonitoring,
  suggestionKey: 'weight_monitoring_rhythm',
  status: CareRecommendationStatus.pending,
  engineVersion: '1',
  knowledgeVersion: '1',
  suggestedName: 'Weight check',
  suggestedFrequency: 'monthly',
  suggestedFrequencyInterval: 1,
  rationaleKey: 'careSuggestionWeightMonitoringWhy',
);

const _safeguard = CareSafeguard(
  id: 's',
  petId: 'pet-rex',
  safeguardType: 'weight',
  safeguardKey: 'trend_down',
  status: 'active',
  policyVersion: '1',
  copyKey: 'careSafeguardWeightTrendDown',
  evidence: {},
);

const _careToggles = [
  'care_list_upcoming',
  'global_events_paused_care_toggle',
  'global_events_closed_care_toggle',
];

void main() {
  for (final (width, toggles) in [
    (
      390.0,
      [
        'care_compact_contextual_suggestions_toggle',
        'care_compact_contextual_safeguards_toggle',
        ..._careToggles,
      ],
    ),
    (900.0, _careToggles),
  ]) {
    testWidgets('titles, chevrons and content align at $width px', (
      tester,
    ) async {
      setViewport(tester, width, height: 2400);
      await tester.pumpWidget(
        buildCompactCare(
          entries: allFixture(),
          registerCompactSlots: true,
          extraOverrides: [
            for (final pet in const [rex, luna, milo]) ...[
              petCareRecommendationsProvider(
                pet.id,
              ).overrideWith((ref) async => [if (pet == rex) _suggestion]),
              petCareSafeguardsProvider(
                pet.id,
              ).overrideWith((ref) async => [if (pet == rex) _safeguard]),
            ],
          ],
        ),
      );
      await tester.pumpAndSettle();

      final titleLefts = {
        tester
            .getRect(
              find.descendant(of: todayHeader, matching: find.byType(Text)),
            )
            .left,
      };
      final chevronRights = <double>{};
      for (final key in toggles) {
        final toggle = find.byKey(Key(key));
        await tester.ensureVisible(toggle);
        await tester.tap(toggle);
        await tester.pumpAndSettle();
        titleLefts.add(
          tester
              .getRect(find.descendant(of: toggle, matching: find.byType(Text)))
              .left,
        );
        chevronRights.add(
          tester
              .getRect(find.descendant(of: toggle, matching: find.byType(Icon)))
              .right,
        );
      }
      expect(titleLefts, hasLength(1), reason: '$titleLefts');
      expect(chevronRights, hasLength(1), reason: '$chevronRights');

      final left = titleLefts.single;
      final right = chevronRights.single;
      final groups = find.byKey(const Key('pet_care_collection_inset_list'));
      // Today, Upcoming, Paused, Closed.
      expect(groups, findsNWidgets(4));
      final cards = [
        if (width < 600) ...[
          find.byKey(const Key('care_suggestion_card_r')),
          find.byKey(const Key('care_compact_safeguard_pet-rex_s')),
        ],
      ];
      for (final content in [
        for (var i = 0; i < 4; i++) groups.at(i),
        ...cards,
      ]) {
        final rect = tester.getRect(content);
        expect((rect.left, rect.right), (left, right), reason: '$content');
      }
    });
  }
}
