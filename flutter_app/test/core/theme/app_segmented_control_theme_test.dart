import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/theme/app_segmented_control_theme.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';

void main() {
  testWidgets('AppTheme segmented controls use Pet Care selection styling', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: SegmentedButton<int>(
            segments: const [
              ButtonSegment(value: 0, label: Text('A')),
              ButtonSegment(value: 1, label: Text('B')),
            ],
            selected: const {0},
            onSelectionChanged: (_) {},
          ),
        ),
      ),
    );

    final themeStyle = AppTheme.lightTheme.segmentedButtonTheme.style!;
    expect(
      themeStyle.minimumSize?.resolve({}),
      const Size(48, AppSegmentedControlTheme.minHeight),
    );
    expect(
      themeStyle.foregroundColor?.resolve({WidgetState.selected}),
      AppColorTokens.petCareActive,
    );
    expect(
      themeStyle.backgroundColor?.resolve({WidgetState.selected}),
      AppColorTokens.surface,
    );
  });
}
