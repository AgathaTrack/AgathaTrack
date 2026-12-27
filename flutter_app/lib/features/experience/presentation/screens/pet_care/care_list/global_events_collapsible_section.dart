import 'package:flutter/material.dart';

import '../../../../../../l10n/app_localizations.dart';
import '../../../../../pet_care/pet_care.dart';

/// Collapsed-by-default section on the care lists: Paused, Closed, and the
/// compact Care suggestions and safeguards.
class GlobalEventsCollapsibleSection extends StatelessWidget {
  const GlobalEventsCollapsibleSection({
    super.key,
    required this.sectionKey,
    required this.semanticsIdentifier,
    required this.title,
    required this.count,
    required this.expanded,
    required this.onToggle,
    required this.children,
  });

  final Key sectionKey;
  final String semanticsIdentifier;
  final String title;
  final int count;
  final bool expanded;
  final VoidCallback onToggle;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    if (count == 0) return const SizedBox.shrink();

    return Column(
      key: sectionKey,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        CareSectionHeader(
          title: l.globalEventsLifecycleSection(title, count),
          semanticsIdentifier: semanticsIdentifier,
          toggleKey: Key('${semanticsIdentifier}_toggle'),
          toggleHint: expanded
              ? l.globalEventsHideSection(title)
              : l.globalEventsShowSection(title),
          expanded: expanded,
          onToggle: onToggle,
        ),
        if (expanded) ...children,
      ],
    );
  }
}
