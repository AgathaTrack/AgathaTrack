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

    test('preserves query when mapping home to Care', () {
      expect(
        applyCareFirstCompactLandingPath(
          path: '/pc/home?returnTo=%2Fpet%2F1',
          flagEnabled: true,
          width: 375,
        ),
        '/pc/events?returnTo=%2Fpet%2F1',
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

  group('careFirstCompactEventsLocationFromHome', () {
    test('maps bare home to events', () {
      expect(
        careFirstCompactEventsLocationFromHome(Uri.parse('/pc/home')),
        '/pc/events',
      );
    });

    test('preserves query parameters', () {
      expect(
        careFirstCompactEventsLocationFromHome(
          Uri.parse('/pc/home?returnTo=%2Fpet%2F1&foo=bar'),
        ),
        '/pc/events?returnTo=%2Fpet%2F1&foo=bar',
      );
    });
  });
}
