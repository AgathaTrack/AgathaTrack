import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_color_tokens.dart';
import 'package:pet_profile_app/features/experience/presentation/widgets/pet_care_nav_attention_badge.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

void main() {
  testWidgets('hides badge when count is zero', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const Scaffold(
          body: PetCareNavAttentionBadge(
            count: 0,
            child: Icon(Icons.event),
          ),
        ),
      ),
    );
    expect(find.byKey(const Key('pet_care_nav_attention_badge')), findsNothing);
  });

  testWidgets('shows contextual badge colors when count positive', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const Scaffold(
          body: PetCareNavAttentionBadge(
            count: 3,
            child: Icon(Icons.event),
          ),
        ),
      ),
    );
    final badge = tester.widget<Badge>(
      find.byKey(const Key('pet_care_nav_attention_badge')),
    );
    expect(badge.backgroundColor, AppColorTokens.careNavAttentionBadgeFill);
    expect(badge.textColor, AppColorTokens.careNavAttentionBadgeLabel);
    expect(find.text('3'), findsOneWidget);
  });
}