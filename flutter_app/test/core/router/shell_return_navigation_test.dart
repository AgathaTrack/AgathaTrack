import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';

void main() {
  group('parseShellReturnTo', () {
    test('accepts encoded in-app paths', () {
      expect(parseShellReturnTo(Uri.encodeComponent('/g/pets')), '/g/pets');
    });

    test('rejects external URLs', () {
      expect(parseShellReturnTo('https://evil.test'), isNull);
    });

    test('rejects protocol-relative paths', () {
      expect(parseShellReturnTo('//evil.test'), isNull);
    });

    test('rejects empty and whitespace', () {
      expect(parseShellReturnTo(null), isNull);
      expect(parseShellReturnTo(''), isNull);
      expect(parseShellReturnTo('   '), isNull);
    });

    test('rejects non-navigable post-login and root targets', () {
      expect(parseShellReturnTo('/'), isNull);
      expect(parseShellReturnTo(Uri.encodeComponent('/')), isNull);
      expect(parseShellReturnTo('/app/resolve'), isNull);
      expect(parseShellReturnTo('/landing'), isNull);
    });

    test('rejects trailing-slash non-navigable targets', () {
      expect(parseShellReturnTo('/landing/'), isNull);
      expect(parseShellReturnTo('/app/resolve/'), isNull);
      expect(parseShellReturnTo(Uri.encodeComponent('/landing/')), isNull);
      expect(parseShellReturnTo(Uri.encodeComponent('/app/resolve/')), isNull);
    });

    test('rejects non-navigable targets carrying a query string', () {
      expect(parseShellReturnTo('/?x=1'), isNull);
      expect(parseShellReturnTo(Uri.encodeComponent('/?x=1')), isNull);
      expect(parseShellReturnTo('/app/resolve?returnTo=%2Fpc%2Fhome'), isNull);
      expect(parseShellReturnTo('/landing?returnTo=%2Fpc%2Fhome'), isNull);
    });

    test('still accepts legitimate in-app destinations', () {
      expect(parseShellReturnTo('/pc/home'), '/pc/home');
      expect(parseShellReturnTo(Uri.encodeComponent('/pet/abc')), '/pet/abc');
    });
  });

  group('petDetailLocation', () {
    test('omits query when returnTo absent', () {
      expect(petDetailLocation('abc'), '/pet/abc');
    });

    test('encodes returnTo query', () {
      expect(
        petDetailLocation('abc', returnTo: '/g/pets'),
        '/pet/abc?returnTo=%2Fg%2Fpets',
      );
    });
  });

  group('petProfileSubLocation', () {
    test('encodes returnTo on sub-routes', () {
      expect(
        petProfileSubLocation('abc', '/timeline', returnTo: '/pc/events'),
        '/pet/abc/timeline?returnTo=%2Fpc%2Fevents',
      );
    });
  });

  group('vetDetailLocation', () {
    test('omits query when returnTo absent', () {
      expect(vetDetailLocation('vet-1'), '/pc/vets/vet-1');
    });

    test('encodes returnTo query', () {
      expect(
        vetDetailLocation('vet-1', returnTo: '/pc/home'),
        '/pc/vets/vet-1?returnTo=%2Fpc%2Fhome',
      );
    });
  });

  group('awayPlanDetailLocation', () {
    test('encodes returnTo query', () {
      expect(
        awayPlanDetailLocation('abs-1', returnTo: '/pc/home'),
        '/pc/away/abs-1?returnTo=%2Fpc%2Fhome',
      );
    });
  });

  group('petAwayPlanLocation', () {
    test('encodes returnTo query', () {
      expect(
        petAwayPlanLocation('abs-1', 'pet-1', returnTo: '/pc/home'),
        '/pc/away/abs-1/pets/pet-1?returnTo=%2Fpc%2Fhome',
      );
    });
  });

  group('petEventViewLocation', () {
    test('omits query when returnTo absent', () {
      expect(
        petEventViewLocation('pet-1', 'entry-1'),
        '/pet/pet-1/events/entry-1',
      );
    });

    test('encodes returnTo query', () {
      expect(
        petEventViewLocation('pet-1', 'entry-1', returnTo: '/pc/away/abs-1'),
        '/pet/pet-1/events/entry-1?returnTo=%2Fpc%2Faway%2Fabs-1',
      );
    });
  });

  group('shellFallbackReturnPath', () {
    test('prefers returnTo over explicit backPath when both set', () {
      expect(
        shellFallbackReturnPath(
          explicitBackPath: '/explicit',
          returnTo: '/g/pets',
          defaultPath: '/g/home',
        ),
        '/g/pets',
      );
    });

    test('uses backPath when returnTo absent', () {
      expect(
        shellFallbackReturnPath(
          explicitBackPath: '/explicit',
          defaultPath: '/g/home',
        ),
        '/explicit',
      );
    });

    test('uses returnTo when backPath absent', () {
      expect(
        shellFallbackReturnPath(returnTo: '/g/pets', defaultPath: '/g/home'),
        '/g/pets',
      );
    });

    test('falls back to defaultPath', () {
      expect(shellFallbackReturnPath(defaultPath: '/g/home'), '/g/home');
    });
  });
}
