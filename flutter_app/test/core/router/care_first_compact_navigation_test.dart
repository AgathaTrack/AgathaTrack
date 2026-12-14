import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/core/router/care_first_compact_navigation.dart';

void main() {
  group('applyCareFirstCompactLandingPath', () {
    test('maps dashboard home to Care on All when pilot shell applies', () {
      expect(
        applyCareFirstCompactLandingPath(
          path: '/pc/home',
          flagEnabled: true,
          width: 375,
        ),
        '/pc/events',
      );
    });

    test('keeps dashboard home at 600px or with flag off', () {
      expect(
        applyCareFirstCompactLandingPath(
          path: '/pc/home',
          flagEnabled: true,
          width: 600,
        ),
        '/pc/home',
      );
      expect(
        applyCareFirstCompactLandingPath(
          path: '/pc/home',
          flagEnabled: false,
          width: 375,
        ),
        '/pc/home',
      );
    });
  });

  testWidgets('redirectPetCareHomeForCareFirstCompact returns Care route', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [careFirstCompactEnabledProvider.overrideWithValue(true)],
        child: MaterialApp(
          home: MediaQuery(
            data: const MediaQueryData(size: Size(375, 812)),
            child: Builder(
              builder: (context) {
                expect(
                  redirectPetCareHomeForCareFirstCompact(context),
                  '/pc/events',
                );
                return const SizedBox();
              },
            ),
          ),
        ),
      ),
    );
  });
}
