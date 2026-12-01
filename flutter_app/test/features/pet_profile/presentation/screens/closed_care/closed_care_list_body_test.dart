import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/screens/closed_care/closed_care_list_body.dart';
import 'package:pet_profile_app/features/health_tracking/domain/entities/health_entry.dart';
import 'package:pet_profile_app/features/health_tracking/presentation/providers/health_providers.dart';
import 'package:pet_profile_app/features/pet_profile/presentation/providers/care_progression_providers.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

class _LoadingHealthEntriesNotifier extends HealthEntriesNotifier {
  _LoadingHealthEntriesNotifier(this._completer);

  final Completer<List<HealthEntry>> _completer;

  @override
  Future<List<HealthEntry>> build() => _completer.future;

  @override
  Future<void> refresh() async {}
}

void main() {
  testWidgets('loading shows labelled progress, not raw error text', (
    tester,
  ) async {
    final completer = Completer<List<HealthEntry>>();
    final container = ProviderContainer(
      overrides: [
        healthEntriesNotifierProvider.overrideWith(
          () => _LoadingHealthEntriesNotifier(completer),
        ),
        petCareEstablishmentsProvider.overrideWith((ref, petId) async => []),
      ],
    );
    addTearDown(container.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: ClosedCareListBody(petId: 'pet-1', onBack: () {}),
          ),
        ),
      ),
    );
    await tester.pump();

    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.textContaining('Exception'), findsNothing);
  });
}
