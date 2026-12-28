import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/domain/repositories/health_repository.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/screens/legacy_care_edit_redirect_screen.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

class _Repository extends Fake implements HealthRepository {
  _Repository(this.answers);

  /// One answer per read: an entry, null for "no such care", or an error.
  final List<Object?> answers;

  @override
  Future<HealthEntry?> getEntry(String id) async {
    final answer = answers.removeAt(0);
    if (answer is Exception) throw answer;
    return answer as HealthEntry?;
  }
}

/// Old `/health/edit/:id` links (CARE-ITEM-R-033).
void main() {
  final entry = HealthEntry(
    id: 'entry-1',
    petId: 'pet-1',
    name: 'Tablet',
    type: HealthEntryType.medication,
    frequency: HealthFrequency.daily,
    frequencyInterval: 1,
    startDate: DateTime(2027),
    nextDueDate: DateTime(2027),
  );

  Future<void> open(WidgetTester tester, List<Object?> answers) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          healthRepositoryProvider.overrideWithValue(_Repository(answers)),
        ],
        child: MaterialApp.router(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          routerConfig: GoRouter(
            initialLocation: '/health/edit/entry-1',
            routes: [
              GoRoute(
                path: '/health/edit/:id',
                builder: (_, state) => LegacyCareEditRedirectScreen(
                  entryId: state.pathParameters['id']!,
                ),
              ),
              GoRoute(
                path: '/pet/:petId/events/:entryId',
                builder: (_, state) => Text('Care ${state.uri}'),
              ),
            ],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('opens the care itself', (tester) async {
    await open(tester, [entry]);
    expect(find.text('Care /pet/pet-1/events/entry-1'), findsOneWidget);
  });

  testWidgets('says when there is no such care', (tester) async {
    await open(tester, [null]);
    expect(find.text('Entry not found'), findsOneWidget);
  });

  testWidgets('can try again when the care does not load', (tester) async {
    await open(tester, [Exception('offline'), entry]);
    await tester.tap(find.byKey(const Key('legacy_care_edit_retry')));
    await tester.pumpAndSettle();
    expect(find.text('Care /pet/pet-1/events/entry-1'), findsOneWidget);
  });
}
