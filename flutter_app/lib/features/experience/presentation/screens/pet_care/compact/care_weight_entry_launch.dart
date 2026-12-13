import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../../core/router/shell_return_navigation.dart';
import '../../../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import '../contracts/care_scope_contract.dart';
import 'care_origin_navigation.dart';

/// Active guardian-shell pets eligible for weight entry.
List<Pet> activePetsForWeight(Iterable<Pet> shellPets) =>
    shellPets.where((p) => !p.passedAway).toList();

/// Opens the weight journey from Care. Returns true when a route is committed.
bool launchWeightEntryFromCare(
  BuildContext context, {
  required CareScope scope,
  required List<Pet> shellPets,
  WidgetRef? careOriginRef,
}) {
  final active = activePetsForWeight(shellPets);
  if (active.isEmpty) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(AppLocalizations.of(context)!.noPetsYet)),
    );
    return false;
  }

  void open(Pet pet) {
    if (careOriginRef != null) captureCareOrigin(careOriginRef);
    openPetDetail(context, pet.id);
  }

  if (scope.kind == CareScopeKind.pet && scope.petId != null) {
    final pet = active.where((p) => p.id == scope.petId).firstOrNull;
    if (pet != null) {
      open(pet);
      return true;
    }
    return false;
  }

  if (active.length == 1) {
    open(active.first);
    return true;
  }

  showPetPickerSheet(
    context,
    pets: active,
    title: AppLocalizations.of(context)!.selectPetForWeight,
    onSelected: open,
  );
  return true;
}

Future<void> showPetPickerForWeight(
  BuildContext context, {
  required List<Pet> pets,
  void Function(Pet pet)? onSelected,
}) {
  return showPetPickerSheet(
    context,
    pets: pets,
    title: AppLocalizations.of(context)!.selectPetForWeight,
    onSelected: onSelected,
  );
}

Future<void> showPetPickerForReport(
  BuildContext context, {
  required List<Pet> pets,
  void Function(Pet pet)? onSelected,
}) {
  return showPetPickerSheet(
    context,
    pets: pets,
    title: AppLocalizations.of(context)!.careDockSelectPetForReport,
    onSelected: onSelected,
  );
}

Future<void> showPetPickerSheet(
  BuildContext context, {
  required List<Pet> pets,
  required String title,
  void Function(Pet pet)? onSelected,
}) {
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
                title,
                style: Theme.of(
                  ctx,
                ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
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
