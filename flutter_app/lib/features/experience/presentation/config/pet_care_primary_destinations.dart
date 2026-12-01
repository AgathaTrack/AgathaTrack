import 'package:flutter/material.dart';

import '../../../../core/router/pet_care_nav_paths.dart';
import '../../../../l10n/app_localizations.dart';

/// Shared Guardian primary navigation destinations for compact bottom bar,
/// medium navigation rail, and expanded sidebar (phase 3).
class PetCarePrimaryDestination {
  const PetCarePrimaryDestination({
    required this.route,
    required this.icon,
    required this.selectedIcon,
    required this.labelBuilder,
    required this.shortLabelBuilder,
  });

  final String route;
  final IconData icon;
  final IconData selectedIcon;
  final String Function(AppLocalizations l) labelBuilder;
  final String Function(AppLocalizations l) shortLabelBuilder;
}

/// Route detection, breakpoints, and destination metadata for Guardian shell nav.
class PetCarePrimaryDestinations {
  const PetCarePrimaryDestinations._();

  static const compactBreakpoint = 600.0;
  static const expandedBreakpoint = 840.0;

  static const routes = [
    '/pc/home',
    '/pc/pets',
    '/pc/events',
    '/pc/people',
    '/account',
  ];

  static bool isCompact(double width) => width < compactBreakpoint;

  static bool isMedium(double width) =>
      width >= compactBreakpoint && width < expandedBreakpoint;

  static bool isExpanded(double width) => width >= expandedBreakpoint;

  /// Whether [path] belongs to the Guardian (My Pets) workspace.
  static bool supports(String path) {
    if (path.startsWith('/o/')) return false;
    if (path == '/pc/onboarding' || path.startsWith('/pc/onboarding/')) {
      return false;
    }
    if (path == '/pc/away' || path.startsWith('/pc/away/')) {
      return true;
    }
    return path.startsWith('/pc/') ||
        path.startsWith('/pet/') ||
        path == '/add' ||
        path.startsWith('/edit/') ||
        path == '/account' ||
        path.startsWith('/account/') ||
        path.startsWith('/health');
  }

  /// Exact-match primary tab roots (no back control).
  static bool isPrimarySectionRoot(String path) => routes.contains(path);

  static int indexFor(String path) {
    if (path == '/account' ||
        (path.startsWith('/account/') && !_isPeopleLegacyAccountPath(path))) {
      return 4;
    }
    if (_isPeoplePath(path)) return 3;
    if (_isCarePath(path)) return 2;
    if (_isPetsPath(path)) return 1;
    return 0;
  }

  static bool _isPeoplePath(String path) {
    if (path == '/pc/people' || path.startsWith('/pc/people/')) return true;
    if (path == '/pc/vets' || path.startsWith('/pc/vets/')) return true;
    return _isPeopleLegacyAccountPath(path);
  }

  static bool _isPeopleLegacyAccountPath(String path) {
    if (path == '/account/people') return true;
    return path.startsWith('/account/people/');
  }

  static bool _isCarePath(String path) => isPetCareActionsNavPath(path);

  static bool _isPetsPath(String path) {
    if (path == '/pc/pets' || path.startsWith('/pc/pets/')) return true;
    if (path == '/add' || path.startsWith('/add')) return true;
    if (RegExp(r'^/edit/').hasMatch(path)) return true;
    return path.startsWith('/pet/');
  }

  static List<PetCarePrimaryDestination> destinations() => const [
    PetCarePrimaryDestination(
      route: '/pc/home',
      icon: Icons.home_outlined,
      selectedIcon: Icons.home,
      labelBuilder: _dashboardLabel,
      shortLabelBuilder: _dashboardShortLabel,
    ),
    PetCarePrimaryDestination(
      route: '/pc/pets',
      icon: Icons.pets_outlined,
      selectedIcon: Icons.pets,
      labelBuilder: _petsLabel,
      shortLabelBuilder: _petsShortLabel,
    ),
    PetCarePrimaryDestination(
      route: '/pc/events',
      icon: Icons.favorite_border,
      selectedIcon: Icons.favorite,
      labelBuilder: _careLabel,
      shortLabelBuilder: _careShortLabel,
    ),
    PetCarePrimaryDestination(
      route: '/pc/people',
      icon: Icons.groups_outlined,
      selectedIcon: Icons.groups,
      labelBuilder: _peopleLabel,
      shortLabelBuilder: _peopleShortLabel,
    ),
    PetCarePrimaryDestination(
      route: '/account',
      icon: Icons.settings_outlined,
      selectedIcon: Icons.settings,
      labelBuilder: _accountLabel,
      shortLabelBuilder: _accountShortLabel,
    ),
  ];

  static String _dashboardLabel(AppLocalizations l) => l.dashboardNavLabel;
  static String _dashboardShortLabel(AppLocalizations l) =>
      l.dashboardNavLabelShort;
  static String _petsLabel(AppLocalizations l) => l.petsNavLabel;
  static String _petsShortLabel(AppLocalizations l) => l.petsNavLabelShort;
  static String _careLabel(AppLocalizations l) => l.careNavLabel;
  static String _careShortLabel(AppLocalizations l) => l.careNavLabelShort;
  static String _peopleLabel(AppLocalizations l) => l.peopleNavLabel;
  static String _peopleShortLabel(AppLocalizations l) => l.peopleNavLabelShort;
  static String _accountLabel(AppLocalizations l) => l.accountTitle;
  static String _accountShortLabel(AppLocalizations l) =>
      l.accountNavLabelShort;

  /// Stable semantics identifier for E2E (`flt-semantics-identifier` on web).
  static String semanticsIdentifier(String route) {
    switch (route) {
      case '/pc/home':
        return 'pet_care_nav_dashboard';
      case '/pc/pets':
        return 'pet_care_nav_pets';
      case '/pc/events':
        return 'pet_care_nav_care';
      case '/pc/people':
        return 'pet_care_nav_people';
      case '/account':
        return 'pet_care_nav_account';
      default:
        return 'pet_care_nav_unknown';
    }
  }
}
