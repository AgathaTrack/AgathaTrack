import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../context/presentation/providers/care_context_providers.dart';
import '../domain/care_calendar_account_month.dart';
import '../domain/care_calendar_month_window.dart';
import '../domain/entities/care_calendar.dart';

const _careCalendarConcurrency = 4;

typedef CareCalendarPetLoadState = ({
  String petId,
  String petName,
  CareCalendarResult? data,
  Object? error,
});

class CareCalendarMultiPetState {
  const CareCalendarMultiPetState({
    required this.month,
    required this.window,
    required this.perPet,
    this.generation = 0,
    this.sessionError,
  });

  final DateTime month;
  final CareCalendarMonthWindow window;
  final List<CareCalendarPetLoadState> perPet;
  final int generation;

  /// Calendar-level failure when no signed-in session is available. No
  /// care-calendar request is made while this is set.
  final Object? sessionError;

  bool get isLoading =>
      sessionError == null &&
      perPet.any((p) => p.data == null && p.error == null);

  CareCalendarMultiPetState copyWith({
    DateTime? month,
    CareCalendarMonthWindow? window,
    List<CareCalendarPetLoadState>? perPet,
    int? generation,
    Object? sessionError,
    bool clearSessionError = false,
  }) {
    return CareCalendarMultiPetState(
      month: month ?? this.month,
      window: window ?? this.window,
      perPet: perPet ?? this.perPet,
      generation: generation ?? this.generation,
      sessionError: clearSessionError
          ? null
          : (sessionError ?? this.sessionError),
    );
  }
}

class CareCalendarMultiPetNotifier
    extends StateNotifier<CareCalendarMultiPetState> {
  CareCalendarMultiPetNotifier(this._ref, this._petLabels)
    : super(_initialState(_petLabels)) {
    unawaited(_reload());
  }

  final Ref _ref;
  final Map<String, String> _petLabels;
  int _loadGeneration = 0;
  bool _monthAlignedFromAsOf = false;

  static CareCalendarMultiPetState _initialState(
    Map<String, String> petLabels,
  ) {
    final month = DateTime(DateTime.now().year, DateTime.now().month);
    final window = CareCalendarMonthWindow.forMonth(month);
    return CareCalendarMultiPetState(
      month: month,
      window: window,
      perPet: petLabels.entries
          .map((e) => (petId: e.key, petName: e.value, data: null, error: null))
          .toList(growable: false),
    );
  }

  List<CareCalendarPetLoadState> _pendingRows() => _petLabels.entries
      .map((e) => (petId: e.key, petName: e.value, data: null, error: null))
      .toList(growable: false);

  Future<void> setMonth(DateTime month) async {
    final window = CareCalendarMonthWindow.forMonth(month);
    state = state.copyWith(
      month: month,
      window: window,
      perPet: _pendingRows(),
      generation: _loadGeneration,
      clearSessionError: true,
    );
    await _reload();
  }

  Future<void> _maybeAlignMonthFromAsOf(CareCalendarResult data) async {
    if (_monthAlignedFromAsOf) return;
    final accountMonth = careCalendarMonthFromAsOf(data.asOf.date);
    if (accountMonth == null) return;
    _monthAlignedFromAsOf = true;
    if (accountMonth.year == state.month.year &&
        accountMonth.month == state.month.month) {
      return;
    }
    await setMonth(accountMonth);
  }

  /// True while [generation] is still the newest load and this notifier is alive.
  bool _isCurrent(int generation) => mounted && generation == _loadGeneration;

  Future<void> _reload() async {
    // Claim the generation before waiting on session readiness so a newer
    // load (or disposal) invalidates this one before it publishes anything.
    final generation = ++_loadGeneration;
    try {
      await ensureCareContextAuthReady(_ref);
    } catch (error) {
      // A disposed notifier's ref can throw while the session gate resumes;
      // that load is stale, so it is dropped without publishing or rethrowing.
      if (!_isCurrent(generation)) return;
      if (error is! StateError) rethrow;
      state = state.copyWith(
        perPet: _pendingRows(),
        generation: generation,
        sessionError: error,
      );
      return;
    }
    if (!_isCurrent(generation)) return;
    final repo = _ref.read(careContextRepositoryProvider);
    final window = state.window;
    final pending = List<CareCalendarPetLoadState>.from(state.perPet);
    var index = 0;

    Future<void> worker() async {
      while (true) {
        if (!_isCurrent(generation)) return;
        final i = index++;
        if (i >= pending.length) return;
        final row = pending[i];
        try {
          final data = await repo.getCareCalendar(
            petId: row.petId,
            startsOn: window.startsOn,
            endsOn: window.endsOn,
          );
          if (!_isCurrent(generation)) return;
          await _maybeAlignMonthFromAsOf(data);
          if (!_isCurrent(generation)) return;
          pending[i] = (
            petId: row.petId,
            petName: row.petName,
            data: data,
            error: null,
          );
          state = state.copyWith(
            perPet: List.of(pending),
            generation: generation,
          );
        } catch (error) {
          if (!_isCurrent(generation)) return;
          pending[i] = (
            petId: row.petId,
            petName: row.petName,
            data: null,
            error: error,
          );
          state = state.copyWith(
            perPet: List.of(pending),
            generation: generation,
          );
        }
      }
    }

    await Future.wait(
      List.generate(_careCalendarConcurrency, (_) => worker()),
      eagerError: false,
    );
  }
}

final careCalendarMultiPetProvider = StateNotifierProvider.autoDispose
    .family<CareCalendarMultiPetNotifier, CareCalendarMultiPetState, String>((
      ref,
      petIdsKey,
    ) {
      final labels = <String, String>{};
      for (final part in petIdsKey.split('|')) {
        final idx = part.indexOf(':');
        if (idx <= 0) continue;
        labels[part.substring(0, idx)] = part.substring(idx + 1);
      }
      return CareCalendarMultiPetNotifier(ref, labels);
    });

String careCalendarPetScopeKey(List<({String id, String name})> pets) {
  final sorted = [...pets]..sort((a, b) => a.id.compareTo(b.id));
  return sorted.map((p) => '${p.id}:${p.name}').join('|');
}
