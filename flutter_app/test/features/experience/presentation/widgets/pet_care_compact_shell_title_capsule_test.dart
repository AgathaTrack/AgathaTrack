import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_compact_shell_title_capsule.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

Widget _wrap(Widget child) {
  return MaterialApp(
    localizationsDelegates: const [
      AppLocalizations.delegate,
      GlobalMaterialLocalizations.delegate,
      GlobalWidgetsLocalizations.delegate,
      GlobalCupertinoLocalizations.delegate,
    ],
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(body: Center(child: child)),
  );
}

void main() {
  testWidgets('root capsule shows title without back control', (tester) async {
    await tester.pumpWidget(
      _wrap(
        const PetCareCompactShellTitleCapsule(
          title: 'Care',
          isRoot: true,
          onBackPressed: _noop,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('pet_care_compact_title_capsule')),
      findsOneWidget,
    );
    expect(find.text('Care'), findsOneWidget);
    expect(find.byKey(const Key('experience_back_button')), findsNothing);
  });

  testWidgets('detail capsule exposes back control inside capsule', (
    tester,
  ) async {
    var backTaps = 0;
    await tester.pumpWidget(
      _wrap(
        PetCareCompactShellTitleCapsule(
          title: 'Buddy',
          isRoot: false,
          onBackPressed: () => backTaps += 1,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('experience_back_button')), findsOneWidget);
    await tester.tap(find.byKey(const Key('experience_back_button')));
    expect(backTaps, 1);
  });
}

void _noop() {}
