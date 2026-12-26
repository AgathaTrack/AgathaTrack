import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/widgets/shell_plain_back_button.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  testWidgets('uses 20px heading-coloured arrow and Back label', (
    tester,
  ) async {
    var taps = 0;
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(body: ShellPlainBackButton(onPressed: () => taps++)),
      ),
    );
    await tester.pumpAndSettle();

    final icon = tester.widget<Icon>(
      find.descendant(
        of: find.byType(ShellPlainBackButton),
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
    expect(
      tester.getSemantics(find.byKey(const Key('experience_back_button'))),
      isSemantics(
        identifier: 'experience_back_button',
        label: 'Back',
        isButton: true,
        hasTapAction: true,
      ),
    );
    await tester.tap(find.byKey(const Key('experience_back_button')));
    expect(taps, 1);
    handle.dispose();
  });

  testWidgets('title-aligned slot keeps 48x48 hit target', (tester) async {
    var taps = 0;
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: Center(
            child: ShellPlainBackButton(
              titleAlignedLeadingSlot: true,
              onPressed: () => taps++,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final origin = tester.getTopLeft(find.byType(ShellPlainBackButton));
    await tester.tapAt(
      origin +
          Offset(
            ShellPlainBackButton.touchSize - 2,
            ShellPlainBackButton.touchSize / 2,
          ),
    );
    expect(taps, 1);
  });
}
