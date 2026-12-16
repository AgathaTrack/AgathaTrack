import 'package:flutter/material.dart';

import '../../../../core/branding/logo_assets.dart';
import '../../../../core/theme/app_color_tokens.dart';
import '../../../../l10n/app_localizations.dart';

/// Wide outlined title capsule for Pet Care compact shell (&lt;600px).
class PetCareCompactShellTitleCapsule extends StatelessWidget {
  const PetCareCompactShellTitleCapsule({
    super.key,
    required this.title,
    required this.isRoot,
    required this.onBackPressed,
    this.backButtonKey,
    this.titleSemanticsIdentifier,
  });

  static const capsuleMinHeight = 48.0;
  static const outerHorizontalInset = 16.0;
  static const gapToTrailingActions = 8.0;

  final String title;
  final bool isRoot;
  final VoidCallback onBackPressed;
  final Key? backButtonKey;
  final String? titleSemanticsIdentifier;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l = AppLocalizations.of(context)!;
    final borderColor = theme.colorScheme.outlineVariant;

    return Padding(
      padding: const EdgeInsetsDirectional.only(end: gapToTrailingActions),
      child: Semantics(
        identifier: titleSemanticsIdentifier,
        container: true,
        child: DecoratedBox(
          key: const Key('pet_care_compact_title_capsule'),
          decoration: BoxDecoration(
            color: AppColorTokens.background,
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: borderColor),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: capsuleMinHeight),
            child: Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(4, 0, 12, 0),
              child: Row(
                children: [
                  if (isRoot)
                    _RootMarkWell()
                  else
                    _BackWell(
                      backButtonKey: backButtonKey,
                      tooltip: l.goBack,
                      onPressed: onBackPressed,
                    ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: Semantics(
                        header: true,
                        label: title,
                        child: Text(
                          title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w600,
                            color: AppColorTokens.heading,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _RootMarkWell extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: Container(
        width: 40,
        height: 40,
        alignment: Alignment.center,
        decoration: const BoxDecoration(
          color: AppColorTokens.petCareSoft,
          shape: BoxShape.circle,
        ),
        child: Image.asset(
          LogoAssets.careMarkPng(),
          width: 24,
          height: 24,
          fit: BoxFit.contain,
        ),
      ),
    );
  }
}

class _BackWell extends StatelessWidget {
  const _BackWell({
    required this.backButtonKey,
    required this.tooltip,
    required this.onPressed,
  });

  final Key? backButtonKey;
  final String tooltip;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColorTokens.petCareSoft,
      shape: const CircleBorder(),
      clipBehavior: Clip.antiAlias,
      child: IconButton(
        key: backButtonKey ?? const Key('experience_back_button'),
        tooltip: tooltip,
        onPressed: onPressed,
        icon: const Icon(Icons.arrow_back),
        constraints: const BoxConstraints.tightFor(width: 48, height: 48),
      ),
    );
  }
}
