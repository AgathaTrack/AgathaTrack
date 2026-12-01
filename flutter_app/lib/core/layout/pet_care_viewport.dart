/// Shared Guardian shell viewport breakpoints (Phase 2 §16 primary actions).
class PetCareViewport {
  const PetCareViewport._();

  static const double compactBreakpoint = 600.0;

  static bool isCompact(double width) => width < compactBreakpoint;
}
