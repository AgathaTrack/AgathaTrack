import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/widgets/form/app_form_actions_bar.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  const save = Key('save');
  const cancel = Key('cancel');

  Future<void> pump(
    WidgetTester tester, {
    required double width,
    double textScale = 1,
  }) => tester.pumpWidget(
    MaterialApp(
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(
          context,
        ).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Scaffold(
        body: Align(
          alignment: Alignment.topLeft,
          child: SizedBox(
            width: width,
            child: AppFormActionsBar(
              isLoading: false,
              isDirty: true,
              onSave: () {},
              onCancel: () {},
              saveLabel: 'Save',
              saveKey: save,
              cancelKey: cancel,
            ),
          ),
        ),
      ),
    ),
  );

  bool sideBySide(WidgetTester tester) =>
      tester.getCenter(find.byKey(save)).dy ==
      tester.getCenter(find.byKey(cancel)).dy;

  testWidgets('Cancel and Save share a row when their labels fit', (
    tester,
  ) async {
    await pump(tester, width: 320);
    expect(sideBySide(tester), isTrue);
  });

  testWidgets('they stack, Save first, when space or text size asks for it', (
    tester,
  ) async {
    for (final (width, scale) in [(254.0, 1.0), (400.0, 2.0)]) {
      await pump(tester, width: width, textScale: scale);
      expect(
        tester.getBottomLeft(find.byKey(save)).dy,
        lessThan(tester.getTopLeft(find.byKey(cancel)).dy),
      );
      expect(tester.takeException(), isNull);
    }
  });
}
