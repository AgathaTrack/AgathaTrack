import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/core/widgets/form/app_form_actions_bar.dart';
import 'package:pet_profile_app/core/widgets/form/app_form_labeled_field.dart';
import 'package:pet_profile_app/core/widgets/form/app_form_section.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

void main() {
  testWidgets('AppFormSection renders title and child', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AppFormSection(
            title: 'Details',
            children: [const Text('Field content')],
          ),
        ),
      ),
    );

    expect(find.text('Details'), findsOneWidget);
    expect(find.text('Field content'), findsOneWidget);
  });

  testWidgets('AppFormLabeledField renders external label', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AppFormLabeledField(
            label: 'Name',
            child: TextFormField(decoration: const InputDecoration()),
          ),
        ),
      ),
    );

    expect(find.text('Name'), findsOneWidget);
    expect(find.byType(TextFormField), findsOneWidget);
  });

  testWidgets('AppFormLabeledField associates label with child semantics', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AppFormLabeledField(
            label: 'Email',
            subtitle: 'Optional',
            child: TextFormField(decoration: const InputDecoration()),
          ),
        ),
      ),
    );

    expect(find.bySemanticsLabel('Email. Optional'), findsOneWidget);
  });

  testWidgets('AppFormLabeledField shows error over helper text', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AppFormLabeledField(
            label: 'Name',
            helperText: 'Optional nickname',
            errorText: 'Name is required',
            child: TextFormField(decoration: const InputDecoration()),
          ),
        ),
      ),
    );

    expect(find.text('Name is required'), findsOneWidget);
    expect(find.text('Optional nickname'), findsNothing);
  });

  testWidgets('AppFormActionsBar shows blocked reason when Save disabled', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: AppFormActionsBar(
            isLoading: false,
            isDirty: false,
            canSave: false,
            saveBlockedReason: 'Make a change to save.',
            onSave: () {},
            onCancel: () {},
            saveLabel: 'Save',
          ),
        ),
      ),
    );

    expect(find.text('Make a change to save.'), findsOneWidget);
    final save = tester.widget<FilledButton>(find.byType(FilledButton));
    expect(save.onPressed, isNull);
  });
}
