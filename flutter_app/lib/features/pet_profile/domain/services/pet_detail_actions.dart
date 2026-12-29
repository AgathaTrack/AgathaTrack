import 'package:pet_profile_app/core/experience/app_experience.dart';
import '../entities/pet.dart';
import '../entities/pet_viewer_role.dart';

/// Actions that may appear on the pet detail screen.
enum PetDetailAction {
  editProfile,
  editHealth,
  assignVet,
  downloadReport,
  manageSharing,
  fosterPlacement,
  planAbsence,
}

/// Registry of which pet-detail actions are visible per experience and role.
class PetDetailActions {
  const PetDetailActions._();

  static const privilegedActions = {
    PetDetailAction.editProfile,
    PetDetailAction.assignVet,
    PetDetailAction.manageSharing,
    PetDetailAction.fosterPlacement,
  };

  /// Mirrors server `HEALTH_EDIT` (`userCanManagePet`): owner, co-parent, shared
  /// carer, or foster carer — not organisation view-only access to inventory pets.
  static bool canEditHealth({required Pet pet, required PetViewerRole role}) {
    switch (role) {
      case PetViewerRole.sharedCarer:
      case PetViewerRole.coParent:
      case PetViewerRole.fosterCarer:
        return true;
      case PetViewerRole.guardian:
        return !_isOrgInventoryPet(pet);
      case PetViewerRole.organization:
        return false;
    }
  }

  static bool _isOrgInventoryPet(Pet pet) {
    return !pet.isShared &&
        !pet.isFoster &&
        pet.organizationId != null &&
        pet.organizationName != null &&
        pet.organizationName!.isNotEmpty;
  }

  static Set<PetDetailAction> visible({
    required Pet pet,
    required AppExperience experience,
    required PetViewerRole role,
    bool isOrgAdmin = false,
    bool policyInputsResolved = true,
  }) {
    if (!policyInputsResolved) {
      return const {};
    }

    final actions = <PetDetailAction>{PetDetailAction.downloadReport};

    switch (role) {
      case PetViewerRole.guardian:
      case PetViewerRole.coParent:
        actions.addAll({
          PetDetailAction.editProfile,
          PetDetailAction.assignVet,
          PetDetailAction.manageSharing,
          PetDetailAction.planAbsence,
        });
      case PetViewerRole.sharedCarer:
        // Household Full access manages the profile and plans, but can't give
        // anyone new long-term access (PEOPLE-CARE-TEAM-D12).
        if (pet.hasHouseholdFullAccess) {
          actions.addAll({
            PetDetailAction.editProfile,
            PetDetailAction.assignVet,
            PetDetailAction.planAbsence,
          });
        }
      case PetViewerRole.fosterCarer:
        break;
      case PetViewerRole.organization:
        if (isOrgAdmin) {
          actions.addAll({
            PetDetailAction.editProfile,
            PetDetailAction.assignVet,
            PetDetailAction.manageSharing,
            PetDetailAction.fosterPlacement,
          });
        }
    }

    if (canEditHealth(pet: pet, role: role)) {
      actions.add(PetDetailAction.editHealth);
    }

    return actions;
  }

  static PetDetailContext resolveContext({
    required Pet pet,
    required AppExperience experience,
    bool isOrgAdmin = false,
    bool policyInputsResolved = true,
  }) {
    final role = PetViewerRoleResolver.resolve(
      pet: pet,
      experience: experience,
    );
    return PetDetailContext(
      experience: experience,
      role: role,
      actions: visible(
        pet: pet,
        experience: experience,
        role: role,
        isOrgAdmin: isOrgAdmin,
        policyInputsResolved: policyInputsResolved,
      ),
      isPolicyResolved: policyInputsResolved,
    );
  }
}

/// Resolved viewer context for a pet detail screen.
class PetDetailContext {
  const PetDetailContext({
    required this.experience,
    required this.role,
    required this.actions,
    required this.isPolicyResolved,
  });

  final AppExperience experience;
  final PetViewerRole role;
  final Set<PetDetailAction> actions;
  final bool isPolicyResolved;

  bool can(PetDetailAction action) =>
      isPolicyResolved && actions.contains(action);

  /// Deny-by-default context until policy inputs (pets, org memberships, admin role)
  /// have finished loading. UI must treat [isPolicyResolved] == false as "show nothing
  /// privileged" — never flash edit/share/placement actions during provider churn.
  factory PetDetailContext.restricted({
    AppExperience experience = AppExperience.petCare,
  }) {
    return PetDetailContext(
      experience: experience,
      role: PetViewerRole.guardian,
      actions: const {},
      isPolicyResolved: false,
    );
  }
}
