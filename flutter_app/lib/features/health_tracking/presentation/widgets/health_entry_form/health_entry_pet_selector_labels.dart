import '../../../../../l10n/app_localizations.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

/// Secondary line under a pet chip when the relationship is not sole ownership.
String? healthEntryPetRelationshipLabel(AppLocalizations l, Pet pet) {
  if (pet.accessRole == PetProfileAccessRole.coParent) {
    return l.coParent;
  }
  if (pet.isShared) {
    final guardian = pet.petParentName?.trim();
    if (guardian != null && guardian.isNotEmpty) {
      return l.sharedWithGroupTitle(guardian);
    }
    return l.sharedPetTitle;
  }
  return null;
}
