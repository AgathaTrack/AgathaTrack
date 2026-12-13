import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../screens/pet_care/contracts/care_scope_state.dart';

class PetReportSessionBinding {
  const PetReportSessionBinding({
    required this.accountId,
    required this.sessionEpoch,
  });

  final String accountId;
  final int sessionEpoch;
}

PetReportSessionBinding? readPetReportSessionBinding(WidgetRef ref) {
  final accountId = ref.read(careScopeAccountIdProvider);
  final sessionEpoch = ref.read(careScopeSessionEpochProvider);
  if (accountId == null) return null;
  return PetReportSessionBinding(
    accountId: accountId,
    sessionEpoch: sessionEpoch,
  );
}

bool petReportSessionValid(WidgetRef ref, PetReportSessionBinding binding) {
  final live = readPetReportSessionBinding(ref);
  return live != null &&
      live.accountId == binding.accountId &&
      live.sessionEpoch == binding.sessionEpoch;
}
