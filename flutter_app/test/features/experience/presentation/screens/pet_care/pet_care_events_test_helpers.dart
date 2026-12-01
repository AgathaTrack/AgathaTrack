// Shared test infrastructure for guardian events list tests.
//
// Imported by pet_care_due_events_screen_test.dart and
// global_events_list_actions_test.dart to avoid duplication.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/layout/pet_care_viewport.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:pet_profile_app/features/experience/domain/entities/app_experience.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/add_event_type_picker_sheet.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_due_events_screen.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/experience_shell_scaffold.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_history_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_occurrence.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/occurrence_providers.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../../../helpers/care_schedule_entries.dart';
import '../../../../../helpers/fakes.dart';

export 'package:flutter_test/flutter_test.dart';
export 'package:pet_profile_app/features/experience/presentation/screens/pet_care/pet_care_due_events_screen.dart';
export 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
export 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
export 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
export 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';
export '../../../../../helpers/fakes.dart';

// ---------------------------------------------------------------------------
// Shared notifiers
// ---------------------------------------------------------------------------

class TestFixedEntriesNotifier extends HealthEntriesNotifier {
  TestFixedEntriesNotifier(this._entries);
  final List<HealthEntry> _entries;

  @override
  Future<List<HealthEntry>> build() async => _entries;
}

class TestErrorEntriesNotifier extends HealthEntriesNotifier {
  @override
  Future<List<HealthEntry>> build() async => throw StateError('unavailable');
}

class TestMutableEntriesNotifier extends HealthEntriesNotifier {
  TestMutableEntriesNotifier(this._initial);
  final List<HealthEntry> _initial;

  @override
  Future<List<HealthEntry>> build() async => List<HealthEntry>.from(_initial);

  void publishTerminalError() {
    state = AsyncValue.error(StateError('unavailable'), StackTrace.current);
  }
}

class TestErrorPetListNotifier extends PetListNotifier {
  @override
  Future<List<Pet>> build() async => throw StateError('pets unavailable');
}

// ---------------------------------------------------------------------------
// Shared test data
// ---------------------------------------------------------------------------

const testOwnedPet = Pet(
  id: 'pet-owned',
  name: 'Rex',
  species: 'Dog',
  breed: '',
);
const testFosterPet = Pet(
  id: 'pet-foster',
  name: 'Luna',
  species: 'Cat',
  breed: '',
  isFoster: true,
);
const testSharedPet = Pet(
  id: 'pet-shared',
  name: 'Milo',
  species: 'Dog',
  breed: '',
  isShared: true,
);

final testAllShellPets = [testOwnedPet, testFosterPet, testSharedPet];

HealthEntry makeDueEntry({
  String id = 'entry-due',
  String petId = 'pet-owned',
  String name = 'Morning walk',
  DateTime? nextDueDate,
}) => HealthEntry(
  id: id,
  petId: petId,
  name: name,
  type: HealthEntryType.other,
  dosage: '',
  frequency: HealthFrequency.daily,
  startDate: DateTime(2025, 1, 1),
  nextDueDate: nextDueDate ?? DateTime.now(),
);

// ---------------------------------------------------------------------------
// History stub
// ---------------------------------------------------------------------------

Future<List<HealthHistoryEntry>> stubHistory(Ref ref, String entryId) async =>
    [];

Future<List<HealthOccurrence>> stubOpenOccurrences(
  Ref ref,
  String entryId,
) async => [];

List<Override> get guardianEventsTestOverrides => [
  entryOccurrencesProvider.overrideWith(stubOpenOccurrences),
  entryHistoryProvider.overrideWith(stubHistory),
];

// ---------------------------------------------------------------------------
// Widget builders
// ---------------------------------------------------------------------------

/// Full shell-scaffold screen builder (for picker / filter tests).
Widget buildEventsScreen({
  List<HealthEntry>? entries,
  HealthEntriesNotifier Function()? notifierFactory,
  List<Pet>? shellPets,
  String initialLocation = '/pc/events',
}) {
  final pets = shellPets ?? testAllShellPets;
  final router = GoRouter(
    initialLocation: initialLocation,
    routes: [
      GoRoute(
        path: '/pc/events',
        builder: (context, state) {
          final l = AppLocalizations.of(context)!;
          final isCompact = PetCareViewport.isCompact(
            MediaQuery.sizeOf(context).width,
          );
          void onAdd() => showAddEventTypePickerSheet(context, pets: pets);
          return ExperienceShellScaffold(
            experience: AppExperience.petCare,
            currentLocation: state.uri.path,
            screenTitle: 'All care',
            backPath: '/pc/home',
            contextualActions: isCompact
                ? const []
                : [
                    FilledButton.icon(
                      key: const Key('global_events_add_header'),
                      onPressed: onAdd,
                      icon: const Icon(Icons.add),
                      label: Text(l.addAnEvent),
                    ),
                  ],
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Expanded(child: PetCareDueEventsScreen()),
                if (isCompact)
                  SafeArea(
                    top: false,
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                      child: FilledButton.icon(
                        key: const Key('global_events_add_footer'),
                        onPressed: onAdd,
                        icon: const Icon(Icons.add),
                        label: Text(l.addAnEvent),
                      ),
                    ),
                  ),
              ],
            ),
          );
        },
      ),
      GoRoute(
        path: '/care/add',
        builder: (_, __) => const Scaffold(body: Text('Add care entry')),
      ),
      GoRoute(
        path: '/pet/:petId/events/:entryId',
        builder: (_, state) => Scaffold(
          body: Center(child: Text('View ${state.pathParameters['entryId']}')),
        ),
      ),
    ],
  );

  return ProviderScope(
    overrides: [
      petListProvider.overrideWith(() => TestPetListNotifier(pets)),
      healthEntriesNotifierProvider.overrideWith(
        notifierFactory ??
            () => TestFixedEntriesNotifier(entries ?? _defaultEntries),
      ),
      ...guardianEventsTestOverrides,
    ],
    child: MaterialApp.router(
      theme: AppTheme.lightTheme.copyWith(
        splashFactory: NoSplash.splashFactory,
      ),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      routerConfig: router,
    ),
  );
}

/// Bare [GlobalEventsList] widget with a minimal `/pc/events` router.
Widget buildListScreen({
  required List<Pet> pets,
  required HealthEntriesNotifier Function() notifierFactory,
  String initialLocation = '/pc/events',
}) {
  final router = GoRouter(
    initialLocation: initialLocation,
    routes: [
      GoRoute(
        path: '/pc/events',
        builder: (_, __) => Scaffold(body: GlobalEventsList(shellPets: pets)),
      ),
    ],
  );

  return ProviderScope(
    overrides: [
      petListProvider.overrideWith(() => TestPetListNotifier(pets)),
      healthEntriesNotifierProvider.overrideWith(notifierFactory),
      ...guardianEventsTestOverrides,
    ],
    child: MaterialApp.router(
      theme: AppTheme.lightTheme.copyWith(
        splashFactory: NoSplash.splashFactory,
      ),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      routerConfig: router,
    ),
  );
}

/// [PetCareDueEventsScreen] with a pet-provider that errors — tests pet-load
/// error recovery UI.
Widget buildScreenWithPetError() {
  return ProviderScope(
    overrides: [
      petListProvider.overrideWith(TestErrorPetListNotifier.new),
      healthEntriesNotifierProvider.overrideWith(TestErrorEntriesNotifier.new),
      ...guardianEventsTestOverrides,
    ],
    child: MaterialApp(
      theme: AppTheme.lightTheme.copyWith(
        splashFactory: NoSplash.splashFactory,
      ),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: const Scaffold(body: PetCareDueEventsScreen()),
    ),
  );
}

// ---------------------------------------------------------------------------
// Private default entries
// ---------------------------------------------------------------------------

final _ownedDefaultEntry = scheduledEntry(
  id: 'entry-owned',
  petId: 'pet-owned',
  name: 'Heartgard',
  dueInDays: 30,
  careFamily: 'parasite_prevention',
);

final _fosterDefaultEntry = scheduledEntry(
  id: 'entry-foster',
  petId: 'pet-foster',
  name: 'Flea treatment',
  dueInDays: -2,
  careFamily: 'parasite_prevention',
);

final _sharedDefaultEntry = HealthEntry(
  id: 'entry-shared',
  petId: 'pet-shared',
  name: 'Grooming',
  type: HealthEntryType.other,
  dosage: 'Full groom',
  frequency: HealthFrequency.once,
  startDate: DateTime(2025, 1, 1),
  completedOn: DateTime(2025, 3, 1),
  nextDueDate: DateTime(9999, 12, 31),
);

final _defaultEntries = [
  _ownedDefaultEntry,
  _fosterDefaultEntry,
  _sharedDefaultEntry,
];

/// Opens a collection-filter control and toggles a choice.
Future<void> tapCollectionFilterChoice(
  WidgetTester tester, {
  required String dimensionId,
  required String choiceId,
  bool inMore = false,
}) async {
  final mobileTrigger = find.byKey(
    const Key('collection_filter_mobile_trigger'),
  );
  if (mobileTrigger.evaluate().isNotEmpty) {
    await tester.tap(mobileTrigger);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(Key('filter_sheet_${dimensionId}_$choiceId')));
    await tester.pumpAndSettle();
    return;
  }

  await tester.binding.setSurfaceSize(const Size(1024, 900));

  if (inMore) {
    final choiceKey = Key('filter_more_${dimensionId}_$choiceId');
    if (find.byKey(choiceKey).evaluate().isEmpty) {
      await tester.tap(find.byKey(const Key('collection_filter_more_trigger')));
      await tester.pumpAndSettle();
    }
    await tester.tap(find.byKey(choiceKey));
  } else {
    final choiceKey = Key('filter_choice_${dimensionId}_$choiceId');
    if (find.byKey(choiceKey).evaluate().isEmpty) {
      await tester.tap(
        find.byKey(Key('filter_dimension_trigger_$dimensionId')),
      );
      await tester.pumpAndSettle();
    }
    await tester.tap(find.byKey(choiceKey));
  }
  await tester.pumpAndSettle();
}
