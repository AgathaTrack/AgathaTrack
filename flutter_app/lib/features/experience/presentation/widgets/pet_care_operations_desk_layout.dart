import 'package:flutter/material.dart';

import '../../../../core/theme/app_color_tokens.dart';
import '../../../../core/widgets/layout/app_content_breakpoints.dart';

/// Presentation shell for the guardian's dashboard sections.
///
/// Sections stack in a single column at every viewport width. The content box
/// is capped at [maxContentWidth] and floats to the start edge, so the gutter
/// next to the navigation is supplied by the parent page padding.
///
/// It only changes layout and surface hierarchy; data, actions, and section
/// semantics remain owned by the existing Guardian dashboard widgets.
class PetCareOperationsDeskLayout extends StatelessWidget {
  const PetCareOperationsDeskLayout({
    super.key,
    required this.petsSection,
    required this.eventsSection,
    this.todayOrientation,
    this.contextualSection,
    this.absenceSection,
    this.vetsSection,
    this.fosteringSection,
  });

  /// Canonical max width for the guardian dashboard content grid (D-desk-7).
  static const maxContentWidth = AppContentBreakpoints.listDetailMaxWidth;

  /// "Today" title and factual care summary — leads the dashboard.
  final Widget? todayOrientation;

  /// Agatha / milestone slot below core care sections (§11 hierarchy).
  final Widget? contextualSection;
  final Widget petsSection;
  final Widget eventsSection;
  final Widget? absenceSection;
  final Widget? vetsSection;
  final Widget? fosteringSection;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: ConstrainedBox(
        key: const Key('pet_care_operations_desk_content'),
        constraints: const BoxConstraints(maxWidth: maxContentWidth),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (todayOrientation != null) todayOrientation!,
            eventsSection,
            const SizedBox(height: 28),
            PetCareDeskSectionCard(
              key: const Key('pet_care_desk_primary_section_card'),
              showSurface: false,
              child: petsSection,
            ),
            if (absenceSection != null) ...[
              const SizedBox(height: 28),
              absenceSection!,
            ],
            if (vetsSection != null) ...[
              const SizedBox(height: 28),
              vetsSection!,
            ],
            if (fosteringSection != null) ...[
              const SizedBox(height: 28),
              fosteringSection!,
            ],
            if (contextualSection != null) ...[
              const SizedBox(height: 28),
              contextualSection!,
            ],
          ],
        ),
      ),
    );
  }
}

class PetCareDeskSectionCard extends StatelessWidget {
  const PetCareDeskSectionCard({
    super.key,
    required this.child,
    this.tint,
    this.showSurface = true,
  });

  final Widget child;
  final Color? tint;
  final bool showSurface;

  @override
  Widget build(BuildContext context) {
    if (!showSurface) return child;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: tint ?? AppColorTokens.surface,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
        child: child,
      ),
    );
  }
}
