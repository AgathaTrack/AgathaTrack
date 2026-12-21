import 'package:flutter_test/flutter_test.dart';

import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_pet_rail.dart';
import 'package:pet_profile_app/core/widgets/pet_care_dashboard_section_header.dart';

void main() {
  group('careCompactAddPetPeekWidth', () {
    test('is at least 48 logical pixels on compact widths', () {
      expect(careCompactAddPetPeekWidth(375), greaterThanOrEqualTo(48));
      final card = petCareDashboardPetCardWidth(375);
      expect(careCompactAddPetPeekWidth(375), greaterThanOrEqualTo(card / 3));
    });
  });
}
