import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';

import 'package:pet_profile_app/core/router/shell_return_navigation.dart';

/// Opens `/add` with shell [returnTo] so cancel/save returns to compact Care.
void openAddPetFromCompactCare(BuildContext context) {
  final returnTo = currentShellLocation(context);
  context.push(
    Uri(
      path: '/add',
      queryParameters: {'returnTo': encodeShellReturnTo(returnTo)},
    ).toString(),
  );
}
