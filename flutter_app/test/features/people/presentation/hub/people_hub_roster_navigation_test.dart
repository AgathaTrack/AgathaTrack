import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/people/domain/entities/contact_summary.dart';
import 'package:pet_profile_app/features/people/domain/entities/roster.dart';
import 'package:pet_profile_app/features/people/domain/enums/contact_group.dart';
import 'package:pet_profile_app/features/people/domain/enums/contact_kind.dart';
import 'package:pet_profile_app/features/people/domain/enums/contact_role.dart';
import 'package:pet_profile_app/features/people/domain/enums/contact_status.dart';
import 'package:pet_profile_app/features/people/presentation/hub/people_hub_roster_navigation.dart';
import 'package:pet_profile_app/features/people/presentation/hub/roster_hub_query.dart';

void main() {
  test('firstPeopleHubContactId returns first visible contact', () {
    final roster = Roster(
      households: const [],
      contacts: [
        ContactSummary(
          id: 'vet-1',
          directory: const ContactDirectoryRef(type: 'personal'),
          kind: ContactKind.organisation,
          name: 'Greenhill Vet',
          roles: const [ContactRole.vet],
          group: ContactGroup.professional,
          status: ContactStatus.active,
        ),
        ContactSummary(
          id: 'carer-1',
          directory: const ContactDirectoryRef(type: 'personal'),
          kind: ContactKind.person,
          name: 'Jamie Taylor',
          roles: const [ContactRole.sitter],
          group: ContactGroup.carer,
          status: ContactStatus.active,
        ),
      ],
      pendingInvites: const [],
    );

    final id = firstPeopleHubContactId(
      roster,
      const RosterHubQuery(searchQuery: '', filterSelections: {}),
    );
    expect(id, 'carer-1');
  });
}
