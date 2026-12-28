import 'package:flutter/material.dart';

import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

/// What an editor shows until the latest saved values are in.
class EditorLoadState extends StatelessWidget {
  const EditorLoadState({
    super.key,
    required this.failed,
    required this.onRetry,
  });

  final bool failed;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    if (!failed) {
      return Padding(
        padding: const EdgeInsets.all(24),
        child: Center(
          child: CircularProgressIndicator(semanticsLabel: l.loadingLabel),
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        CareSheetNotice(
          key: const Key('care_editor_load_error'),
          text: l.careEditLoadFailed,
          isError: true,
        ),
        TextButton(
          key: const Key('care_editor_load_retry'),
          onPressed: onRetry,
          child: Text(l.careRetry),
        ),
      ],
    );
  }
}
