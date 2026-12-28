import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/providers/api_base_url_provider.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/repositories/health_repository.dart';
import 'package:pet_profile_app/features/health_tracking/domain/usecases/create_health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/usecases/get_health_entries.dart';
import 'package:pet_profile_app/features/care_taxonomy/domain/care_importance.dart';
import 'package:pet_profile_app/features/care_taxonomy/domain/care_planning_mode.dart';
import 'package:pet_profile_app/features/care_taxonomy/domain/care_setting.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/care_family.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/controllers/health_entry_form_constants.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/screens/health_entry_form_screen.dart';
import 'package:pet_profile_app/features/pet_profile/domain/entities/pet.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/pet_providers.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/screens/widgets/health_events_section.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

class _TwoPetsNotifier extends PetListNotifier {
  @override
  Future<List<Pet>> build() async => const [
    Pet(id: 'p1', name: 'Rex', species: 'Dog'),
    Pet(id: 'p2', name: 'Milo', species: 'Cat'),
  ];
}

class _LogOnlyPetNotifier extends PetListNotifier {
  @override
  Future<List<Pet>> build() async => const [
    Pet(id: 'p1', name: 'Rex', species: 'Dog', canManageCareItems: false),
  ];
}

class _NoPetsNotifier extends PetListNotifier {
  @override
  Future<List<Pet>> build() async => const [];
}

class _EmptyHealthEntriesNotifier extends HealthEntriesNotifier {
  @override
  Future<List<HealthEntry>> build() async => [];
}

class _RecordingHealthRepository implements HealthRepository {
  _RecordingHealthRepository(this.seed);

  final HealthEntry seed;
  HealthEntry? lastCreated;

  @override
  Future<HealthEntry> createEntry(HealthEntry entry) async {
    lastCreated = entry;
    return entry.copyWith(id: 'created-entry');
  }

  @override
  Future<HealthEntry?> getEntry(String id) async => seed;

  @override
  Future<List<HealthEntry>> getEntries({
    String? petId,
    HealthEntryType? type,
  }) async => [seed];

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Widget _wrap(PetListNotifier Function() notifier, {Locale? locale}) {
  return ProviderScope(
    overrides: [
      petListProvider.overrideWith(notifier),
      apiBaseUrlProvider.overrideWithValue('http://test.local'),
    ],
    child: MaterialApp(
      locale: locale,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: const HealthEntryFormScreen(),
    ),
  );
}

Widget _wrapPetProfileHealthEventFlow() {
  final router = GoRouter(
    initialLocation: '/pet/p1',
    routes: [
      GoRoute(
        path: '/pet/:petId',
        builder: (context, state) {
          final petId = state.pathParameters['petId']!;
          return Scaffold(
            appBar: AppBar(title: Text('Pet profile for $petId')),
            body: SingleChildScrollView(
              child: HealthEventsSection(petId: petId),
            ),
          );
        },
      ),
      GoRoute(
        path: '/pet/:petId/care/add',
        builder: (context, state) {
          final petId = state.pathParameters['petId']!;
          return HealthEntryFormScreen(petId: petId);
        },
      ),
    ],
  );

  return ProviderScope(
    overrides: [
      petListProvider.overrideWith(_TwoPetsNotifier.new),
      healthEntriesNotifierProvider.overrideWith(
        _EmptyHealthEntriesNotifier.new,
      ),
      apiBaseUrlProvider.overrideWithValue('http://test.local'),
    ],
    child: MaterialApp.router(
      routerConfig: router,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
    ),
  );
}

Widget _wrapAddFlow({required _RecordingHealthRepository repository}) {
  final router = GoRouter(
    initialLocation: '/pet/p1/care/add',
    routes: [
      GoRoute(
        path: '/pet/:petId/care/add',
        builder: (context, state) =>
            HealthEntryFormScreen(petId: state.pathParameters['petId']),
      ),
      GoRoute(
        path: '/pet/:petId',
        builder: (context, state) =>
            Scaffold(body: Text('Pet ${state.pathParameters['petId']}')),
      ),
    ],
  );

  return ProviderScope(
    overrides: [
      petListProvider.overrideWith(_TwoPetsNotifier.new),
      healthEntriesNotifierProvider.overrideWith(
        _EmptyHealthEntriesNotifier.new,
      ),
      createHealthEntryProvider.overrideWithValue(
        CreateHealthEntry(repository),
      ),
      getHealthEntriesProvider.overrideWithValue(GetHealthEntries(repository)),
      apiBaseUrlProvider.overrideWithValue('http://test.local'),
    ],
    child: MaterialApp.router(
      routerConfig: router,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
    ),
  );
}

Future<void> _scrollTo(WidgetTester tester, Finder finder) async {
  await tester.scrollUntilVisible(
    finder,
    120,
    scrollable: find.byType(Scrollable).first,
  );
  await tester.pumpAndSettle();
}

Future<void> _fillMinimalAddForm(WidgetTester tester) async {
  await tester.enterText(
    find.byKey(const Key('health_name_field')),
    'Evening pill',
  );
  final dueField = find.bySemanticsLabel(RegExp(r'Due date:'));
  await _scrollTo(tester, dueField);
  await tester.tap(dueField);
  await tester.pumpAndSettle();
  final ok = find.widgetWithText(TextButton, 'OK');
  if (ok.evaluate().isNotEmpty) {
    await tester.tap(ok);
  } else {
    await tester.tap(find.text('OK'));
  }
  await tester.pumpAndSettle();
}

Future<void> _selectCareFamily(WidgetTester tester, String label) async {
  await _scrollTo(tester, find.byKey(const Key('care_family_picker')));
  await tester.tap(find.byKey(const Key('care_family_picker')));
  await tester.pumpAndSettle();
  final option = find.text(label).last;
  await _scrollTo(tester, option);
  await tester.tap(option);
  await tester.pumpAndSettle();
}

Future<void> _expandAdvancedSettings(WidgetTester tester) async {
  await _scrollTo(
    tester,
    find.byKey(const Key('health_entry_advanced_settings')),
  );
  await tester.tap(find.byKey(const Key('health_entry_advanced_settings')));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('renders the add form with localized pet selector (EN)', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(_wrap(_TwoPetsNotifier.new));
    // Resolve AppLocalizations + the petListProvider future.
    await tester.pump();
    await tester.pump();

    expect(find.byType(HealthEntryFormScreen), findsOneWidget);
    expect(find.text('Add care'), findsOneWidget);
    // Localized strings from the _PetSelector helper widget.
    expect(find.text('Select Pets'), findsOneWidget);
    expect(find.text('At least one pet must be selected'), findsOneWidget);
    expect(find.text('Select All'), findsOneWidget);
    expect(find.text('Clear'), findsOneWidget);
    // Classification and frequency are localized (not enum.label English).
    expect(find.text('Care category'), findsOneWidget);
    await _selectCareFamily(tester, 'Medication');
    await _expandAdvancedSettings(tester);
    // Documents and where/priority live under Advanced settings (D-CIE-027).
    expect(find.text('Documents'), findsOneWidget);
    expect(
      find.text('up to 4 documents (jpg, png, pdf), max 2 MB'),
      findsOneWidget,
    );
    expect(healthDocumentAllowedExtensions, ['jpg', 'jpeg', 'png', 'pdf']);
    expect(healthDocumentMaxBytes, 2 * 1024 * 1024);
    expect(find.text('Where'), findsOneWidget);
    expect(find.text('Priority'), findsOneWidget);
    expect(find.text('Advanced settings'), findsOneWidget);
    expect(find.text('Does not repeat'), findsOneWidget);
    expect(find.byKey(const Key('care_planning_toggle')), findsOneWidget);
    expect(find.text('Plan this care'), findsOneWidget);
    expect(find.text('Already happened'), findsOneWidget);
  });

  testWidgets('add link is refused for a pet the person only logs care for', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          petListProvider.overrideWith(_LogOnlyPetNotifier.new),
          apiBaseUrlProvider.overrideWithValue('http://test.local'),
        ],
        child: const MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: HealthEntryFormScreen(petId: 'p1'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('health_entry_not_allowed')), findsOneWidget);
    expect(find.byType(TextFormField), findsNothing);
  });

  testWidgets('record mode hides schedule and reminders', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          petListProvider.overrideWith(_TwoPetsNotifier.new),
          apiBaseUrlProvider.overrideWithValue('http://test.local'),
        ],
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: const HealthEntryFormScreen(
            petId: 'p1',
            initialPlanningMode: CarePlanningMode.unplanned,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('Record care'), findsOneWidget);
    expect(find.text('Does not repeat'), findsNothing);
    expect(find.text('Remind me'), findsNothing);
    expect(find.bySemanticsLabel(RegExp(r'Due date:')), findsNothing);
    expect(find.bySemanticsLabel(RegExp(r'Completed on:')), findsOneWidget);
  });

  testWidgets('shows localized empty-pets message when no pets exist', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(_wrap(_NoPetsNotifier.new));
    await tester.pump();
    await tester.pump();

    expect(find.text('No pets found. Please add a pet first.'), findsOneWidget);
  });

  testWidgets('renders French translations when locale is fr', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(
      _wrap(_TwoPetsNotifier.new, locale: const Locale('fr')),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('Ajouter un soin'), findsOneWidget);
    expect(find.text('Sélectionner les animaux'), findsOneWidget);
    expect(find.text('Tout sélectionner'), findsOneWidget);
    expect(find.text('Catégorie de soins'), findsOneWidget);
    await _selectCareFamily(tester, 'Médicament');
    await _expandAdvancedSettings(tester);
    expect(find.text('Documents'), findsOneWidget);
    expect(find.text('Où'), findsOneWidget);
    expect(find.text('Priorité'), findsOneWidget);
    expect(find.text('Paramètres avancés'), findsOneWidget);
    expect(find.text('Ne se répète pas'), findsOneWidget);
  });

  testWidgets(
    'pet profile add flow preselects that pet and back returns to profile',
    (WidgetTester tester) async {
      await tester.pumpWidget(_wrapPetProfileHealthEventFlow());
      await tester.pumpAndSettle();

      expect(find.text('Pet profile for p1'), findsOneWidget);

      await tester.tap(find.text('Health Events'));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('add_health_event_button')));
      await tester.pumpAndSettle();

      expect(find.byType(HealthEntryFormScreen), findsOneWidget);

      final rexChip = tester.widget<FilterChip>(
        find.widgetWithText(FilterChip, 'Rex'),
      );
      final miloChip = tester.widget<FilterChip>(
        find.widgetWithText(FilterChip, 'Milo'),
      );
      expect(rexChip.selected, isTrue);
      expect(miloChip.selected, isFalse);

      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();

      expect(find.byType(HealthEntryFormScreen), findsNothing);
      expect(find.text('Pet profile for p1'), findsOneWidget);
    },
  );

  test('recurring delete copy warns all iterations are removed', () {
    final l = lookupAppLocalizations(const Locale('en'));
    expect(
      l.deleteRecurringEntryNamedConfirm('Heartworm'),
      contains('permanently removed'),
    );
    expect(
      l.deleteRecurringEntryNamedConfirm('Heartworm'),
      contains('iterations'),
    );
  });

  testWidgets('add flow blocks submit until care family is chosen', (
    WidgetTester tester,
  ) async {
    final repository = _RecordingHealthRepository(
      HealthEntry(
        id: '',
        petId: 'p1',
        name: '',
        type: HealthEntryType.medication,
        dosage: '',
        frequency: HealthFrequency.once,
        frequencyInterval: 1,
        startDate: DateTime(2025, 1, 1),
      ),
    );
    await tester.pumpWidget(_wrapAddFlow(repository: repository));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('care_family_picker')), findsOneWidget);

    await _fillMinimalAddForm(tester);
    await _scrollTo(tester, find.byKey(const Key('save_health_entry_button')));
    await tester.tap(find.byKey(const Key('save_health_entry_button')));
    await tester.pump();
    await tester.pump();

    expect(find.text('Choose a care category before saving.'), findsOneWidget);
    expect(repository.lastCreated, isNull);

    await _selectCareFamily(tester, 'Medication');
    await _scrollTo(tester, find.byKey(const Key('save_health_entry_button')));
    await tester.tap(find.byKey(const Key('save_health_entry_button')));
    await tester.pumpAndSettle();

    if (find.byType(AlertDialog).evaluate().isNotEmpty) {
      await tester.tap(find.text('Keep Active'));
      await tester.pumpAndSettle();
    }

    expect(repository.lastCreated, isNotNull);
    expect(repository.lastCreated!.careFamily, CareFamily.medication);
    expect(repository.lastCreated!.careSetting, CareSetting.home);
    expect(repository.lastCreated!.careImportance, CareImportance.essential);
  });
}
