import 'package:flutter/material.dart';

import 'care_surface_tokens.dart';

/// Section heading on the page canvas, above its content group (system.md
/// §8.1). Pass [onToggle] to make the whole row a disclosure.
///
/// Titles start and chevrons end on the page inset, so sections stay aligned
/// whether they are static, collapsed or expanded.
class CareSectionHeader extends StatelessWidget {
  const CareSectionHeader({
    super.key,
    required this.title,
    required this.semanticsIdentifier,
    this.expanded = false,
    this.onToggle,
    this.toggleKey,
    this.toggleHint,
  });

  final String title;
  final String semanticsIdentifier;
  final bool expanded;

  /// Null renders a static heading without a chevron.
  final VoidCallback? onToggle;
  final Key? toggleKey;
  final String? toggleHint;

  @override
  Widget build(BuildContext context) {
    final onToggle = this.onToggle;
    final content = ConstrainedBox(
      constraints: BoxConstraints(
        minHeight: onToggle == null ? 0 : CareSurfaceTokens.rowMinHeight,
      ),
      child: Padding(
        padding: onToggle == null
            ? CareSurfaceTokens.staticSectionHeaderPadding
            : CareSurfaceTokens.sectionHeaderPadding,
        child: Row(
          children: [
            Expanded(
              child: Text(
                title,
                style: Theme.of(
                  context,
                ).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w600),
              ),
            ),
            if (onToggle != null)
              ExcludeSemantics(
                child: Icon(expanded ? Icons.expand_less : Icons.expand_more),
              ),
          ],
        ),
      ),
    );

    if (onToggle == null) {
      return Semantics(
        header: true,
        identifier: semanticsIdentifier,
        child: content,
      );
    }

    return Semantics(
      header: true,
      button: true,
      expanded: expanded,
      identifier: semanticsIdentifier,
      hint: toggleHint,
      // Own Material: the page canvas would otherwise paint over the focus,
      // hover and press highlight.
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(key: toggleKey, onTap: onToggle, child: content),
      ),
    );
  }
}
