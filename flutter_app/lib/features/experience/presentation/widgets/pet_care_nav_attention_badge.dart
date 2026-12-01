import 'package:flutter/material.dart';

import '../../../../core/theme/app_color_tokens.dart';
import '../../../../l10n/app_localizations.dart';

/// Numeric badge for Guardian Care (Actions) primary nav — FR-CR-2.
///
/// Counts due-today and overdue Today slots ([careActionsAttentionCountProvider]).
/// Contextual plum-on-white styling — not semantic error red (D-CIE-024 / §6).
class PetCareNavAttentionBadge extends StatelessWidget {
  const PetCareNavAttentionBadge({
    super.key,
    required this.count,
    required this.child,
  });

  final int count;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (count <= 0) return child;
    final l = AppLocalizations.of(context)!;
    final label = count > 99 ? '99+' : '$count';
    return Semantics(
      label: l.careNavAttentionBadgeSemantics(count),
      child: Badge(
        key: const Key('pet_care_nav_attention_badge'),
        backgroundColor: AppColorTokens.careNavAttentionBadgeFill,
        textColor: AppColorTokens.careNavAttentionBadgeLabel,
        label: Text(label),
        child: child,
      ),
    );
  }
}
