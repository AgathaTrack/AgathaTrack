import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/widgets/async_state/async_state.dart';
import '../../../../core/widgets/shell_plain_back_button.dart';
import '../../../../l10n/app_localizations.dart';
import '../../../auth/auth.dart';
import '../../../pet_profile/pet_profile.dart';
import '../../application/people_api_exception.dart';
import '../../application/people_commands.dart';
import '../../application/people_providers.dart';
import '../../domain/entities/household.dart';
import '../../domain/entities/household_invite.dart';
import '../../domain/entities/roster.dart';
import '../../domain/repositories/people_repository.dart';
import 'household_invite_member_sheet.dart';
import 'household_rename_dialog.dart';
import 'household_member_removal_dialog.dart';
import 'household_tier_labels.dart';

class HouseholdDetailPage extends ConsumerWidget {
  const HouseholdDetailPage({
    super.key,
    required this.householdId,
    this.embedded = false,
  });

  final String householdId;
  final bool embedded;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final detailAsync = ref.watch(householdDetailProvider(householdId));
    final roster = ref.watch(rosterProvider).valueOrNull;
    Widget pane(Widget child) => embedded
        ? child
        : Scaffold(
            appBar: AppBar(
              title: Text(l.householdsTitle),
              leading: ShellPlainBackButton(
                onPressed: () => context.go('/pc/people/households'),
              ),
            ),
            body: child,
          );

    void retryDetail() {
      ref.invalidate(householdDetailProvider(householdId));
      ref.invalidate(peopleHouseholdsProvider);
      ref.read(rosterProvider.notifier).refresh();
    }

    return detailAsync.when(
      loading: () => pane(const Center(child: CircularProgressIndicator())),
      error: (_, __) => pane(
        AsyncErrorState(
          title: l.peopleListLoadError,
          onRetry: retryDetail,
          retryKey: const Key('household_detail_retry'),
        ),
      ),
      data: (household) {
        if (household == null) {
          return pane(
            Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                AsyncErrorState(title: l.peopleDetailNotFound, detail: null),
                TextButton(
                  key: const Key('household_detail_back_to_households'),
                  onPressed: () => context.go('/pc/people/households'),
                  child: Text(l.peopleBackToHouseholds),
                ),
              ],
            ),
          );
        }
        return _HouseholdDetailBody(
          household: household,
          roster: roster,
          embedded: embedded,
        );
      },
    );
  }
}

class _HouseholdDetailBody extends ConsumerStatefulWidget {
  const _HouseholdDetailBody({
    required this.household,
    required this.roster,
    required this.embedded,
  });

  final Household household;
  final Roster? roster;
  final bool embedded;

  @override
  ConsumerState<_HouseholdDetailBody> createState() =>
      _HouseholdDetailBodyState();
}

class _HouseholdDetailBodyState extends ConsumerState<_HouseholdDetailBody> {
  bool _busy = false;

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  List<HouseholdInvite> _pendingInvites() {
    final roster = widget.roster;
    if (roster == null) return const [];
    return roster.pendingInvites
        .where(
          (i) =>
              i.source == 'household' && i.householdId == widget.household.id,
        )
        .toList();
  }

  Future<void> _rename() async {
    final l = AppLocalizations.of(context)!;
    final name = await showHouseholdRenameDialog(
      context,
      initialName: widget.household.name,
    );
    if (name == null) return;
    setState(() => _busy = true);
    try {
      await ref
          .read(peopleCommandsProvider)
          .renameHousehold(householdId: widget.household.id, name: name);
      ref.invalidate(householdDetailProvider(widget.household.id));
    } catch (_) {
      _snack(l.peopleSaveError);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _togglePet(String petId, bool include) async {
    final l = AppLocalizations.of(context)!;
    final current = widget.household.pets.map((p) => p.petId).toSet();
    if (include) {
      current.add(petId);
    } else {
      current.remove(petId);
    }
    setState(() => _busy = true);
    try {
      await ref
          .read(peopleCommandsProvider)
          .setHouseholdPets(
            householdId: widget.household.id,
            petIds: current.toList(),
          );
      ref.invalidate(householdDetailProvider(widget.household.id));
    } catch (_) {
      _snack(l.peopleSaveError);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _revokeInvite(HouseholdInvite invite) async {
    final l = AppLocalizations.of(context)!;
    setState(() => _busy = true);
    try {
      await ref
          .read(peopleCommandsProvider)
          .revokeHouseholdInvite(
            householdId: widget.household.id,
            inviteId: invite.id,
          );
    } catch (_) {
      _snack(l.peopleSaveError);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _editMember(HouseholdMember member) async {
    final l = AppLocalizations.of(context)!;
    var tier = member.tier;
    var organiser = member.isOrganiser;
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => AlertDialog(
          title: Text(member.displayName),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              RadioListTile<String>(
                value: 'full_access',
                groupValue: tier,
                onChanged: organiser ? null : (v) => setState(() => tier = v!),
                title: Text(l.householdFullAccessLabel),
              ),
              RadioListTile<String>(
                value: 'can_log_care',
                groupValue: tier,
                onChanged: organiser ? null : (v) => setState(() => tier = v!),
                title: Text(l.householdCanLogCareLabel),
              ),
              CheckboxListTile(
                value: organiser,
                onChanged: (v) => setState(() {
                  organiser = v == true;
                  if (organiser) tier = 'full_access';
                }),
                title: Text(l.peopleHouseholdInviteOrganiserLabel),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(l.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(l.save),
            ),
          ],
        ),
      ),
    );
    if (saved != true || !mounted) return;
    try {
      await ref
          .read(peopleCommandsProvider)
          .patchHouseholdMember(
            householdId: widget.household.id,
            memberUserId: member.userId,
            accessTier: organiser ? 'full_access' : tier,
            isOrganiser: organiser,
          );
      ref.invalidate(householdDetailProvider(widget.household.id));
    } on PeopleApiException catch (_) {
      _snack(l.peopleSaveError);
    } catch (_) {
      _snack(l.peopleSaveError);
    }
  }

  Future<void> _removeMember({
    required HouseholdMember member,
    required bool removingSelf,
  }) async {
    final l = AppLocalizations.of(context)!;
    HouseholdMemberRemovalPreview? preview;
    try {
      preview = await ref
          .read(peopleCommandsProvider)
          .memberRemovalPreview(
            householdId: widget.household.id,
            memberUserId: member.userId,
          );
    } catch (_) {
      _snack(l.peopleRemoveError);
      return;
    }
    if (!mounted) return;

    final successors = widget.household.members
        .where((m) => m.userId != member.userId)
        .toList();
    final result = await showHouseholdMemberRemovalDialog(
      context: context,
      preview: preview,
      successorCandidates: successors,
      removingSelf: removingSelf,
    );
    if (result == null || !mounted) return;

    setState(() => _busy = true);
    try {
      await ref
          .read(peopleCommandsProvider)
          .removeHouseholdMember(
            householdId: widget.household.id,
            memberUserId: member.userId,
            removeAllAccessToMyPets:
                result.choice == HouseholdRemovalChoice.allAccess,
            successorUserId: result.successorUserId,
          );
      if (removingSelf && mounted) {
        context.go('/pc/people/households');
      } else {
        ref.invalidate(householdDetailProvider(widget.household.id));
      }
    } catch (_) {
      _snack(l.peopleRemoveError);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final household = widget.household;
    final authUserId = ref.watch(authProvider).user?.id;
    final myMember = household.members
        .where((m) => m.isYou || m.userId == authUserId)
        .firstOrNull;
    final petsAsync = ref.watch(petListProvider);
    final myPets = petsAsync.valueOrNull ?? const <Pet>[];
    final petsReady = petsAsync.hasValue && !petsAsync.hasError;

    final content = ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                household.name,
                style: Theme.of(context).textTheme.headlineSmall,
              ),
            ),
            if (household.myIsOrganiser)
              IconButton(
                key: const Key('household_rename'),
                tooltip: l.peopleHouseholdRenameTitle,
                onPressed: _busy ? null : _rename,
                icon: const Icon(Icons.edit_outlined),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          householdTierLabel(
            l,
            household.myTier,
            organiser: household.myIsOrganiser,
          ),
        ),
        const SizedBox(height: 24),
        Text(
          l.peopleHouseholdMembersTitle,
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        for (final member in household.members)
          ListTile(
            key: Key('household_member_${member.userId}'),
            title: Text(member.displayName),
            subtitle: Text(
              householdTierLabel(l, member.tier, organiser: member.isOrganiser),
            ),
            onTap: household.myIsOrganiser && !member.isYou
                ? () => _editMember(member)
                : null,
            trailing: household.myIsOrganiser && !member.isYou
                ? IconButton(
                    tooltip: l.peopleMemberRemovalAction,
                    onPressed: _busy
                        ? null
                        : () => _removeMember(
                            member: member,
                            removingSelf: false,
                          ),
                    icon: const Icon(Icons.person_remove_outlined),
                  )
                : null,
          ),
        if (household.myIsOrganiser) ...[
          const SizedBox(height: 8),
          OutlinedButton.icon(
            key: const Key('household_invite_member'),
            onPressed: _busy
                ? null
                : () => showHouseholdInviteMemberSheet(
                    context: context,
                    householdId: household.id,
                  ),
            icon: const Icon(Icons.person_add_alt_outlined),
            label: Text(l.peopleHouseholdInviteMemberAction),
          ),
        ],
        if (_pendingInvites().isNotEmpty) ...[
          const SizedBox(height: 24),
          Text(
            l.peopleHouseholdPendingInvitesTitle,
            style: Theme.of(context).textTheme.titleMedium,
          ),
          for (final invite in _pendingInvites())
            ListTile(
              key: Key('household_pending_invite_${invite.id}'),
              title: Text(invite.email),
              trailing: household.myIsOrganiser
                  ? TextButton(
                      key: Key('household_revoke_${invite.id}'),
                      onPressed: _busy ? null : () => _revokeInvite(invite),
                      child: Text(l.peopleHouseholdRevokeInvite),
                    )
                  : null,
            ),
        ],
        const SizedBox(height: 24),
        Text(
          l.peopleHouseholdPetsTitle,
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        if (petsAsync.isLoading || petsAsync.hasError)
          SupplementalStateCaption(
            state: petsAsync.isLoading
                ? SupplementalState.loading
                : SupplementalState.unavailable,
            label: l.householdPetsUnavailable,
            onRetry: petsAsync.hasError
                ? () => ref.invalidate(petListProvider)
                : null,
            retryKey: petsAsync.hasError
                ? const Key('household_detail_pets_retry')
                : null,
          ),
        if (petsReady) ...[
          for (final pet in myPets)
            CheckboxListTile(
              key: Key('household_pet_${pet.id}'),
              value: household.pets.any((p) => p.petId == pet.id),
              onChanged: _busy ? null : (v) => _togglePet(pet.id, v == true),
              title: Text(pet.name),
              subtitle: Text(l.peopleHouseholdPetOwnerYou),
            ),
          for (final pet in household.pets.where(
            (p) => !myPets.any((mine) => mine.id == p.petId),
          ))
            ListTile(
              title: Text(pet.name),
              subtitle: Text(l.peopleHouseholdPetOtherOwner),
            ),
        ] else if (!petsAsync.isLoading)
          for (final pet in household.pets)
            ListTile(
              key: Key('household_pet_name_${pet.petId}'),
              title: Text(pet.name),
            ),
        if (myMember != null) ...[
          const SizedBox(height: 24),
          OutlinedButton(
            key: const Key('household_leave'),
            onPressed: _busy
                ? null
                : () => _removeMember(member: myMember, removingSelf: true),
            child: Text(l.peopleHouseholdLeaveAction),
          ),
        ],
      ],
    );

    if (widget.embedded) {
      return AbsorbPointer(absorbing: _busy, child: content);
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(l.householdsTitle),
        leading: ShellPlainBackButton(
          onPressed: () => context.go('/pc/people/households'),
        ),
      ),
      body: AbsorbPointer(absorbing: _busy, child: content),
    );
  }
}
