import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_list/care_list_skeleton.dart';

void main() {
  testWidgets('placeholder group matches the loaded list geometry', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: const Scaffold(
          body: SingleChildScrollView(child: CareListSkeleton()),
        ),
      ),
    );
    final group = tester.getRect(
      find.byKey(const Key('pet_care_collection_inset_list')),
    );
    // Test surface is 800 px wide; the page inset is 16 px.
    expect((group.left, group.right), (16, 784));
    // Same height as the static Today heading, so content does not jump on load.
    expect(group.top, 36);
  });
}
