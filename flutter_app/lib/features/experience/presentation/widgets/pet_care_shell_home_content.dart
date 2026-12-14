import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/app_color_tokens.dart';
import '../../../health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import '../pet_profile/utils/pet_care_dashboard_helpers.dart';
import '../screens/pet_care/add_event_type_picker_sheet.dart';
import '../screens/pet_care/pet_care_my_pets_section.dart';
import '../screens/pet_care/pet_care_planned_absence_section.dart';
import '../screens/pet_care/pet_care_upcoming_events_section.dart';
import '../screens/pet_care/pet_care_dashboard_contextual_slot_section.dart';
import 'pet_care_operations_desk_layout.dart';
import 'pet_care_today_orientation_header.dart';

/// Guardian dashboard body: My Pets, Care Actions, Away Planning.
class PetCareShellHomeContent extends ConsumerWidget {
  const PetCareShellHomeContent({
    super.key,
    required this.allPets,
    required this.controller,
  });

  final List<Pet> allPets;
  final PetListController controller;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final shellPets = controller.guardianShellPets(allPets);
    final shellPetIds = shellPets
        .where((pet) => !pet.passedAway)
        .map((pet) => pet.id)
        .toList(growable: false);
    final entriesAsync = ref.watch(healthEntriesNotifierProvider);
    final careSummary = entriesAsync.valueOrNull == null
        ? null
        : PetCareTodayCareSummary.forPets(
            entries: entriesAsync.valueOrNull!,
            pets: shellPets,
          );
    final cappedPreview = careSummary != null
        ? petCareTodayPetPreview(allPets, controller, careSummary)
        : null;
    final previewPets =
        cappedPreview?.visiblePets ??
        petCareTodayRailPets(allPets, controller, careSummary);
    final previewOverflowCount = cappedPreview?.overflowCount;
    final hasActivePets = shellPets.any((pet) => !pet.passedAway);
    final entries = entriesAsync.valueOrNull;
    final hasPlannedCare =
        entries != null &&
        hasActivePets &&
        petCareDashboardHasPlannedCare(entries: entries, shellPets: shellPets);
    final baseTheme = Theme.of(context);
    final deskTheme = baseTheme.copyWith(
      colorScheme: baseTheme.colorScheme.copyWith(
        primary: AppColorTokens.petCareCarePrimary,
        onPrimary: AppColorTokens.inverse,
      ),
      scaffoldBackgroundColor: AppColorTokens.background,
      cardTheme: baseTheme.cardTheme.copyWith(
        color: AppColorTokens.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: AppColorTokens.petCareCarePrimary,
          minimumSize: const Size(48, 48),
        ),
      ),
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        final viewportWidth = constraints.maxWidth;
        final horizontalPadding = viewportWidth < 600
            ? 16.0
            : viewportWidth < 840
            ? 24.0
            : 32.0;

        return Theme(
          data: deskTheme,
          child: ColoredBox(
            color: AppColorTokens.background,
            child: SingleChildScrollView(
              padding: EdgeInsets.symmetric(
                horizontal: horizontalPadding,
                vertical: 20,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  PetCareOperationsDeskLayout(
                    todayOrientation: PetCareTodayOrientationHeader(
                      careSummary: careSummary,
                      isLoading:
                          entriesAsync.isLoading && !entriesAsync.hasValue,
                      hasError: entriesAsync.hasError,
                      hasActivePets: hasActivePets,
                      hasPlannedCare: hasPlannedCare,
                    ),
                    eventsSection: PetCareUpcomingEventsSection(
                      pets: shellPets,
                      onAddEvent: () =>
                          showAddEventTypePickerSheet(context, pets: shellPets),
                    ),
                    petsSection: PetCareMyPetsSection(
                      allPets: allPets,
                      controller: controller,
                      previewPets: previewPets,
                      previewOverflowCount: previewOverflowCount,
                      careSummary: careSummary,
                      careEntries: entriesAsync.valueOrNull,
                    ),
                    absenceSection: shellPetIds.isNotEmpty
                        ? const PetCarePlannedAbsenceSection()
                        : null,
                    contextualSection: PetCareDashboardContextualSlotSection(
                      pets: shellPets,
                      petIds: shellPetIds,
                      petAvatarBuilder: careEventRowPetAvatarBuilder,
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
