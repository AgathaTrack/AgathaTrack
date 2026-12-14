import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

/// Browser / explicit Open-retry payload kept after first handoff attempt (#2979).
class PetReportPreparedHandoff {
  const PetReportPreparedHandoff({
    required this.bytes,
    required this.pet,
    required this.accountId,
    required this.sessionEpoch,
  });

  final Uint8List bytes;
  final Pet pet;
  final String accountId;
  final int sessionEpoch;

  bool sessionMatches(String? accountId, int sessionEpoch) =>
      accountId != null &&
      accountId == this.accountId &&
      sessionEpoch == this.sessionEpoch;
}

class PetReportPreparedHandoffNotifier
    extends Notifier<PetReportPreparedHandoff?> {
  @override
  PetReportPreparedHandoff? build() => null;

  void store(PetReportPreparedHandoff handoff) => state = handoff;

  void clearIf(PetReportPreparedHandoff? handoff) {
    if (identical(state, handoff) || state == handoff) state = null;
  }

  void clear() => state = null;
}

final petReportPreparedHandoffProvider =
    NotifierProvider<
      PetReportPreparedHandoffNotifier,
      PetReportPreparedHandoff?
    >(PetReportPreparedHandoffNotifier.new);
