import 'package:flutter/material.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/widgets/async_state/labelled_progress.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// Presentational first-use cookie consent banner surface.
class ConsentBannerSurface extends StatelessWidget {
  const ConsentBannerSurface({
    super.key,
    required this.l10n,
    required this.theme,
    required this.onManagePreferences,
    required this.onRejectOptional,
    required this.onAcceptAll,
    this.saving = false,
    this.saveFailed = false,
    this.savingLabel,
  });

  final AppLocalizations l10n;
  final ThemeData theme;
  final VoidCallback onManagePreferences;
  final VoidCallback onRejectOptional;
  final VoidCallback onAcceptAll;
  final bool saving;
  final bool saveFailed;
  final String? savingLabel;

  static const double _actionGap = 8;
  static const double _stackedGap = 12;
  static const double _buttonHorizontalPadding = 24;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      liveRegion: true,
      child: Material(
        color: AppColorTokens.operationsSurface,
        elevation: 6,
        shadowColor: AppColorTokens.operationsOlive.withValues(alpha: 0.28),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(
            color: AppColorTokens.operationsOlive.withValues(alpha: 0.2),
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(
                    Icons.cookie_outlined,
                    color: theme.colorScheme.primary,
                    size: 24,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Semantics(
                      header: true,
                      child: Text(
                        l10n.consentBannerTitle,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                          color: AppColorTokens.operationsInk,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                l10n.consentBannerMessage,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: AppColorTokens.body,
                ),
              ),
              const SizedBox(height: 16),
              if (saveFailed) ...[
                Semantics(
                  liveRegion: true,
                  child: Text(
                    l10n.consentPreferencesSaveFailed,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.error,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              if (saving)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: LabelledProgress(
                    label: savingLabel ?? l10n.consentBannerSaving,
                    size: 28,
                  ),
                )
              else
                LayoutBuilder(
                  builder: (context, constraints) {
                    return _ConsentBannerActions(
                      maxWidth: constraints.maxWidth,
                      textScaler: MediaQuery.textScalerOf(context),
                      theme: theme,
                      acceptLabel: l10n.consentAcceptAll,
                      rejectLabel: l10n.consentRejectOptional,
                      manageLabel: l10n.consentManagePreferences,
                      onAcceptAll: onAcceptAll,
                      onRejectOptional: onRejectOptional,
                      onManagePreferences: onManagePreferences,
                    );
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ConsentBannerActions extends StatelessWidget {
  const _ConsentBannerActions({
    required this.maxWidth,
    required this.textScaler,
    required this.theme,
    required this.acceptLabel,
    required this.rejectLabel,
    required this.manageLabel,
    required this.onAcceptAll,
    required this.onRejectOptional,
    required this.onManagePreferences,
  });

  final double maxWidth;
  final TextScaler textScaler;
  final ThemeData theme;
  final String acceptLabel;
  final String rejectLabel;
  final String manageLabel;
  final VoidCallback onAcceptAll;
  final VoidCallback onRejectOptional;
  final VoidCallback onManagePreferences;

  static const double _actionGap = ConsentBannerSurface._actionGap;
  static const double _stackedGap = ConsentBannerSurface._stackedGap;
  static const double _buttonHorizontalPadding =
      ConsentBannerSurface._buttonHorizontalPadding;

  @override
  Widget build(BuildContext context) {
    final labelStyle = theme.textTheme.labelLarge;
    final accept = _actionButton(
      label: acceptLabel,
      onPressed: onAcceptAll,
      filled: true,
      labelStyle: labelStyle,
    );
    final reject = _actionButton(
      label: rejectLabel,
      onPressed: onRejectOptional,
      filled: false,
      labelStyle: labelStyle,
    );
    final manage = _actionButton(
      label: manageLabel,
      onPressed: onManagePreferences,
      filled: false,
      labelStyle: labelStyle,
    );

    if (_preferStacked(labelStyle)) {
      return _stacked(accept, reject, manage);
    }

    final widths = [
      _buttonContentWidth(acceptLabel, labelStyle),
      _buttonContentWidth(rejectLabel, labelStyle),
      _buttonContentWidth(manageLabel, labelStyle),
    ];
    final total = widths.fold<double>(0, (a, b) => a + b) + _actionGap * 2;

    if (total > maxWidth) {
      return _stacked(accept, reject, manage);
    }

    final flexSum = widths
        .map((w) => (w * 1000).round().clamp(1, 100000))
        .toList();

    return Row(
      children: [
        Expanded(flex: flexSum[0], child: accept),
        const SizedBox(width: _actionGap),
        Expanded(flex: flexSum[1], child: reject),
        const SizedBox(width: _actionGap),
        Expanded(flex: flexSum[2], child: manage),
      ],
    );
  }

  bool _preferStacked(TextStyle? labelStyle) {
    if (textScaler.scale(14) > 14.01) {
      return true;
    }
    return false;
  }

  Widget _stacked(Widget accept, Widget reject, Widget manage) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        accept,
        const SizedBox(height: _stackedGap),
        reject,
        const SizedBox(height: _stackedGap),
        manage,
      ],
    );
  }

  double _buttonContentWidth(String label, TextStyle? labelStyle) {
    final textWidth = _measureLabel(label, labelStyle);
    return (textWidth + _buttonHorizontalPadding * 2).clamp(
      48,
      double.infinity,
    );
  }

  double _measureLabel(String label, TextStyle? labelStyle) {
    final painter = TextPainter(
      text: TextSpan(text: label, style: labelStyle),
      textDirection: TextDirection.ltr,
      textScaler: textScaler,
      maxLines: 1,
    )..layout();
    return painter.width;
  }

  Widget _actionButton({
    required String label,
    required VoidCallback onPressed,
    required bool filled,
    required TextStyle? labelStyle,
  }) {
    final style = filled ? _filledStyle() : _outlinedStyle();
    final child = Text(
      label,
      maxLines: 1,
      softWrap: false,
      textAlign: TextAlign.center,
      style: labelStyle,
    );
    if (filled) {
      return FilledButton(onPressed: onPressed, style: style, child: child);
    }
    return OutlinedButton(onPressed: onPressed, style: style, child: child);
  }

  ButtonStyle _outlinedStyle() {
    return OutlinedButton.styleFrom(
      foregroundColor: AppColorTokens.operationsOlive,
      side: const BorderSide(color: AppColorTokens.operationsOlive),
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: _buttonHorizontalPadding),
    );
  }

  ButtonStyle _filledStyle() {
    return FilledButton.styleFrom(
      backgroundColor: AppColorTokens.operationsOlive,
      foregroundColor: AppColorTokens.inverse,
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: _buttonHorizontalPadding),
    );
  }
}
