import 'dart:io';
import 'dart:ui' show Tristate;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:pet_profile_app/core/theme/app_font_families.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/auth/presentation/widgets/landing/landing_auth_card.dart';
import 'package:pet_profile_app/features/auth/presentation/widgets/landing/landing_auth_mode_selector.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

class _Harness extends StatefulWidget {
  const _Harness({
    required this.locale,
    this.textScaler = TextScaler.noScaling,
  });

  final Locale locale;
  final TextScaler textScaler;

  @override
  State<_Harness> createState() => _HarnessState();
}

class _HarnessState extends State<_Harness>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = AppLocalizations.of(context)!;
    return MediaQuery(
      data: MediaQuery.of(context).copyWith(textScaler: widget.textScaler),
      child: LandingAuthCard(
        theme: theme,
        auth: const AuthState(),
        l10n: l10n,
        tabController: _tabController,
        onTabTap: () {},
        loginForm: const SizedBox(key: Key('landing_harness_login_form')),
        signupForm: const SizedBox(key: Key('landing_harness_signup_form')),
      ),
    );
  }
}

Widget _wrap({
  required Locale locale,
  TextScaler textScaler = TextScaler.noScaling,
}) {
  return MaterialApp(
    theme: AppTheme.lightTheme,
    locale: locale,
    localizationsDelegates: const [
      AppLocalizations.delegate,
      GlobalMaterialLocalizations.delegate,
      GlobalWidgetsLocalizations.delegate,
      GlobalCupertinoLocalizations.delegate,
    ],
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(
      body: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24),
          child: _Harness(locale: locale, textScaler: textScaler),
        ),
      ),
    ),
  );
}

void _expectLabelIsNotClipped(WidgetTester tester, String label) {
  expect(tester.takeException(), isNull);
  expect(find.text(label), findsOneWidget);

  final paragraph = tester.renderObject<RenderParagraph>(find.text(label));
  final expectedLayout = TextPainter(
    text: TextSpan(text: label, style: paragraph.text.style),
    textDirection: paragraph.textDirection,
    textScaler: paragraph.textScaler,
    locale: paragraph.locale,
    textAlign: paragraph.textAlign,
  )..layout(maxWidth: paragraph.size.width);

  expect(
    expectedLayout.height,
    lessThanOrEqualTo(paragraph.size.height + 0.5),
    reason:
        'Label "$label" needs ${expectedLayout.height}px but its rendered '
        'paragraph is only ${paragraph.size.height}px high',
  );

  final boxes = paragraph.getBoxesForSelection(
    TextSelection(baseOffset: 0, extentOffset: label.length),
  );
  expect(boxes, isNotEmpty);
  final button = tester.renderObject<RenderBox>(
    find.ancestor(of: find.text(label), matching: find.byType(TextButton)),
  );
  final paragraphToButton = paragraph.getTransformTo(button);
  final paintedBoxes = boxes.map(
    (box) => MatrixUtils.transformRect(
      paragraphToButton,
      Rect.fromLTRB(box.left, box.top, box.right, box.bottom),
    ),
  );
  expect(
    paintedBoxes.every(
      (box) =>
          box.left >= -0.5 &&
          box.top >= -0.5 &&
          box.right <= button.size.width + 0.5 &&
          box.bottom <= button.size.height + 0.5,
    ),
    isTrue,
    reason:
        'Every painted glyph box for "$label" must stay inside the '
        '${button.size} mode button; boxes: $paintedBoxes',
  );
}

Future<void> _pumpCard(
  WidgetTester tester, {
  required Locale locale,
  TextScaler textScaler = TextScaler.noScaling,
  Size surfaceSize = const Size(390, 844),
}) async {
  await tester.binding.setSurfaceSize(surfaceSize);
  addTearDown(() => tester.binding.setSurfaceSize(null));
  await tester.pumpWidget(_wrap(locale: locale, textScaler: textScaler));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() async {
    // Load the bundled DM Sans so widths reflect production glyphs, not the
    // Ahem test font (which is one em per character and wildly oversized).
    final loader = FontLoader(AppFontFamilies.sans);
    final bytes = File('assets/fonts/DMSans-Variable.ttf').readAsBytesSync();
    loader.addFont(Future.value(ByteData.view(bytes.buffer)));
    await loader.load();
  });

  testWidgets('auth mode labels fit at 390px in English', (tester) async {
    await _pumpCard(tester, locale: const Locale('en'));
    expect(find.byKey(LandingAuthModeSelector.horizontalKey), findsOneWidget);
    _expectLabelIsNotClipped(tester, 'Sign in');
    _expectLabelIsNotClipped(tester, 'Create account');
  });

  testWidgets('auth mode labels fit at 390px in French', (tester) async {
    await _pumpCard(tester, locale: const Locale('fr'));
    expect(find.byKey(LandingAuthModeSelector.horizontalKey), findsOneWidget);
    _expectLabelIsNotClipped(tester, 'Se connecter');
    _expectLabelIsNotClipped(tester, 'Créer un compte');
  });

  testWidgets('auth mode labels wrap at 390px and 200% in English', (
    tester,
  ) async {
    await _pumpCard(
      tester,
      locale: const Locale('en'),
      textScaler: const TextScaler.linear(2),
    );
    expect(find.byKey(LandingAuthModeSelector.horizontalKey), findsOneWidget);
    _expectLabelIsNotClipped(tester, 'Sign in');
    _expectLabelIsNotClipped(tester, 'Create account');
  });

  testWidgets('auth mode labels wrap at 390px and 200% in French', (
    tester,
  ) async {
    await _pumpCard(
      tester,
      locale: const Locale('fr'),
      textScaler: const TextScaler.linear(2),
    );
    expect(find.byKey(LandingAuthModeSelector.horizontalKey), findsOneWidget);
    _expectLabelIsNotClipped(tester, 'Se connecter');
    _expectLabelIsNotClipped(tester, 'Créer un compte');
  });

  testWidgets('auth modes stack when labels cannot fit two lines', (
    tester,
  ) async {
    await _pumpCard(
      tester,
      locale: const Locale('fr'),
      textScaler: const TextScaler.linear(2),
      surfaceSize: const Size(320, 568),
    );
    expect(find.byKey(LandingAuthModeSelector.stackedKey), findsOneWidget);
    _expectLabelIsNotClipped(tester, 'Se connecter');
    _expectLabelIsNotClipped(tester, 'Créer un compte');
  });

  testWidgets('auth mode controls expose tab selection and switch forms', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await _pumpCard(tester, locale: const Locale('en'));

    final signIn = tester.getSemantics(
      find.byKey(LandingAuthModeSelector.signInKey),
    );
    expect(signIn.getSemanticsData().role, SemanticsRole.tab);
    expect(
      signIn.getSemanticsData().flagsCollection.isSelected,
      Tristate.isTrue,
    );

    expect(find.byKey(const Key('landing_harness_login_form')), findsOneWidget);
    expect(find.byKey(const Key('landing_harness_signup_form')), findsNothing);

    await tester.tap(find.byKey(LandingAuthModeSelector.createAccountKey));
    await tester.pumpAndSettle();

    expect(
      find.byKey(const Key('landing_harness_signup_form')),
      findsOneWidget,
    );
    expect(find.byKey(const Key('landing_harness_login_form')), findsNothing);

    final createAccount = tester.getSemantics(
      find.byKey(LandingAuthModeSelector.createAccountKey),
    );
    expect(createAccount.getSemanticsData().role, SemanticsRole.tab);
    expect(
      createAccount.getSemanticsData().flagsCollection.isSelected,
      Tristate.isTrue,
    );
    semantics.dispose();
  });
}
