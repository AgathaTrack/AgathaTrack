import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../core/router/shell_return_navigation.dart';
import '../../../../../l10n/app_localizations.dart';
import '../../../../care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import '../care_surface/care_collection_inset_list.dart';
import '../care_surface/care_section_header.dart';
import 'care_list_card.dart';
import 'care_list_inset_items.dart';

/// Global All care planned section: multi-line cards in Today and Upcoming,
/// each a canvas heading above its own inset group (D-CIE-068).
class CareListCollection extends ConsumerStatefulWidget {
  const CareListCollection({
    super.key,
    required this.entries,
    required this.source,
    this.petNames,
    this.empty,
    this.afterToday,
  });

  final List<HealthEntry> entries;
  final CareCommandSource source;
  final Map<String, String>? petNames;
  final Widget? empty;

  /// Content mounted at the Today/Upcoming boundary, outside the Upcoming
  /// disclosure, so it stays visible when Today has no rows or Upcoming is
  /// collapsed or absent (compact Care contextual slot, #2976).
  final Widget? afterToday;

  @override
  ConsumerState<CareListCollection> createState() => _CareListCollectionState();
}

class _CareListCollectionState extends ConsumerState<CareListCollection> {
  bool _upcomingExpanded = false;
  DateTime _readAt = DateTime.now();
  Timer? _minute;

  @override
  void initState() {
    super.initState();
    _minute = Timer.periodic(const Duration(minutes: 1), (_) {
      if (!mounted) return;
      final elapsed = DateTime.now().difference(_readAt);
      if (elapsed >= const Duration(minutes: 15) ||
          _crossedPetHomeMidnight(elapsed)) {
        _refreshHealthEntries();
      } else {
        setState(() {});
      }
    });
  }

  @override
  void didUpdateWidget(CareListCollection oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.entries, widget.entries)) {
      _readAt = DateTime.now();
    }
  }

  @override
  void dispose() {
    _minute?.cancel();
    super.dispose();
  }

  /// Joins a refresh already in flight (e.g. the attention clock's) rather than
  /// starting an overlapping fetch (#2974). Either way the read time resets.
  Future<void> _refreshHealthEntries() async {
    final notifier = ref.read(healthEntriesNotifierProvider.notifier);
    await (notifier.refreshInFlight ?? notifier.refresh());
    if (mounted) _readAt = DateTime.now();
  }

  bool _crossedPetHomeMidnight(Duration elapsed) =>
      careReadCrossedPetHomeMidnight(
        widget.entries.map((entry) => entry.schedule?.asOf),
        elapsed,
      );

  void _open(HealthEntry entry) {
    goToPetEventView(context, petId: entry.petId, entryId: entry.id);
  }

  Future<void> _done(HealthEntry entry) {
    final schedule = entry.schedule;
    if (schedule == null) return Future.value();
    // Read now: Undo can run after a refresh has replaced this list (for
    // example by a compact Care state, #2976), when `ref` is no longer usable.
    final refresh = ref.read(careDataChangedProvider);
    return ref
        .read(careCompletionFlowProvider)
        .done(
          context,
          schedule: schedule,
          onChanged: () async {
            await refresh();
            if (mounted) _readAt = DateTime.now();
          },
          source: widget.source,
          ref: ref,
        );
  }

  @override
  Widget build(BuildContext context) {
    final elapsed = DateTime.now().difference(_readAt);
    final partition = partitionCareList(
      widget.entries,
      (e) => e.schedule,
      elapsed: elapsed,
    );
    if (partition.isEmpty && widget.empty != null) return widget.empty!;

    final sections = buildCareListInsetSections(
      context: context,
      partition: partition,
      upcomingExpanded: _upcomingExpanded,
      petNames: widget.petNames,
      onOpenPet: widget.petNames != null
          ? (petId) => goToPetDetail(context, petId)
          : null,
      elapsed: elapsed,
      cardBuilder: (entry, {required bool todaySection}) {
        final schedule = entry.schedule!;
        if (todaySection) {
          final content = buildCareListTodayContent(schedule, elapsed: elapsed);
          return CareListTodayCard(
            key: Key('care_list_today_card_${entry.id}'),
            entry: entry,
            content: content,
            petName: widget.petNames?[entry.petId],
            onOpen: () => _open(entry),
            onDone: content.showMarkDone ? () => _done(entry) : null,
          );
        }
        final row = careListUpcomingRow(entry, schedule, elapsed: elapsed);
        if (row == null) return const SizedBox.shrink();
        return CareListUpcomingCard(
          key: Key('care_list_upcoming_card_${entry.id}'),
          row: row,
          petName: widget.petNames?[entry.petId],
          onOpen: () => _open(row.item),
          onDone:
              row.status != null &&
                  careOccurrenceIsMarkDoneEligible(row.status!)
              ? () => _done(row.item)
              : null,
        );
      },
    );

    final l = AppLocalizations.of(context)!;
    final afterToday = widget.afterToday;
    return Column(
      key: const Key('care_list'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        CareSectionHeader(
          key: const Key('care_list_today'),
          title: l.careAgendaToday,
          semanticsIdentifier: 'care_list_today',
        ),
        CareCollectionInsetList(children: sections.today),
        if (afterToday != null) afterToday,
        if (partition.upcoming.isNotEmpty) ...[
          CareSectionHeader(
            title: l.careAgendaUpcoming(partition.upcoming.length),
            semanticsIdentifier: 'care_list_upcoming',
            toggleKey: const Key('care_list_upcoming'),
            toggleHint: _upcomingExpanded
                ? l.careAgendaHideUpcoming
                : l.careAgendaShowUpcoming,
            expanded: _upcomingExpanded,
            onToggle: () =>
                setState(() => _upcomingExpanded = !_upcomingExpanded),
          ),
          CareCollectionInsetList(children: sections.upcoming),
        ],
      ],
    );
  }
}
