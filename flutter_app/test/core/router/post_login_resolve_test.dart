import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/router/post_login_resolve.dart';

void main() {
  group('postLoginResolveLocationFromUri', () {
    test('invite returnTo forwards to resolve', () {
      expect(
        postLoginResolveLocationFromUri(
          Uri.parse('/landing?returnTo=%2Finvite%2Fabc'),
        ),
        '/app/resolve?returnTo=%2Finvite%2Fabc',
      );
    });

    test('shell returnTo forwards to resolve', () {
      expect(
        postLoginResolveLocationFromUri(
          Uri.parse('/landing?returnTo=%2Fpc%2Fhome'),
        ),
        '/app/resolve?returnTo=%2Fpc%2Fhome',
      );
    });

    test('without returnTo resolves entry only', () {
      expect(
        postLoginResolveLocationFromUri(Uri.parse('/landing')),
        '/app/resolve',
      );
    });

    test('root shell returnTo does not forward onto resolve', () {
      expect(
        postLoginResolveLocationFromUri(Uri.parse('/landing?returnTo=%2F')),
        '/app/resolve',
      );
      expect(
        postLoginResolveLocationFromUri(
          Uri.parse('/landing?returnTo=%2Fapp%2Fresolve'),
        ),
        '/app/resolve',
      );
      expect(
        postLoginResolveLocationFromUri(
          Uri.parse('/landing?returnTo=%2Flanding%2F'),
        ),
        '/app/resolve',
      );
    });
  });
}
