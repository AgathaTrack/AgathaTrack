import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/widgets/async_state/async_error_state.dart';
import '../../../../core/widgets/layout/app_content_width.dart';
import '../../../../core/widgets/async_state/labelled_progress.dart';
import '../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/core/experience/app_experience.dart';
import 'package:pet_profile_app/core/router/experience_shell_scaffold.dart';
import '../../../pet_profile/pet_profile.dart';
import '../../domain/entities/pet_access.dart';
import '../../domain/entities/share_invite.dart';
import '../pet_sharing_panel.dart';
import '../providers/share_pet_providers.dart';
import '../widgets/share_pet_owner_body.dart';
import '../widgets/share_pet_selector.dart';

/// Unified sharing screen for pet detail and bulk share entry points.
class SharePetScreen extends ConsumerStatefulWidget {
  const SharePetScreen({
    super.key,
    this.petId,
    this.initialPetIds = const [],
    this.initialPetId,
    this.prefillEmail,
    this.contactId,
  });

  /// Single-pet route: `/pet/:petId/share`.
  final String? petId;

  /// Bulk route extra: selected pet IDs.
  final List<String> initialPetIds;

  /// Optional initial selection within [initialPetIds].
  final String? initialPetId;

  final String? prefillEmail;
  final String? contactId;

  @override
  ConsumerState<SharePetScreen> createState() => _SharePetScreenState();
}

class _SharePetScreenState extends ConsumerState<SharePetScreen> {
  late List<String> _petIds;

  @override
  void initState() {
    super.initState();
    _petIds = _resolvePetIds();
    final initial = widget.initialPetId ?? widget.petId;
    if (initial != null && _petIds.contains(initial)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        ref.read(sharePetNotifierProvider(_petIds).notifier).selectPet(initial);
      });
    }
  }

  List<String> _resolvePetIds() {
    if (widget.petId != null) return [widget.petId!];
    return widget.initialPetIds;
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final petsAsync = ref.watch(sharePetListProvider(_petIds));
    final shareState = ref.watch(sharePetNotifierProvider(_petIds));

    return ExperienceShellScaffold(
      experience: AppExperience.petCare,
      currentLocation: GoRouterState.of(context).uri.path,
      screenTitle: l.sharePet,
      backPath: widget.petId != null ? '/pet/${widget.petId}' : '/pc/pets',
      child: petsAsync.when(
        loading: () => Center(child: LabelledProgress(label: l.sharePet)),
        error: (_, __) => AsyncErrorState(
          title: l.couldNotLoadSharingInfo,
          onRetry: () => ref.invalidate(allPetsIncludingOrgProvider),
          retryKey: const Key('share_pet_pets_retry'),
        ),
        data: (pets) {
          if (pets.isEmpty) {
            return Center(child: Text(l.petNotFound));
          }

          final selectedId = shareState.selectedPetId ?? pets.first.id;
          final selectedPet = pets.firstWhere(
            (p) => p.id == selectedId,
            orElse: () => pets.first,
          );
          final viewerRole = sharePetViewerRole(selectedPet);
          final accessRow = shareState.accessByPet[selectedId];
          final accessResolved =
              !shareState.isLoading && shareState.error == null;

          return SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: AppContentWidth(
              role: AppContentWidthRole.formReader,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_petIds.length > 1)
                    SharePetSelector(
                      pets: pets,
                      selectedPetId: selectedId,
                      onSelected: (id) => ref
                          .read(sharePetNotifierProvider(_petIds).notifier)
                          .selectPet(id),
                    ),
                  _SharePetBody(
                    pet: selectedPet,
                    allPetIds: _petIds,
                    viewerRole: viewerRole,
                    shareNotifier: ref.read(
                      sharePetNotifierProvider(_petIds).notifier,
                    ),
                    pendingInvites: accessResolved
                        ? (accessRow?.pendingInvites ?? const [])
                        : const [],
                    accessList: accessResolved
                        ? (accessRow?.access ?? const [])
                        : const [],
                    accessLoading: shareState.isLoading,
                    accessFailed: shareState.error != null,
                    prefillEmail: widget.prefillEmail,
                    contactId: widget.contactId,
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _SharePetBody extends ConsumerWidget {
  const _SharePetBody({
    required this.pet,
    required this.allPetIds,
    required this.viewerRole,
    required this.shareNotifier,
    required this.pendingInvites,
    required this.accessList,
    required this.accessLoading,
    required this.accessFailed,
    this.prefillEmail,
    this.contactId,
  });

  final Pet pet;
  final List<String> allPetIds;
  final PetViewerRole viewerRole;
  final SharePetNotifier shareNotifier;
  final List<ShareInvite> pendingInvites;
  final List<PetAccess> accessList;
  final bool accessLoading;
  final bool accessFailed;
  final String? prefillEmail;
  final String? contactId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    switch (viewerRole) {
      case PetViewerRole.sharedCarer:
        return FollowerSharingContent(petId: pet.id, pet: pet);
      case PetViewerRole.fosterCarer:
      case PetViewerRole.organization:
      case PetViewerRole.guardian:
      case PetViewerRole.coParent:
        final canTransfer =
            viewerRole == PetViewerRole.guardian && pet.organizationId == null;
        return SharePetOwnerBody(
          pet: pet,
          allPetIds: allPetIds,
          accessList: accessList,
          pendingInvites: pendingInvites,
          accessLoading: accessLoading,
          accessFailed: accessFailed,
          canTransferOwnership: canTransfer,
          onInviteSent: () => shareNotifier.refresh(),
          onRetryAccess: () => shareNotifier.refresh(),
          prefillEmail: prefillEmail,
          contactId: contactId,
        );
    }
  }
}
