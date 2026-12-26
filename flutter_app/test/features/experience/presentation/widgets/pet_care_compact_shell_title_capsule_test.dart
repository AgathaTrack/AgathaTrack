import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/widgets/shell_plain_back_button.dart';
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

  testWidgets('detail back is plain arrow with Back semantics', (tester) async {
    await tester.pumpWidget(
      _wrap(
        const PetCareCompactShellTitleCapsule(
          title: 'Care details',
          isRoot: false,
          onBackPressed: _noop,
        ),
      ),
    );
    await tester.pumpAndSettle();

    final icon = tester.widget<Icon>(
      find.descendant(
        of: find.byKey(const Key('experience_back_button')),
        matching: find.byType(Icon),
      ),
    );
    expect(icon.size, ShellPlainBackButton.iconSize);
    final iconButton = tester.widget<IconButton>(
      find.byKey(const Key('experience_back_button')),
    );
    expect(
      iconButton.style?.foregroundColor?.resolve({}),
      AppColorTokens.heading,
    );
    expect(find.byTooltip('Back'), findsOneWidget);
  });

  testWidgets('detail title aligns horizontally with root title', (
    tester,
  ) async {
    final rootKey = GlobalKey();
    final detailKey = GlobalKey();
    await tester.pumpWidget(
      _wrap(
        Column(
          children: [
            PetCareCompactShellTitleCapsule(
              key: rootKey,
              title: 'Care',
              isRoot: true,
              onBackPressed: _noop,
            ),
            PetCareCompactShellTitleCapsule(
              key: detailKey,
              title: 'Care details',
              isRoot: false,
              onBackPressed: _noop,
            ),
          ],
        ),
      ),
    );
    await tester.pumpAndSettle();

    final rootTitleDx = tester.getTopLeft(find.text('Care')).dx;
    final detailTitleDx = tester.getTopLeft(find.text('Care details')).dx;
    expect(detailTitleDx, rootTitleDx);
  });

  testWidgets(
    'detail back control is its own button, not merged into the title',
    (tester) async {
      // Regression guard: the back control must stay a separate button node.
      // If it merges into the title header, assistive tech and role-based
      // automation lose the Back button (CFR-01b, #3221).
      final handle = tester.ensureSemantics();
      await tester.pumpWidget(
        _wrap(
          PetCareCompactShellTitleCapsule(
            title: 'Buddy',
            isRoot: false,
            onBackPressed: _noop,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        tester.getSemantics(find.bySemanticsLabel(RegExp(r'^Back$'))),
        isSemantics(label: 'Back', isButton: true, hasTapAction: true),
      );
      handle.dispose();
    },
  );
}

void _noop() {}
