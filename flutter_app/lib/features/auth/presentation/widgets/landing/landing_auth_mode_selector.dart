import 'dart:ui' show SemanticsRole;

import 'package:flutter/material.dart';

import '../../../../../core/theme/app_color_tokens.dart';

class LandingAuthModeSelector extends StatelessWidget {
  const LandingAuthModeSelector({
    super.key,
    required this.controller,
    required this.signInLabel,
    required this.createAccountLabel,
    required this.onChanged,
  });

  static const horizontalKey = Key('landing_auth_mode_horizontal');
  static const stackedKey = Key('landing_auth_mode_stacked');
  static const signInKey = Key('landing_auth_mode_sign_in');
  static const createAccountKey = Key('landing_auth_mode_create_account');

  final TabController controller;
  final String signInLabel;
  final String createAccountLabel;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final baseStyle = theme.textTheme.labelMedium!;

    return Semantics(
      role: SemanticsRole.tabBar,
      container: true,
      explicitChildNodes: true,
      child: Material(
        color: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: const BorderSide(color: AppColorTokens.landingLine),
        ),
        clipBehavior: Clip.antiAlias,
        child: AnimatedBuilder(
          animation: controller,
          builder: (context, _) {
            return LayoutBuilder(
              builder: (context, constraints) {
                final stacked = !_labelsFitTwoLines(
                  context: context,
                  maxWidth: constraints.maxWidth,
                  style: baseStyle.copyWith(fontWeight: FontWeight.w700),
                );
                final buttons = [
                  _AuthModeButton(
                    semanticKey: signInKey,
                    label: signInLabel,
                    selected: controller.index == 0,
                    onPressed: () => _select(0),
                  ),
                  _AuthModeButton(
                    semanticKey: createAccountKey,
                    label: createAccountLabel,
                    selected: controller.index == 1,
                    onPressed: () => _select(1),
                  ),
                ];

                if (stacked) {
                  return Column(
                    key: stackedKey,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      buttons.first,
                      const ExcludeSemantics(
                        child: Divider(
                          height: 1,
                          thickness: 1,
                          color: AppColorTokens.landingLine,
                        ),
                      ),
                      buttons.last,
                    ],
                  );
                }

                return IntrinsicHeight(
                  child: Row(
                    key: horizontalKey,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(child: buttons.first),
                      const ExcludeSemantics(
                        child: VerticalDivider(
                          width: 1,
                          thickness: 1,
                          color: AppColorTokens.landingLine,
                        ),
                      ),
                      Expanded(child: buttons.last),
                    ],
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }

  bool _labelsFitTwoLines({
    required BuildContext context,
    required double maxWidth,
    required TextStyle style,
  }) {
    if (!maxWidth.isFinite) return true;
    // Match `TextButton` horizontal padding (4px per side).
    const horizontalTextPadding = 8.0;
    final textWidth = ((maxWidth - 1) / 2) - horizontalTextPadding;
    if (textWidth <= 0) return false;

    return [signInLabel, createAccountLabel].every((label) {
      final painter = TextPainter(
        text: TextSpan(text: label, style: style),
        textAlign: TextAlign.center,
        textDirection: Directionality.of(context),
        textScaler: MediaQuery.textScalerOf(context),
        locale: Localizations.localeOf(context),
        maxLines: 2,
      )..layout(maxWidth: textWidth);
      if (painter.didExceedMaxLines) return false;
      for (final line in painter.computeLineMetrics()) {
        if (line.width > textWidth + 0.5) return false;
      }
      return true;
    });
  }

  void _select(int index) {
    if (controller.index != index) {
      controller.animateTo(index);
    }
    onChanged();
  }
}

class _AuthModeButton extends StatelessWidget {
  const _AuthModeButton({
    required this.semanticKey,
    required this.label,
    required this.selected,
    required this.onPressed,
  });

  final Key semanticKey;
  final String label;
  final bool selected;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final foreground = selected
        ? AppColorTokens.petCarePrimary
        : AppColorTokens.landingInkSoft;

    return Semantics(
      key: semanticKey,
      role: SemanticsRole.tab,
      selected: selected,
      inMutuallyExclusiveGroup: true,
      label: label,
      onTap: onPressed,
      excludeSemantics: true,
      child: TextButton(
        onPressed: onPressed,
        style: TextButton.styleFrom(
          foregroundColor: foreground,
          minimumSize: const Size(0, 48),
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
          shape: const RoundedRectangleBorder(),
          tapTargetSize: MaterialTapTargetSize.padded,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              label,
              textAlign: TextAlign.center,
              softWrap: true,
              style: theme.textTheme.labelMedium?.copyWith(
                color: foreground,
                fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
              ),
            ),
            const SizedBox(height: 7),
            AnimatedContainer(
              duration: const Duration(milliseconds: 150),
              width: 40,
              height: 3,
              decoration: BoxDecoration(
                color: selected
                    ? AppColorTokens.petCarePrimary
                    : Colors.transparent,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
