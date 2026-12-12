import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../../core/config/care_first_compact_flag.dart';
import '../../../../../core/layout/pet_care_viewport.dart';
import '../../../../../l10n/app_localizations.dart';
import '../../../../pet_profile/pet_profile.dart';
import '../../../domain/entities/app_experience.dart';
import '../../widgets/experience_shell_scaffold.dart';
import 'add_event_type_picker_sheet.dart';
import 'compact/care_compact_slots.dart';
import 'contracts/care_scope_contract.dart';
import 'contracts/care_scope_state.dart';
import 'pet_care_due_events_screen.dart';

/// All care route (`/pc/events`). One composition owns the header and footer
/// Add action, the dock placement and `backPath`.
///
/// Below 600 px with `careFirstCompactEnabledProvider` on, it renders the
/// compact Care composition (#2976): the compact list, then either a mounted
/// dock (02D, #2979) or the compact Add footer. Otherwise, at 600 px and above
/// or with the flag off, the existing All care screen renders unchanged.
class PetCareEventsScreen extends ConsumerWidget {
  const PetCareEventsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final petsAsync = ref.watch(petListProvider);
    final allPets = petsAsync.valueOrNull ?? const <Pet>[];
    final shellPets = PetListController().guardianShellPets(allPets);
    final isCompact = PetCareViewport.isCompact(
      MediaQuery.sizeOf(context).width,
    );
    final compactCare = isCompact && ref.watch(careFirstCompactEnabledProvider);
    final onAdd = petsAsync.hasValue
        ? () => showAddEventTypePickerSheet(context, pets: shellPets)
        : null;

    final Widget? dock;
    if (compactCare) {
      final builder = ref.watch(careCompactSlotsProvider).dock;
      final scope =
          ref.watch(careScopeControllerProvider).scope ?? const CareScope.all();
      dock = builder == null
          ? null
          : SafeArea(
              key: const Key('care_compact_dock'),
              top: false,
              child: builder(
                context,
                CareCompactDockContext(scope: scope, onAddEvent: onAdd),
              ),
            );
    } else {
      dock = null;
    }

    return ExperienceShellScaffold(
      experience: AppExperience.petCare,
      currentLocation: GoRouterState.of(context).uri.path,
      screenTitle: l.allCare,
      backPath: '/pc/home',
      contextualActions: isCompact
          ? const []
          : [
              FilledButton.icon(
                key: const Key('global_events_add_header'),
                onPressed: onAdd,
                icon: const Icon(Icons.add),
                label: Text(l.addAnEvent),
              ),
            ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(child: PetCareDueEventsScreen(compact: compactCare)),
          if (dock != null)
            dock
          else if (isCompact)
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                child: FilledButton.icon(
                  key: const Key('global_events_add_footer'),
                  onPressed: onAdd,
                  icon: const Icon(Icons.add),
                  label: Text(l.addAnEvent),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
