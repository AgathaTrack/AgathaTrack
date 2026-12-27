import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../../l10n/app_localizations.dart';
import '../../../../pet_profile/pet_profile.dart';
import 'compact/care_weight_entry_launch.dart';
import 'contracts/care_scope_contract.dart';

/// Bottom sheet: Events / Weight entry — routes to existing entry forms.
Future<void> showAddEventTypePickerSheet(
  BuildContext context, {
  required List<Pet> pets,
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
                l.addAnEvent,
                style: Theme.of(
                  ctx,
                ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
              ),
            ),
            if (canAddCareForAny(pets))
              ListTile(
                leading: const Icon(Icons.medical_services_outlined),
                title: Text(l.addEventEventsOption),
                subtitle: Text(l.addHealthEntry),
                onTap: () {
                  Navigator.pop(ctx);
                  context.go('/care/add');
                },
              ),
            ListTile(
              leading: const Icon(Icons.monitor_weight_outlined),
              title: Text(l.addEventWeightEntryOption),
              subtitle: Text(l.addWeightEntry),
              onTap: () {
                Navigator.pop(ctx);
                launchWeightEntryFromCare(
                  context,
                  scope: const CareScope.all(),
                  readShellPets: () => pets,
                );
              },
            ),
            const SizedBox(height: 8),
          ],
        ),
      );
    },
  );
}
