import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/widgets/async_state/async_state.dart';
import '../../../../core/widgets/shell_plain_back_button.dart';
import '../../../../l10n/app_localizations.dart';
import '../controllers/care_schedule_controller.dart';

/// The pet a care item belongs to; null when there is no such care.
final _carePetIdProvider = FutureProvider.autoDispose.family<String?, String>(
  (ref, entryId) async =>
      (await ref.read(careScheduleControllerProvider).getEntry(entryId))?.petId,
);

/// Resolves the retired `/health/edit/:id` link, then opens the care itself.
class LegacyCareEditRedirectScreen extends ConsumerWidget {
  const LegacyCareEditRedirectScreen({super.key, required this.entryId});

  final String entryId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final provider = _carePetIdProvider(entryId);
    ref.listen(provider, (_, next) {
      final petId = next.valueOrNull;
      if (petId != null) context.replace('/pet/$petId/events/$entryId');
    });
    final petId = ref.watch(provider);

    return Scaffold(
      appBar: AppBar(
        leading: ShellPlainBackButton(
          onPressed: () => context.go('/pc/events'),
        ),
      ),
      body: petId.when(
        loading: () => Center(child: LabelledProgress(label: l.loadingLabel)),
        error: (_, __) => AsyncErrorState(
          title: l.loadErrorCareItem,
          onRetry: () => ref.invalidate(provider),
          retryKey: const Key('legacy_care_edit_retry'),
        ),
        data: (petId) => petId == null
            ? AsyncErrorState(title: l.entryNotFound)
            : Center(child: LabelledProgress(label: l.loadingLabel)),
      ),
    );
  }
}
