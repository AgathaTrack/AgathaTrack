import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/core/router/care_origin_exit.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_origin_navigation.dart';

Override careOriginExitOverride() {
  return careOriginExitProvider.overrideWith(
    (ref) =>
        (context, widgetRef) => finishCareOriginReturn(context, widgetRef),
  );
}
