/// Compact Care scope contract (#2974, 01A). Pure Dart; no providers or widgets.
///
/// Scope is All or one eligible pet. The list-filter seed (**Pets shown in
/// list**) is carried separately so 02A can own filter state.
library;

import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import '../care_list/global_events_pet_query.dart';

/// Distinct pet IDs requested by a `?pet=` link, parsed by the existing
/// [GlobalEventsPetQuery] comma-separated encoding. Pass the result to
/// [resolveCareScopeLink] once the eligible list has loaded.
Set<String> careScopeRequestedPetIds(Uri uri) =>
    GlobalEventsPetQuery.petIdsFromUri(uri);

/// Scope kind shown on Care.
enum CareScopeKind { all, pet }

/// A resolved Care scope.
class CareScope {
  const CareScope.all({this.listFilter = const {}})
    : kind = CareScopeKind.all,
      petId = null;

  const CareScope.pet(String this.petId)
    : kind = CareScopeKind.pet,
      listFilter = const {};

  final CareScopeKind kind;

  /// The selected pet when [kind] is [CareScopeKind.pet].
  final String? petId;

  /// Active list filter (IDs of eligible pets). Only for [CareScopeKind.all].
  final Set<String> listFilter;

  @override
  bool operator ==(Object other) =>
      other is CareScope &&
      other.kind == kind &&
      other.petId == petId &&
      _sameSet(other.listFilter, listFilter);

  @override
  int get hashCode => Object.hash(kind, petId, listFilter.length);

  @override
  String toString() =>
      'CareScope(kind: $kind, petId: $petId, listFilter: $listFilter)';
}

bool _sameSet(Set<String> a, Set<String> b) =>
    a.length == b.length && a.containsAll(b);

/// Eligible pets for the compact selector and scope links, in display order:
/// creation date, then name, then pet ID as tie-breaker. Passed-away pets are
/// excluded. [shellPets] must already be guardian-shell eligible, which
/// includes accessible shared pets. Ordering never depends on care urgency.
List<Pet> orderedCareEligiblePets(Iterable<Pet> shellPets) {
  final pets = shellPets.where((pet) => !pet.passedAway).toList();
  pets.sort((a, b) {
    final aAt = a.createdAt;
    final bAt = b.createdAt;
    if (aAt != null && bAt != null && aAt != bAt) return aAt.compareTo(bAt);
    if (aAt == null && bAt != null) return 1;
    if (aAt != null && bAt == null) return -1;
    final byName = a.name.toLowerCase().compareTo(b.name.toLowerCase());
    if (byName != 0) return byName;
    return a.id.compareTo(b.id);
  });
  return pets;
}

/// Result of resolving a `?pet=` link. [scope] is null while the eligible pet
/// list has not loaded successfully, so nothing is decided yet.
class CareScopeLinkOutcome {
  const CareScopeLinkOutcome({
    required this.scope,
    this.seededListFilter = const {},
  });

  const CareScopeLinkOutcome.pending()
    : scope = null,
      seededListFilter = const {};

  final CareScope? scope;

  /// Eligible IDs to seed **Pets shown in list** with, on a multi-ID link.
  final Set<String> seededListFilter;

  bool get isPending => scope == null;
}

/// Resolves a `?pet=` link (already split into distinct, trimmed IDs) against
/// the eligible pets.
///
/// - Eligible list not loaded yet: pending. Errors and loading never clear a
///   valid selection, so the caller keeps its [localScope] while pending.
/// - No IDs: fresh launch on All, no seeded filter.
/// - One distinct ID that is eligible: that pet.
/// - Several distinct IDs: All, seeded with the eligible IDs. When only one
///   survives validation, All still keeps a one-pet list filter.
/// - Invalid-only link: does not replace a still-valid [localScope]. With none,
///   falls back to All without a seeded filter.
CareScopeLinkOutcome resolveCareScopeLink({
  required Set<String> requestedIds,
  required List<String> eligiblePetIds,
  required bool eligibleLoaded,
  CareScope? localScope,
}) {
  if (!eligibleLoaded) return const CareScopeLinkOutcome.pending();

  final eligible = eligiblePetIds.toSet();
  if (requestedIds.isEmpty) {
    return const CareScopeLinkOutcome(scope: CareScope.all());
  }

  final valid = eligiblePetIds.where(requestedIds.contains).toList();
  if (valid.isEmpty) {
    final kept = _reconcile(localScope, eligible);
    return CareScopeLinkOutcome(scope: kept ?? const CareScope.all());
  }

  if (requestedIds.length == 1) {
    return CareScopeLinkOutcome(scope: CareScope.pet(valid.single));
  }
  return CareScopeLinkOutcome(
    scope: const CareScope.all(),
    seededListFilter: valid.toSet(),
  );
}

/// Keeps [scope] only while its pet is still eligible. Drops inaccessible IDs
/// from an All list filter. Returns null when nothing valid remains.
CareScope? _reconcile(CareScope? scope, Set<String> eligible) {
  if (scope == null) return null;
  if (scope.kind == CareScopeKind.pet) {
    return eligible.contains(scope.petId) ? scope : null;
  }
  return CareScope.all(
    listFilter: scope.listFilter.where(eligible.contains).toSet(),
  );
}

/// Applies after a successful refresh. Pet no longer eligible: fall back to
/// All and drop inaccessible IDs. While [eligibleLoaded] is false, or on
/// error, [scope] is returned unchanged.
CareScope reconcileCareScope({
  required CareScope scope,
  required List<String> eligiblePetIds,
  required bool eligibleLoaded,
}) {
  if (!eligibleLoaded) return scope;
  final eligible = eligiblePetIds.toSet();
  return _reconcile(scope, eligible) ?? const CareScope.all();
}

/// Pet IDs currently selected on the compact rail. Empty means implicit household
/// (all eligible pets); matches `?pet=` when synced (R-025).
Set<String> careCompactRailSelectedPetIds(CareScope scope) {
  if (scope.kind == CareScopeKind.pet) {
    final id = scope.petId;
    return id == null ? const {} : {id};
  }
  return scope.listFilter;
}

/// Maps a rail multi-select set to [CareScope]: 0 → household All, 1 → pet,
/// 2+ → All with [CareScope.listFilter].
CareScope careScopeForRailSelection(Set<String> selectedPetIds) {
  if (selectedPetIds.isEmpty) return const CareScope.all();
  if (selectedPetIds.length == 1) {
    return CareScope.pet(selectedPetIds.single);
  }
  return CareScope.all(listFilter: selectedPetIds);
}

/// Rail chrome: household All with no [CareScope.listFilter] shows every
/// eligible pet as selected (D-CIE-072). Scope encoding is unchanged.
Set<String> careCompactRailDisplaySelectedPetIds(
  CareScope scope,
  Set<String> eligiblePetIds,
) {
  if (scope.kind == CareScopeKind.pet) {
    final id = scope.petId;
    return id == null ? Set<String>.from(eligiblePetIds) : {id};
  }
  final filter = scope.listFilter;
  if (filter.isEmpty) return Set<String>.from(eligiblePetIds);
  return filter.intersection(eligiblePetIds);
}

/// Scope after tapping [petId] on the rail (D-CIE-072).
///
/// From implicit household All ([listFilter] empty, every card selected), a tap
/// narrows to that pet. With an explicit full or partial multi-select, a tap on
/// a selected pet removes only that pet; adding the last missing pet keeps an
/// explicit [listFilter] with every eligible ID so re-tap toggles off. Clearing
/// selection returns to implicit household All.
CareScope careScopeAfterRailTap({
  required CareScope scope,
  required String petId,
  required Set<String> eligiblePetIds,
}) {
  final selected = careCompactRailDisplaySelectedPetIds(scope, eligiblePetIds);
  if (scope.kind == CareScopeKind.all &&
      scope.listFilter.isEmpty &&
      selected.length == eligiblePetIds.length) {
    return CareScope.pet(petId);
  }
  final next = {...selected};
  if (!next.remove(petId)) next.add(petId);
  if (next.isEmpty) return const CareScope.all();
  if (next.length == eligiblePetIds.length) {
    return CareScope.all(listFilter: next);
  }
  return careScopeForRailSelection(next);
}
