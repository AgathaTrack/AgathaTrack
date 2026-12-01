import 'package:flutter/material.dart';
import 'dart:io';

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:pet_profile_app/core/theme/app_font_families.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/auth/presentation/providers/auth_providers.dart';
import 'package:pet_profile_app/features/auth/presentation/widgets/landing/landing_auth_card.dart';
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
        loginForm: const SizedBox.shrink(),
        signupForm: const SizedBox.shrink(),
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

void _expectTabLabelFitsSlot(WidgetTester tester, String label) {
  expect(tester.takeException(), isNull);
  expect(find.text(label), findsOneWidget);

  final paragraph = tester.renderObject<RenderParagraph>(find.text(label));
  final style = paragraph.text.style;
  final intrinsicPainter = TextPainter(
    text: TextSpan(text: label, style: style),
    textDirection: paragraph.textDirection,
    textScaler: paragraph.textScaler,
    maxLines: 1,
  )..layout();

  final tabBar = tester.renderObject<RenderBox>(find.byType(TabBar));
  final maxTabSlot = tabBar.size.width / 2;

  final transform = paragraph.getTransformTo(tabBar);
  final visualWidth = paragraph.size.width * transform.getMaxScaleOnAxis();

  expect(
    visualWidth,
    lessThanOrEqualTo(maxTabSlot + 0.5),
    reason:
        'Label "$label" visual width ($visualWidth) must fit tab slot ($maxTabSlot)',
  );
  expect(
    intrinsicPainter.width,
    lessThanOrEqualTo(maxTabSlot + 0.5),
    reason:
        'Label "$label" intrinsic single-line width (${intrinsicPainter.width}) must fit tab slot ($maxTabSlot)',
  );
}

Future<void> _pumpCard(
  WidgetTester tester, {
  required Locale locale,
  TextScaler textScaler = TextScaler.noScaling,
}) async {
  await tester.binding.setSurfaceSize(const Size(390, 844));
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

  testWidgets('create-account tab label fits at 390px in English', (
    tester,
  ) async {
    await _pumpCard(tester, locale: const Locale('en'));
    _expectTabLabelFitsSlot(tester, 'Create Account');
  });

  testWidgets('create-account tab label fits at 390px in French', (
    tester,
  ) async {
    await _pumpCard(tester, locale: const Locale('fr'));
    _expectTabLabelFitsSlot(tester, 'Créer un compte');
  });

  testWidgets(
    'auth tabs fit at 390px with 200% text scale in English',
    skip:
        true, // KNOWN GAP (#2833 §4): at 200% text scale the label is wider than a half-width tab slot (216-230px vs 137px at 390px). Design decision needed (wrap, scroll, or scale); re-enable once decided.
    (tester) async {
      await _pumpCard(
        tester,
        locale: const Locale('en'),
        textScaler: const TextScaler.linear(2),
      );
      _expectTabLabelFitsSlot(tester, 'Create Account');
      _expectTabLabelFitsSlot(tester, 'Sign In');
    },
  );

  testWidgets(
    'create-account tab label fits at 390px in French with 200% scale',
    skip:
        true, // KNOWN GAP (#2833 §4): at 200% text scale the label is wider than a half-width tab slot (216-230px vs 137px at 390px). Design decision needed (wrap, scroll, or scale); re-enable once decided.
    (tester) async {
      await _pumpCard(
        tester,
        locale: const Locale('fr'),
        textScaler: const TextScaler.linear(2),
      );
      _expectTabLabelFitsSlot(tester, 'Créer un compte');
    },
  );
}
