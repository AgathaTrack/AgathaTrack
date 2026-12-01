import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/core/widgets/pet_care_dashboard_section_header.dart';

void main() {
  group('PetCareDashboardSectionHeader', () {
    testWidgets('section title exposes header semantics', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: const Scaffold(
            body: PetCareDashboardSectionHeader(title: 'Health & history'),
          ),
        ),
      );

      final semantics = tester.getSemantics(find.text('Health & history'));
      expect(semantics.label, 'Health & history');
      expect(semantics.hasFlag(SemanticsFlag.isHeader), isTrue);
    });

    testWidgets('narrative title uses theme titleSmall weight 600', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: const Scaffold(
            body: PetCareDashboardSectionHeader(title: 'Care actions'),
          ),
        ),
      );

      final text = tester.widget<Text>(find.text('Care actions'));
      expect(text.style?.fontWeight, FontWeight.w600);
      expect(text.style?.fontSize, 14);
      expect(text.style?.color, AppColorTokens.heading);
      expect(text.maxLines, 2);
    });

    testWidgets('eyebrow style keeps uppercase tracking for metadata', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: const Scaffold(
            body: PetCareDashboardSectionHeader(
              title: 'FILTER',
              style: PetCareDashboardSectionTitleStyle.eyebrow,
              maxLines: 1,
            ),
          ),
        ),
      );

      final text = tester.widget<Text>(find.text('FILTER'));
      expect(text.style?.fontSize, 12);
      expect(text.style?.letterSpacing, greaterThan(0.5));
      expect(text.style?.color, AppColorTokens.muted);
    });

    testWidgets('sentence-case title wraps to two lines before ellipsis', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Scaffold(
            body: SizedBox(
              width: 120,
              child: PetCareDashboardSectionHeader(
                title: 'People around Miso the dog',
              ),
            ),
          ),
        ),
      );

      final text = tester.widget<Text>(find.text('People around Miso the dog'));
      expect(text.maxLines, 2);
    });
  });

  group('PetCareDashboardSectionChrome', () {
    testWidgets('places title and link on one row with 48px action', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Scaffold(
            body: SizedBox(
              width: 390,
              child: PetCareDashboardSectionChrome(
                title: 'Care actions',
                linkLabel: 'All care',
                onLinkPressed: () {},
              ),
            ),
          ),
        ),
      );

      expect(find.text('Care actions'), findsOneWidget);
      expect(find.text('All care'), findsOneWidget);
      final linkSize = tester.getSize(find.byType(TextButton));
      expect(linkSize.height, greaterThanOrEqualTo(48));
    });

    testWidgets('omits link when no destination', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: PetCareDashboardSectionChrome(title: 'My pets'),
          ),
        ),
      );

      expect(find.text('My pets'), findsOneWidget);
      expect(find.byType(TextButton), findsNothing);
    });
  });

  group('petCareDashboardPetCardWidth', () {
    test('keeps mobile cards compact', () {
      expect(petCareDashboardPetCardWidth(320), 142);
      expect(petCareDashboardPetCardWidth(599), 142);
    });

    test('moderately widens cards on tablet and desktop', () {
      expect(petCareDashboardPetCardWidth(600), 160);
      expect(petCareDashboardPetCardWidth(900), 170);
    });

    test('caps card width on very wide screens', () {
      expect(petCareDashboardPetCardWidth(1200), 172);
      expect(petCareDashboardPetCardWidth(2000), 172);
    });
  });

  group('petCareDashboardAddPetTileWidth', () {
    test('scales add tile modestly without matching pet cards', () {
      expect(petCareDashboardAddPetTileWidth(320), 72);
      expect(petCareDashboardAddPetTileWidth(900), 80);
      expect(
        petCareDashboardAddPetTileWidth(1280),
        lessThan(petCareDashboardPetCardWidth(1280)),
      );
    });
  });
}