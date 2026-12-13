import 'dart:typed_data';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/core/branding/logo_assets.dart';
import 'package:pet_profile_app/core/experience/app_experience.dart';
import 'package:pet_profile_app/core/files/pdf_saver.dart' as pdf_saver;
import 'package:pet_profile_app/core/weight/weight_unit_preference.dart';
import 'package:pet_profile_app/features/experience/data/pet_profile/services/pet_report_service.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/notifications/notifications.dart';
import 'package:pet_profile_app/features/people/people.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/features/sharing/sharing.dart';
import 'package:pet_profile_app/features/weight_tracking/weight_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

Future<Uint8List> generatePetReportPdf({
  required WidgetRef ref,
  required Pet pet,
  required ReportSections sections,
  required AppLocalizations l,
}) async {
  final petPeople = await ref.read(petPeopleProvider(pet.id).future);
  final primaryRel = primaryVetRelationship(petPeople);
  ContactDetail? primaryContact;
  if (primaryRel != null) {
    primaryContact = await ref.read(
      personDetailProvider(primaryRel.contactId).future,
    );
  }
  final assignedVet = petReportVetFromContactDetail(primaryContact);

  final weightEntries = await ref.read(
    weightEntriesNotifierProvider(pet.id).future,
  );
  await ref.read(healthEntriesNotifierProvider.future);
  final healthEntries =
      ref.read(petHealthEntriesByIdProvider(pet.id)).value ?? [];
  final healthIssues = await ref.read(
    healthIssueNotifierProvider(pet.id).future,
  );
  final notifications = ref.read(notificationsProvider).valueOrNull ?? [];
  final petNotifications = notifications
      .where((n) => n.petId == pet.id)
      .toList();
  final accessList = await ref.read(petAccessProvider(pet.id).future);
  final unit = ref.read(weightUnitPreferenceProvider);

  const familyEventsList = <PetReportFamilyEvent>[];
  const fosterPlacements = <PetReportFosterPlacement>[];

  final Map<String, List<Map<String, dynamic>>> healthHistories = {};
  if (sections.includeFullLog) {
    for (final entry in healthEntries) {
      try {
        final history = await ref.read(entryHistoryProvider(entry.id).future);
        healthHistories[entry.id] = history
            .map(
              (h) => {
                'taken_at': h.takenAt.toIso8601String(),
                'notes': h.notes,
              },
            )
            .toList();
      } catch (_) {}
    }
  }

  Uint8List? logoBytes;
  try {
    final experience = AppExperience.petCare;
    final data = await rootBundle.load(LogoAssets.pngFor(experience));
    logoBytes = data.buffer.asUint8List();
  } catch (_) {}

  final service = PetReportService();
  return service.generateReport(
    pet: pet,
    sections: sections,
    l: l,
    vet: assignedVet,
    weightEntries: weightEntries,
    healthEntries: healthEntries,
    healthIssues: healthIssues,
    familyEvents: familyEventsList,
    fosterPlacements: fosterPlacements,
    petNotifications: petNotifications,
    accessList: accessList,
    healthHistories: healthHistories,
    weightUnit: weightUnitLabel(unit),
    logoBytes: logoBytes,
  );
}

String petReportFilename(Pet pet) =>
    '${pet.name.replaceAll(RegExp(r'[^a-zA-Z0-9]'), '_')}_report.pdf';

Future<void> sharePetReportPdf(Uint8List bytes, Pet pet) =>
    pdf_saver.savePdf(bytes, petReportFilename(pet));
