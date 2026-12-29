import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../../core/theme/app_color_tokens.dart';
import '../../../../core/utils/calendar_date.dart';
import '../../../../l10n/app_localizations.dart';

/// Spoken form of the temporary-care marker, appended to the pet tile label.
String temporaryCareSemanticsLabel(BuildContext context, DateTime until) {
  final locale = resolvePresentationDateLocale(
    Localizations.localeOf(context).toString(),
  );
  return AppLocalizations.of(
    context,
  )!.petTileTemporaryCareSemantics(DateFormat.MMMMd(locale).format(until));
}

/// Coloured border around a pet card the viewer holds as a temporary carer.
///
/// Sits inside the selection outline when the card is also selected, so both
/// stay visible.
class TemporaryCareBorder extends StatelessWidget {
  const TemporaryCareBorder({
    super.key,
    required this.selected,
    required this.child,
  });

  final bool selected;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.all(selected ? 2 : 0),
      foregroundDecoration: BoxDecoration(
        border: Border.all(color: AppColorTokens.temporaryCare, width: 3),
        borderRadius: BorderRadius.circular(selected ? 10 : 12),
      ),
      child: child,
    );
  }
}

/// Solid pill on the photo giving the last day of temporary care.
class TemporaryCarePill extends StatelessWidget {
  const TemporaryCarePill({super.key, required this.until});

  final DateTime until;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final locale = resolvePresentationDateLocale(
      Localizations.localeOf(context).toString(),
    );
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColorTokens.temporaryCare,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            l.petTileTemporaryCareUntil(DateFormat.MMMd(locale).format(until)),
            maxLines: 1,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
              color: AppColorTokens.inverse,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ),
    );
  }
}
