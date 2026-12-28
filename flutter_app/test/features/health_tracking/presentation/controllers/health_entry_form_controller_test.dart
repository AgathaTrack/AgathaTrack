import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/care/care_suggestion_form_accept.dart';
import 'package:pet_profile_app/core/utils/calendar_date.dart';
import 'package:pet_profile_app/features/care_taxonomy/care_taxonomy.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/recurrence_anchor.dart';
import 'package:pet_profile_app/features/health_tracking/domain/repositories/health_repository.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/controllers/health_entry_form_constants.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/controllers/health_entry_form_controller.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/controllers/health_entry_form_outcomes.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';

class _EmptyHealthEntriesNotifier extends HealthEntriesNotifier {
  @override
  Future<List<HealthEntry>> build() async => [];
}

class _FakeHealthRepository implements HealthRepository {
  HealthEntry? entryToReturn;
  bool getEntryThrows = false;

  @override
  Future<HealthEntry?> getEntry(String id) async {
    if (getEntryThrows) throw Exception('network');
    return entryToReturn;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  group('HealthEntryFormController', () {
    late ProviderContainer container;
    late _FakeHealthRepository repository;

    HealthEntryFormController controller([
      HealthEntryFormParams params = const HealthEntryFormParams(),
    ]) {
      return container.read(healthEntryFormControllerProvider(params).notifier);
    }

    HealthEntryFormState readState([
      HealthEntryFormParams params = const HealthEntryFormParams(),
    ]) {
      return container.read(healthEntryFormControllerProvider(params));
    }

    setUp(() {
      repository = _FakeHealthRepository();
      container = ProviderContainer(
        overrides: [healthRepositoryProvider.overrideWithValue(repository)],
      );
    });

    tearDown(() => container.dispose());

    test('initializes type and pet from params', () {
      const params = HealthEntryFormParams(
        petId: 'pet-1',
        initialType: HealthEntryType.preventive,
      );
      final state = readState(params);
      expect(state.type, HealthEntryType.preventive);
      expect(state.selectedPetIds, {'pet-1'});
      expect(state.isEdit, false);
    });

    test('validateDocument rejects unsupported format and oversized files', () {
      final c = controller();
      expect(
        c.validateDocument('report.exe', 100),
        HealthDocumentValidationError.unsupportedFormat,
      );
      expect(
        c.validateDocument('scan.pdf', healthDocumentMaxBytes + 1),
        HealthDocumentValidationError.tooLarge,
      );
      expect(c.validateDocument('scan.pdf', 1024), isNull);
    });

    test('submit fails when name is empty', () async {
      final c = controller(const HealthEntryFormParams(petId: 'pet-1'));
      c.setDueDate(DateTime(2026, 7, 10));
      final outcome = await c.submit();
      expect(outcome, isA<HealthEntrySubmitValidationFailed>());
      expect(
        (outcome as HealthEntrySubmitValidationFailed).reason,
        HealthEntrySubmitValidation.nameRequired,
      );
    });

    test(
      'submit fails when due and completed dates are both missing',
      () async {
        final c = controller();
        c.setName('Meds');
        final outcome = await c.submit();
        expect(outcome, isA<HealthEntrySubmitValidationFailed>());
        expect(
          (outcome as HealthEntrySubmitValidationFailed).reason,
          HealthEntrySubmitValidation.dueOrCompletedRequired,
        );
      },
    );

    test('submit fails when no pets are selected', () async {
      final c = controller();
      c.setName('Meds');
      c.setDueDate(DateTime(2026, 7, 10));
      final outcome = await c.submit();
      expect(outcome, isA<HealthEntrySubmitValidationFailed>());
      expect(
        (outcome as HealthEntrySubmitValidationFailed).reason,
        HealthEntrySubmitValidation.noPetsSelected,
      );
    });

    test('prompts to mark completed for past one-off due dates', () {
      final c = controller(const HealthEntryFormParams(petId: 'pet-1'));
      c.setDueDate(
        calendarDateOnly(DateTime.now().subtract(const Duration(days: 1))),
      );
      final prompt = c.markCompletedPromptIfNeeded();
      expect(prompt, isNotNull);
      expect(prompt!.isPast, isTrue);
    });

    test('loadEntry maps repository entry into form state', () async {
      repository.entryToReturn = HealthEntry(
        id: 'entry-1',
        petId: 'pet-9',
        name: 'Rabies',
        type: HealthEntryType.preventive,
        dosage: '1 ml',
        frequency: HealthFrequency.custom,
        frequencyDays: 14,
        frequencyInterval: 1,
        startDate: DateTime(2026, 1, 1),
        nextDueDate: DateTime(2026, 7, 1),
        completedOn: null,
        recurrenceAnchor: RecurrenceAnchor.fromDueDate,
        notes: 'Annual',
        remindDaysBefore: 3,
      );

      final c = controller();
      final loaded = await c.loadEntry('entry-1');
      final state = readState();

      expect(loaded, isTrue);
      expect(state.name, 'Rabies');
      expect(state.dosage, '1 ml');
      expect(state.notes, 'Annual');
      expect(state.isEdit, isTrue);
      expect(state.type, HealthEntryType.preventive);
      expect(state.frequency, HealthFrequency.daily);
      expect(state.frequencyInterval, 14);
      expect(state.selectedPetIds, {'pet-9'});
      expect(state.remindDaysBefore, 3);
      expect(state.recurrenceAnchor, RecurrenceAnchor.fromDueDate);
    });

    test('setName setDosage setNotes update state', () {
      final c = controller();
      c.setName('Heartgard');
      c.setDosage('1 chew');
      c.setNotes('With food');
      final state = readState();
      expect(state.name, 'Heartgard');
      expect(state.dosage, '1 chew');
      expect(state.notes, 'With food');
    });

    test('schedule times toggle and sorting', () {
      final c = controller();
      expect(readState().scheduleAtSpecificTimes, isFalse);

      c.setScheduleAtSpecificTimes(true);
      c.setScheduleTime(0, '20:00');
      c.addScheduleTime();
      c.setScheduleTime(0, '08:00');

      final state = readState();
      expect(state.scheduleAtSpecificTimes, isTrue);
      expect(state.scheduleTimes, ['08:00', '20:00']);
    });

    test(
      'submit with careRecommendationId invokes suggestion accept handler',
      () async {
        var acceptCalled = false;
        const params = HealthEntryFormParams(
          petId: 'pet-1',
          initialPlanningMode: CarePlanningMode.planned,
          initialCareFamily: CareFamily.weightMonitoring,
          initialRoutineName: 'Monthly weight check',
          initialFrequencyWire: 'monthly',
          initialFrequencyInterval: 1,
          careRecommendationId: 'rec-1',
        );
        container.dispose();
        container = ProviderContainer(
          overrides: [
            healthRepositoryProvider.overrideWithValue(repository),
            healthEntriesNotifierProvider.overrideWith(
              _EmptyHealthEntriesNotifier.new,
            ),
            careSuggestionFormAcceptHandlerProvider.overrideWith(
              (ref) => (innerRef, request) async {
                acceptCalled = true;
                expect(request.recommendationId, 'rec-1');
                expect(request.petId, 'pet-1');
                expect(request.frequencyWire, 'monthly');
                expect(request.name, 'Monthly weight check');
                return const CareSuggestionFormAcceptResult(
                  healthEntryId: 'entry-new',
                );
              },
            ),
          ],
        );

        final c = controller(params);
        final outcome = await c.submit();

        expect(acceptCalled, isTrue);
        expect(outcome, isA<HealthEntrySubmitSuccess>());
        final success = outcome as HealthEntrySubmitSuccess;
        expect(success.careSuggestionRoutineName, 'Monthly weight check');
        expect(success.entryIds, ['entry-new']);
      },
    );

    test('loadEntry restores schedule times', () async {
      repository.entryToReturn = HealthEntry(
        id: 'entry-1',
        petId: 'pet-9',
        name: 'Meds',
        type: HealthEntryType.medication,
        frequency: HealthFrequency.daily,
        startDate: DateTime(2026, 1, 1),
        nextDueDate: DateTime(2026, 7, 1),
        scheduleTimes: ['08:00', '20:00'],
      );

      final c = controller();
      await c.loadEntry('entry-1');
      final state = readState();
      expect(state.scheduleAtSpecificTimes, isTrue);
      expect(state.scheduleTimes, ['08:00', '20:00']);
    });

    test('a load failure is reported (B-10.2)', () async {
      repository.getEntryThrows = true;
      const params = HealthEntryFormParams(entryId: 'entry-1', petId: 'pet-9');
      final c = controller(params);
      final loaded = await c.loadEntry('entry-1');
      expect(loaded, isFalse);
      final state = readState(params);
      expect(state.editLoadFailed, isTrue);
    });

    test('care that no longer exists is reported', () async {
      repository.entryToReturn = null;
      const params = HealthEntryFormParams(entryId: 'missing', petId: 'pet-9');
      final c = controller(params);
      await c.loadEntry('missing');
      expect(readState(params).editNotFound, isTrue);
    });
  });
}
