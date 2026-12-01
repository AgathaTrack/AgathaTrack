import 'package:flutter/material.dart';

import '../../../../../../l10n/app_localizations.dart';

/// Desktop sidebar chrome for health insight rows (pet detail §20).
class PetDetailDesktopGlanceColumn extends StatelessWidget {
  const PetDetailDesktopGlanceColumn({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    return Column(
      key: const Key('pet_detail_at_a_glance_column'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            l.petDetailAtAGlanceTitle,
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
        const SizedBox(height: 12),
        child,
      ],
    );
  }
}
