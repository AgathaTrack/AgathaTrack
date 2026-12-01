import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/people/application/people_providers.dart';

import 'people_hub_test_support.dart';

void main() {
  testWidgets('compact person detail uses one experience shell frame', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(
      peopleHubTestApp(
        router: buildTestPeopleRouter(initialLocation: '/pc/people/carer-1'),
        overrides: [
          rosterProvider.overrideWith(
            () => TestRosterNotifier(sampleHubRoster()),
          ),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(BottomNavigationBar), findsOneWidget);
    expect(find.text('Jamie Taylor'), findsOneWidget);
  });

  testWidgets('compact detail back keeps roster search query', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final router = buildTestPeopleRouter(
      initialLocation: '/pc/people/carer-1?q=jam',
    );
    await tester.pumpWidget(
      peopleHubTestApp(
        router: router,
        overrides: [
          rosterProvider.overrideWith(
            () => TestRosterNotifier(sampleHubRoster()),
          ),
        ],
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('experience_back_button')));
    await tester.pumpAndSettle();

    expect(router.state.uri.path, '/pc/people');
    expect(router.state.uri.queryParameters['q'], 'jam');
  });

  testWidgets('wide hub keeps search query when selecting a person (B4)', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final router = buildTestPeopleRouter(initialLocation: '/pc/people?q=jam');
    await tester.pumpWidget(
      peopleHubTestApp(
        router: router,
        overrides: [
          rosterProvider.overrideWith(
            () => TestRosterNotifier(sampleHubRoster()),
          ),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('people_hub_detail_placeholder')),
      findsOneWidget,
    );
    expect(find.byKey(const Key('people_list_search')), findsOneWidget);

    await tester.tap(find.text('Jamie Taylor'));
    await tester.pumpAndSettle();

    expect(router.state.uri.queryParameters['q'], 'jam');
    expect(
      find.byKey(const Key('people_hub_detail_placeholder')),
      findsNothing,
    );
    expect(find.byKey(const Key('people_list_search')), findsOneWidget);
  });
}
