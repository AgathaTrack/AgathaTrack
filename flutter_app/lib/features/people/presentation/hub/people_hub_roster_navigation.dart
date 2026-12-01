import '../../domain/entities/roster.dart';
import '../../domain/services/roster_search.dart';
import '../../domain/services/roster_sections.dart';
import 'roster_hub_query.dart';

/// First contact id in roster list order after the same filters as [RosterList].
String? firstPeopleHubContactId(Roster roster, RosterHubQuery query) {
  final sections = _visibleSections(roster, query);
  for (final section in sections) {
    if (section.entries.isEmpty) continue;
    return section.entries.first.id;
  }
  return null;
}

List<RosterSection> _visibleSections(Roster roster, RosterHubQuery query) {
  final built = buildRosterSections(roster);
  final out = <RosterSection>[];
  for (final section in built) {
    if (!rosterSectionVisibleForFilters(section.kind, query)) continue;
    if (section.kind == RosterSectionKind.inactive) {
      final entries = section.entries
          .where((e) => rosterContactMatchesFilters(e, query))
          .toList();
      if (entries.isEmpty) continue;
      out.add(
        RosterSection(
          kind: section.kind,
          titleKey: section.titleKey,
          entries: entries,
        ),
      );
      continue;
    }
    if (section.kind == RosterSectionKind.household) {
      out.add(section);
      continue;
    }
    final entries = searchContacts(
      section.entries
          .where((e) => rosterContactMatchesFilters(e, query))
          .toList(),
      query.searchQuery,
    );
    if (entries.isEmpty) continue;
    out.add(
      RosterSection(
        kind: section.kind,
        household: section.household,
        titleKey: section.titleKey,
        entries: entries,
      ),
    );
  }
  return out;
}
