import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/router/shell_return_navigation.dart';
import 'features/experience/presentation/screens/pet_care/care_compact_profile_return.dart';

/// Wires compact Care profile capture/restore into shell navigation hooks.
Override beforeOpenPetDetailProviderOverride() =>
    beforeOpenPetDetailProvider.overrideWith(
      (ref) => maybeCaptureCompactCareProfileReturn,
    );

Override beforeShellGoFallbackProviderOverride() =>
    beforeShellGoFallbackProvider.overrideWith(
      (ref) => maybeRestoreCompactCareProfileReturn,
    );