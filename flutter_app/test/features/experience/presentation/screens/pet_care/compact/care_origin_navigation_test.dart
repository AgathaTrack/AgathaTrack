import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/router/care_origin_add.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_origin_navigation.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_origin_pending_provider.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';

void main() {
  test('care origin pending binds to add-care path', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);

    const saved = CareReturnState(
      scope: CareScope.all(listFilter: {'pet-1'}),
      accountId: 'acct',
      sessionEpoch: 0,
    );
    container
        .read(careOriginPendingProvider.notifier)
        .captureForAddCare(saved: saved, careAddPath: '/care/add');
    expect(container.read(careOriginPendingProvider)?.careAddPath, '/care/add');
    expect(
      container
          .read(careOriginPendingProvider.notifier)
          .takeForPath('/care/add'),
      isNotNull,
    );
    expect(container.read(careOriginPendingProvider), isNull);
  });

  test('takeForPath refuses unrelated add-care path', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);

    const saved = CareReturnState(
      scope: CareScope.all(),
      accountId: 'acct',
      sessionEpoch: 0,
    );
    container
        .read(careOriginPendingProvider.notifier)
        .captureForAddCare(saved: saved, careAddPath: '/pet/p1/care/add');
    expect(
      container
          .read(careOriginPendingProvider.notifier)
          .takeForPath('/care/add'),
      isNull,
    );
    expect(
      container.read(careOriginPendingProvider)?.careAddPath,
      '/pet/p1/care/add',
    );
  });

  test('isCareOriginAddUri requires query flag and excludes edit', () {
    expect(isCareOriginAddUri(Uri.parse('/care/add?careOrigin=1')), isTrue);
    expect(
      isCareOriginAddUri(Uri.parse('/care/add?careOrigin=1'), entryId: 'e1'),
      isFalse,
    );
    expect(isCareOriginAddUri(Uri.parse('/care/add')), isFalse);
    expect(
      isCareOriginAddUri(Uri.parse('/pet/p1/care/add?careOrigin=1')),
      isTrue,
    );
  });

  test('careAddLocation includes careOrigin query', () {
    final loc = careAddLocation(returnTo: '/pc/events');
    expect(loc, contains('${careOriginAddQueryParam}=1'));
    expect(loc, startsWith('/care/add'));
  });
}
