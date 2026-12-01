import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/people/presentation/hub/roster_hub_query.dart';

void main() {
  test('fromUri marks legacy professionals filter as collection filter', () {
    final query = RosterHubQuery.fromUri(
      Uri.parse('https://example.com/pc/people?filter=professionals'),
    );
    expect(query.hasCollectionFilters, isTrue);
    expect(query.searchQuery, isEmpty);
  });

  test('plain index query has no collection filters', () {
    final query = RosterHubQuery.fromUri(
      Uri.parse('https://example.com/pc/people'),
    );
    expect(query.hasCollectionFilters, isFalse);
  });
}
