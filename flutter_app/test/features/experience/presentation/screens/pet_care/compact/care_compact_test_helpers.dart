// Shared harness for compact Care composition tests (#2976).
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/experience.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_slots.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_state.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_events_screen.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../../../../helpers/care_schedule_entries.dart';
import '../pet_care_events_test_helpers.dart';

export '../../../../../../helpers/care_schedule_entries.dart';
export '../pet_care_events_test_helpers.dart';

/// Entries that never finish loading (initial-load state).
class PendingEntriesNotifier extends HealthEntriesNotifier {
  final Completer<List<HealthEntry>> completer = Completer();

  @override
  Future<List<HealthEntry>> build() => completer.future;
}

/// Fails on the first read; a retry (refresh) returns [entries].
class RetryEntriesNotifier extends HealthEntriesNotifier {
  RetryEntriesNotifier(this.entries);
  final List<HealthEntry> entries;
  int retries = 0;

  @override
  Future<List<HealthEntry>> build() async => throw StateError('unavailable');

  @override
  Future<void> refresh() async {
    retries++;
    state = AsyncValue.data(entries);
  }
}

/// Mutable pet list: [replace] publishes a new successful read.
class MutablePetListNotifier extends TestPetListNotifier {
  MutablePetListNotifier(super.initialPets);

  void replace(List<Pet> next) => state = AsyncValue.data(next);
}

/// Mutable entries: [replace] publishes a new server read.
class MutableEntriesNotifier extends HealthEntriesNotifier {
  MutableEntriesNotifier(this._initial);
  final List<HealthEntry> _initial;

  @override
  Future<List<HealthEntry>> build() async => _initial;

  void replace(List<HealthEntry> next) => state = AsyncValue.data(next);
}

/// Records Mark done taps and runs the refresh callback, as the real flow does
/// after a server-confirmed completion.
class RecordingCompletionFlow implements CareCompletionFlow {
  final List<String> doneEntryIds = [];

  @override
  Future<void> done(
    BuildContext context, {
    required CareItemSchedule schedule,
    required CareChanged onChanged,
    required CareCommandSource source,
    OpenOccurrence? occurrence,
    bool onOccurrenceScreen = false,
    CompletionInputs inputs = const CompletionInputs(),
    DateTime? completedOn,
    WidgetRef? ref,
    CareChanged? onSucceeded,
  }) async {
    doneEntryIds.add(schedule.entryId);
    await onChanged();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const rex = Pet(id: 'pet-rex', name: 'Rex', species: 'Dog', breed: '');
const luna = Pet(id: 'pet-luna', name: 'Luna', species: 'Cat', breed: '');
const milo = Pet(id: 'pet-milo', name: 'Milo', species: 'Dog', breed: '');

/// Sets a logical viewport of [width] × [height].
void setViewport(WidgetTester tester, double width, {double height = 900}) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

/// [PetCareEventsScreen] on `/pc/events` with stub routes for navigation.
Widget buildCompactCare({
  List<Pet> pets = const [rex, luna, milo],
  List<HealthEntry> entries = const [],
  HealthEntriesNotifier Function()? notifierFactory,
  PetListNotifier Function()? petsNotifierFactory,
  bool flag = true,

  /// When null and [registerCompactSlots] is false, [careCompactSlotsProvider]
  /// is not overridden (production slot assembly). Pass [CareCompactSlots] to
  /// test empty or custom seams.
  CareCompactSlots? slots,
  bool registerCompactSlots = false,
  String initialLocation = '/pc/events',
  CareCompletionFlow? completionFlow,
  Future<void> Function()? onCareDataChanged,
  double textScale = 1.0,
  Locale locale = const Locale('en'),
  CareAttentionSnapshot? attentionSnapshot,
  ProviderContainer? container,
  List<Override> extraOverrides = const [],
}) {
  final router = GoRouter(
    initialLocation: initialLocation,
    routes: [
      GoRoute(
        path: '/pc/events',
        builder: (context, state) => const PetCareEventsScreen(),
      ),
      GoRoute(
        path: '/pc/home',
        builder: (_, __) => const Scaffold(body: Text('Home')),
      ),
      GoRoute(
        path: '/pet/:petId/events/:entryId',
        builder: (_, state) =>
            Scaffold(body: Text('View ${state.pathParameters['entryId']}')),
      ),
      GoRoute(
        path: '/add',
        builder: (_, state) {
          final returnTo = state.uri.queryParameters['returnTo'];
          return Scaffold(
            body: Text(
              returnTo == null || returnTo.isEmpty
                  ? 'Add pet'
                  : 'Add pet?returnTo=$returnTo',
            ),
          );
        },
      ),
      GoRoute(
        path: '/pet/:petId',
        builder: (_, state) {
          final petId = state.pathParameters['petId']!;
          final returnTo = state.uri.queryParameters['returnTo'];
          final label = returnTo == null || returnTo.isEmpty
              ? 'Pet $petId'
              : 'Pet $petId?returnTo=$returnTo';
          return Scaffold(body: Text(label));
        },
      ),
    ],
  );
  final overrides = <Override>[
    careFirstCompactEnabledProvider.overrideWithValue(flag),
    ...careFirstCompactNavigationOverrides(),
    if (!registerCompactSlots && slots != null)
      careCompactSlotsProvider.overrideWithValue(slots),
    careScopeAccountIdProvider.overrideWithValue('account-1'),
    petListProvider.overrideWith(
      petsNotifierFactory ?? () => TestPetListNotifier(pets),
    ),
    healthEntriesNotifierProvider.overrideWith(
      notifierFactory ?? () => TestFixedEntriesNotifier(entries),
    ),
    ...guardianEventsTestOverrides,
    if (completionFlow != null)
      careCompletionFlowProvider.overrideWithValue(completionFlow),
    if (onCareDataChanged != null)
      careDataChangedProvider.overrideWithValue(onCareDataChanged),
    if (attentionSnapshot != null)
      careAttentionSnapshotProvider.overrideWithValue(attentionSnapshot),
    ...extraOverrides,
  ];
  final app = MaterialApp.router(
    theme: AppTheme.lightTheme.copyWith(splashFactory: NoSplash.splashFactory),
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    locale: locale,
    routerConfig: router,
    builder: (context, child) => MediaQuery(
      data: MediaQuery.of(
        context,
      ).copyWith(textScaler: TextScaler.linear(textScale)),
      child: child!,
    ),
  );
  return ProviderScope(overrides: overrides, child: app);
}

/// Reads a provider from the app under test.
T readProvider<T>(WidgetTester tester, ProviderListenable<T> provider) {
  final element = tester.element(find.byType(PetCareEventsScreen));
  return ProviderScope.containerOf(element).read(provider);
}

/// Today (due now), upcoming, paused and closed rows across pets.
List<HealthEntry> allFixture() => [
  scheduledEntry(id: 'rex-due', petId: rex.id, name: 'Heartworm', dueInDays: 0),
  scheduledEntry(
    id: 'luna-overdue',
    petId: luna.id,
    name: 'Flea drops',
    dueInDays: -2,
  ),
  scheduledEntry(id: 'milo-later', petId: milo.id, name: 'Groom', dueInDays: 9),
  scheduledEntry(
    id: 'rex-paused',
    petId: rex.id,
    name: 'Joint supplement',
    entryStatus: 'paused',
    open: const [],
  ),
  scheduledEntry(
    id: 'luna-closed',
    petId: luna.id,
    name: 'Antibiotics',
    entryStatus: 'closed',
    open: const [],
  ),
];

/// Today header, nothing-today line or first Today card.
Finder get todayHeader => find.byKey(const Key('care_list_today'));
Finder get upcomingToggle => find.byKey(const Key('care_list_upcoming'));
Finder get contextualSlot =>
    find.byKey(const Key('care_compact_contextual_slot'));

double topOf(WidgetTester tester, Finder finder) =>
    tester.getTopLeft(finder).dy;

Finder railScrollable(WidgetTester tester) => find
    .descendant(
      of: find.byKey(const Key('care_compact_selector')),
      matching: find.byType(Scrollable),
    )
    .first;

double railScrollPixels(WidgetTester tester) {
  final position = tester
      .widget<Scrollable>(railScrollable(tester))
      .controller!
      .position;
  return position.pixels;
}
