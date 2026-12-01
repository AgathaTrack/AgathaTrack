import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/widgets/layout/app_content_breakpoints.dart';
import 'package:pet_profile_app/core/widgets/layout/app_content_width.dart';

void main() {
  testWidgets('AppContentWidth caps width by role', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            width: 2000,
            child: AppContentWidth(
              role: AppContentWidthRole.formReader,
              child: ColoredBox(
                color: Colors.red,
                child: SizedBox(
                  key: const Key('inner'),
                  height: 40,
                  width: double.infinity,
                ),
              ),
            ),
          ),
        ),
      ),
    );

    final box = tester.getSize(find.byKey(const Key('inner')));
    expect(
      box.width,
      lessThanOrEqualTo(AppContentBreakpoints.formReaderMaxWidth),
    );
  });
}
