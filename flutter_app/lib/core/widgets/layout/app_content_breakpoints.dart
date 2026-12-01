/// Shared maximum readable widths for desktop and expanded layouts (audit §20).
abstract final class AppContentBreakpoints {
  static const double compactMax = 599;
  static const double expandedMin = 840;
  static const double largeMin = 1200;

  /// Forms and readers (invite fields, account utilities, share invite).
  static const double formReaderMaxWidth = 560;

  /// List/detail and dashboard columns (pet detail, guardian desk).
  static const double listDetailMaxWidth = 1120;

  /// Utility hubs (Account, Help-style scroll pages).
  static const double utilityHubMaxWidth = 760;
}

enum AppContentWidthRole { formReader, listDetail, utilityHub }

double maxWidthForAppContentRole(AppContentWidthRole role) {
  return switch (role) {
    AppContentWidthRole.formReader => AppContentBreakpoints.formReaderMaxWidth,
    AppContentWidthRole.listDetail => AppContentBreakpoints.listDetailMaxWidth,
    AppContentWidthRole.utilityHub => AppContentBreakpoints.utilityHubMaxWidth,
  };
}
