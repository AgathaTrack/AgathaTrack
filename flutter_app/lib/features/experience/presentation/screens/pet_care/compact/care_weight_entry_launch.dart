import 'package:flutter/material.dart';

import '../../../../../../core/router/shell_return_navigation.dart';
import '../../../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import '../contracts/care_scope_contract.dart';

/// Active guardian-shell pets eligible for weight entry.
List<Pet> activePetsForWeight(Iterable<Pet> shellPets) =>
    shellPets.where((p) => !p.passedAway).toList();

void launchWeightEntryFromCare(
  BuildContext context, {
  required CareScope scope,
  required List<Pet> shellPets,
}) {
  final active = activePetsForWeight(shellPets);
  if (active.isEmpty) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(AppLocalizations.of(context)!.noPetsYet)),
    );
    return;
  }

  if (scope.kind == CareScopeKind.pet && scope.petId != null) {
    final pet = active.where((p) => p.id == scope.petId).firstOrNull;
    if (pet != null) {
      openPetDetail(context, pet.id);
    }
    return;
  }

  if (active.length == 1) {
    openPetDetail(context, active.first.id);
    return;
  }

  showPetPickerForWeight(context, pets: active);
}

Future<void> showPetPickerForWeight(
  BuildContext context, {
  required List<Pet> pets,
  void Function(Pet pet)? onSelected,
}) {
  final l = AppLocalizations.of(context)!;
  return showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (ctx) {
      return SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Text(
                l.selectPetForWeight,
                style: Theme.of(ctx).textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            ...pets.map(
              (pet) => ListTile(
                title: Text(pet.name),
                onTap: () {
                  Navigator.pop(ctx);
                  if (onSelected != null) {
                    onSelected(pet);
                  } else {
                    openPetDetail(context, pet.id);
                  }
                },
              ),
            ),
            const SizedBox(height: 8),
          ],
        ),
      );
    },
  );
}