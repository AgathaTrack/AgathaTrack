import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/core/theme/app_theme.dart';
import 'package:pet_profile_app/features/pet_care/presentation/widgets/care_surface/care_section_header.dart';

Future<void> _pump(WidgetTester tester, Widget header) => tester.pumpWidget(
  MaterialApp(
    theme: AppTheme.lightTheme,
    home: Scaffold(
      body: ColoredBox(
        color: Colors.white,
        child: Column(children: [header]),
      ),
    ),
  ),
);

void main() {
  testWidgets('static heading has no chevron and is not a button', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await _pump(
      tester,
      const CareSectionHeader(title: 'Today', semanticsIdentifier: 'today'),
    );
    expect(find.byType(Icon), findsNothing);
    // Compact: a taller Today heading pushes the first row under Add care.
    expect(tester.getSize(find.byType(CareSectionHeader)).height, 36);
    expect(
      tester.getSemantics(find.bySemanticsIdentifier('today')),
      isSemantics(label: 'Today', isHeader: true, isButton: false),
    );
    handle.dispose();
  });

  testWidgets('disclosure toggles from the full 48 px row', (tester) async {
    final handle = tester.ensureSemantics();
    var toggles = 0;
    await _pump(
      tester,
      CareSectionHeader(
        title: 'Paused care (1)',
        semanticsIdentifier: 'paused',
        toggleKey: const Key('paused_toggle'),
        toggleHint: 'Show Paused care',
        onToggle: () => toggles++,
      ),
    );
    final toggle = find.byKey(const Key('paused_toggle'));
    final rect = tester.getRect(toggle);
    expect(rect.height, greaterThanOrEqualTo(48));
    await tester.tapAt(rect.centerLeft + const Offset(1, 0));
    await tester.tapAt(rect.centerRight - const Offset(1, 0));
    expect(toggles, 2);
    expect(
      tester.getSemantics(find.bySemanticsIdentifier('paused')),
      isSemantics(
        label: 'Paused care (1)',
        hint: 'Show Paused care',
        isHeader: true,
        isButton: true,
        hasExpandedState: true,
        isExpanded: false,
        isFocusable: true,
        hasTapAction: true,
      ),
    );
    // Highlights paint on this Material, above the page canvas.
    expect(
      find.descendant(
        of: find.byType(CareSectionHeader),
        matching: find.byType(Material),
      ),
      findsOneWidget,
    );
    handle.dispose();
  });
}
