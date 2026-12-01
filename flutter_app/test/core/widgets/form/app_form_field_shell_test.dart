import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_boundary_borders.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/core/widgets/form/app_form_field_shell.dart';

void main() {
  testWidgets('shows focus halo when inner field is focused', (tester) async {
    final focusNode = FocusNode();
    addTearDown(focusNode.dispose);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: AppFormFieldShell(
            focusNode: focusNode,
            child: TextField(
              focusNode: focusNode,
              decoration: const InputDecoration(hintText: 'Search'),
            ),
          ),
        ),
      ),
    );

    final shellFinder = find.byType(AnimatedContainer);
    expect(shellFinder, findsOneWidget);
    var decoration = tester
        .widget<AnimatedContainer>(shellFinder.first)
        .decoration;
    expect(decoration, isNull);

    focusNode.requestFocus();
    await tester.pumpAndSettle();

    decoration = tester.widget<AnimatedContainer>(shellFinder.first).decoration;
    expect(decoration, isA<BoxDecoration>());
    final box = decoration! as BoxDecoration;
    expect(box.boxShadow, AppBoundaryBorders.focusHalo());
  });
}
