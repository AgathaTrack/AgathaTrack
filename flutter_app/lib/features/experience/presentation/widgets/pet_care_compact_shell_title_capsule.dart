import 'package:flutter/material.dart';

import '../../../../core/theme/app_color_tokens.dart';
import '../../../../core/widgets/care_mark.dart';
import '../../../../core/widgets/shell_plain_back_button.dart';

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
    final borderColor = theme.colorScheme.outlineVariant;

    return Padding(
      padding: const EdgeInsetsDirectional.only(end: gapToTrailingActions),
      child: Semantics(
        explicitChildNodes: true,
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
                    ShellPlainBackButton(
                      buttonKey: backButtonKey,
                      titleAlignedLeadingSlot: true,
                      onPressed: onBackPressed,
                    ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: Semantics(
                        identifier: titleSemanticsIdentifier,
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
    return const ExcludeSemantics(
      child: SizedBox(
        width: ShellPlainBackButton.capsuleLeadingSlotWidth,
        height: ShellPlainBackButton.touchSize,
        child: Center(child: CareMark(size: 24)),
      ),
    );
  }
}
