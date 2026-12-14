import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/features/experience/domain/services/experience_eligibility.dart';
import 'package:pet_profile_app/features/experience/presentation/providers/experience_providers.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';

ExperienceEligibility _dual() => ExperienceEligibilityRules.compute(
  pets: const [
    Pet(id: '1', name: 'Mine', species: 'Cat'),
    Pet(
      id: '2',
      name: 'Shelter',
      species: 'Dog',
      organizationId: 'o1',
      organizationName: 'Rescue',
    ),
  ],
  orgMembershipCount: 1,
);

ExperienceEligibility _guardianOnly() =>
    ExperienceEligibilityRules.compute(pets: const [], orgMembershipCount: 0);

ExperienceEligibility _orgOnly() => ExperienceEligibilityRules.compute(
  pets: const [
    Pet(
      id: '2',
      name: 'Shelter',
      species: 'Dog',
      organizationId: 'o1',
      organizationName: 'Rescue',
    ),
  ],
  orgMembershipCount: 1,
);

void main() {
  group('resolvePostLoginPath', () {
    test('guardian user with pets lands on /pc/home when onboarding done', () {
      expect(
        resolvePostLoginPath(
          eligibility: _guardianOnly(),
          pets: const [Pet(id: '1', name: 'Mine', species: 'Cat')],
          petCareOnboardingCompleted: true,
        ),
        '/pc/home',
      );
    });

    test('empty account lands on /pc/home when guardian onboarding done', () {
      expect(
        resolvePostLoginPath(
          eligibility: _guardianOnly(),
          pets: const [],
          petCareOnboardingCompleted: true,
        ),
        '/pc/home',
      );
    });

    test('empty account goes to guardian onboarding when not completed', () {
      expect(
        resolvePostLoginPath(
          eligibility: _guardianOnly(),
          pets: const [],
          petCareOnboardingCompleted: false,
        ),
        '/pc/onboarding',
      );
    });

    test('org-only user lands on /pc/home when guardian onboarding done', () {
      expect(
        resolvePostLoginPath(
          eligibility: _orgOnly(),
          pets: const [],
          petCareOnboardingCompleted: true,
          orgOnboardingCompleted: true,
        ),
        '/pc/home',
      );
    });

    test('dual-role user always lands on /pc/home when onboarding done', () {
      expect(
        resolvePostLoginPath(
          eligibility: _dual(),
          pets: const [
            Pet(id: '1', name: 'Mine', species: 'Cat'),
            Pet(
              id: '2',
              name: 'Shelter',
              species: 'Dog',
              organizationId: 'o1',
              organizationName: 'Rescue',
            ),
          ],
          petCareOnboardingCompleted: true,
        ),
        '/pc/home',
      );
    });

    test('does not restore last organisation section', () {
      expect(
        resolvePostLoginPath(
          eligibility: _dual(),
          pets: const [Pet(id: '1', name: 'Mine', species: 'Cat')],
          petCareOnboardingCompleted: true,
        ),
        '/pc/home',
      );
    });
  });

  group('post-login resolve with shell returnTo', () {
    test('root returnTo is ignored so resolve reaches /pc/home', () {
      const pets = [Pet(id: '1', name: 'Mine', species: 'Cat')];
      final returnTo = parseShellReturnTo('/');
      expect(returnTo, isNull);
      final path =
          returnTo ??
          resolvePostLoginPath(
            eligibility: _guardianOnly(),
            pets: pets,
            petCareOnboardingCompleted: true,
          );
      expect(path, '/pc/home');
    });
  });
}
