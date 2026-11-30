import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/core/widgets/async_state/contextual_missing_record_state.dart';

void main() {
  testWidgets('uses primary recovery control with 48dp minimum', (
    tester,
  ) async {
    var tapped = false;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: ContextualMissingRecordState(
            title: 'Pet not found',
            detail: 'This pet is not in your list.',
            recoveryLabel: 'Back to pets',
            recoveryKey: const Key('recovery'),
            onRecovery: () => tapped = true,
          ),
        ),
      ),
    );

    expect(find.byIcon(Icons.error_outline), findsNothing);
    expect(find.byIcon(Icons.pets_outlined), findsOneWidget);
    expect(find.text('Back to pets'), findsOneWidget);

    final buttonSize = tester.getSize(find.byKey(const Key('recovery')));
    expect(buttonSize.height, greaterThanOrEqualTo(48));
    expect(buttonSize.width, greaterThanOrEqualTo(48));

    await tester.tap(find.byKey(const Key('recovery')));
    expect(tapped, isTrue);
  });
}
