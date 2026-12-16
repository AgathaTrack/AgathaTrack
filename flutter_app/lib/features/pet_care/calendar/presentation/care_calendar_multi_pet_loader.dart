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
    this.loadError,
    this.accountTodayIso,
  });

  final DateTime month;
  final CareCalendarMonthWindow window;
  final List<CareCalendarPetLoadState> perPet;
  final int generation;

  /// Account calendar "today" from the API (users.timezone), for month chrome.
  final String? accountTodayIso;

  /// Calendar-level failure (for example no signed-in session) that stopped
  /// every per-pet request from starting. Per-pet fetch failures stay in [perPet].
  final Object? loadError;

  bool get isLoading =>
      loadError == null && perPet.any((p) => p.data == null && p.error == null);

  CareCalendarMultiPetState copyWith({
    DateTime? month,
    CareCalendarMonthWindow? window,
    List<CareCalendarPetLoadState>? perPet,
    int? generation,
    Object? loadError,
    String? accountTodayIso,
    bool clearLoadError = false,
  }) {
    return CareCalendarMultiPetState(
      month: month ?? this.month,
      window: window ?? this.window,
      perPet: perPet ?? this.perPet,
      generation: generation ?? this.generation,
      loadError: clearLoadError ? null : (loadError ?? this.loadError),
      accountTodayIso: accountTodayIso ?? this.accountTodayIso,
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
  bool _monthAlignedFromAccountToday = false;

  static CareCalendarMultiPetState _initialState(
    Map<String, String> petLabels,
  ) {
    final month = DateTime(DateTime.now().year, DateTime.now().month);
    final window = CareCalendarMonthWindow.forExactMonth(month);
    return CareCalendarMultiPetState(
      month: month,
      window: window,
      perPet: petLabels.entries
          .map((e) => (petId: e.key, petName: e.value, data: null, error: null))
          .toList(growable: false),
    );
  }

  Future<void> setMonth(DateTime month) async {
    final window = CareCalendarMonthWindow.forExactMonth(month);
    state = state.copyWith(
      month: month,
      window: window,
      perPet: _petLabels.entries
          .map((e) => (petId: e.key, petName: e.value, data: null, error: null))
          .toList(growable: false),
      generation: _loadGeneration,
      clearLoadError: true,
    );
    await _reload();
  }

  /// Re-runs the load for the current month after a calendar-level error.
  Future<void> retry() async {
    state = state.copyWith(
      perPet: _petLabels.entries
          .map((e) => (petId: e.key, petName: e.value, data: null, error: null))
          .toList(growable: false),
      clearLoadError: true,
    );
    await _reload();
  }

  /// Opens calendar on the account's current month (Agenda → Calendar).
  Future<void> resetToCurrentMonth() async {
    final accountToday = state.accountTodayIso;
    final anchor = accountToday != null
        ? (careCalendarMonthFromAsOf(accountToday) ??
              DateTime(DateTime.now().year, DateTime.now().month))
        : DateTime(DateTime.now().year, DateTime.now().month);
    if (anchor.year == state.month.year && anchor.month == state.month.month) {
      return;
    }
    await setMonth(anchor);
  }

  void _rememberAccountToday(CareCalendarResult data) {
    final iso = data.accountToday;
    if (iso == null || iso.isEmpty) return;
    if (state.accountTodayIso == iso) return;
    state = state.copyWith(accountTodayIso: iso);
  }

  Future<void> _maybeAlignMonthFromAccountToday(CareCalendarResult data) async {
    _rememberAccountToday(data);
    if (_monthAlignedFromAccountToday) return;
    final iso = data.accountToday;
    if (iso == null || iso.isEmpty) return;
    _monthAlignedFromAccountToday = true;
    final accountMonth = careCalendarMonthFromAsOf(iso);
    if (accountMonth == null) return;
    if (accountMonth.year == state.month.year &&
        accountMonth.month == state.month.month) {
      return;
    }
    await setMonth(accountMonth);
  }

  Future<void> _reload() async {
    final generation = ++_loadGeneration;
    try {
      await ensureCareContextAuthReady(_ref);
    } catch (error) {
      if (!mounted || generation != _loadGeneration) return;
      state = state.copyWith(loadError: error, generation: generation);
      return;
    }
    if (!mounted || generation != _loadGeneration) return;
    final repo = _ref.read(careContextRepositoryProvider);
    final window = state.window;
    final pending = List<CareCalendarPetLoadState>.from(state.perPet);
    var index = 0;

    Future<void> worker() async {
      while (true) {
        if (generation != _loadGeneration) return;
        final i = index++;
        if (i >= pending.length) return;
        final row = pending[i];
        try {
          final data = await repo.getCareCalendar(
            petId: row.petId,
            startsOn: window.startsOn,
            endsOn: window.endsOn,
            view: 'month',
          );
          if (generation != _loadGeneration) return;
          await _maybeAlignMonthFromAccountToday(data);
          if (generation != _loadGeneration) return;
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
          if (generation != _loadGeneration) return;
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
