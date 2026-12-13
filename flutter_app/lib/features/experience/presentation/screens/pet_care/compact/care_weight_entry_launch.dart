import 'package:flutter/material.dart';
import '../../../../../../core/router/shell_return_navigation.dart';
import '../../../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart' show Pet;

import '../contracts/care_scope_contract.dart';

/// Active guardian-shell pets eligible for weight entry.
List<Pet> activePetsForWeight(Iterable<Pet> shellPets) =>
    shellPets.where((p) => !p.passedAway).toList();

/// Opens the weight journey from Care. Returns true when a route is committed.
bool launchWeightEntryFromCare(
  BuildContext context, {
  required CareScope scope,
  required List<Pet> shellPets,
}) {
  final active = activePetsForWeight(shellPets);

  bool openForPetId(String petId) {
    final pet = active.where((p) => p.id == petId).firstOrNull;
    if (pet == null) return false;
    openPetDetail(context, pet.id);
    return true;
  }

  if (active.isEmpty) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(AppLocalizations.of(context)!.noPetsYet)),
    );
    return false;
  }

  if (scope.kind == CareScopeKind.pet && scope.petId != null) {
    return openForPetId(scope.petId!);
  }

  if (active.length == 1) {
    return openForPetId(active.first.id);
  }

  showPetPickerSheet(
    context,
    pets: active,
    title: AppLocalizations.of(context)!.selectPetForWeight,
    onSelected: (pet) => openForPetId(pet.id),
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
    builder: (sheetContext) {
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
                  sheetContext,
                ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
              ),
            ),
            ...pets.map(
              (pet) => ListTile(
                title: Text(pet.name),
                onTap: () {
                  final petId = pet.id;
                  Navigator.pop(sheetContext);
                  WidgetsBinding.instance.addPostFrameCallback((_) {
                    if (!context.mounted) return;
                    final resolved = pets
                        .where((p) => p.id == petId)
                        .firstOrNull;
                    if (resolved == null) return;
                    if (onSelected != null) {
                      onSelected(resolved);
                    } else {
                      openPetDetail(context, resolved.id);
                    }
                  });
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
