import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/subscription/data/services/revenuecat_service.dart';
import 'package:pet_profile_app/features/subscription/domain/entities/subscription_operation_outcomes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('purchases_flutter');
  final sdkCalls = <String>[];

  setUp(() {
    sdkCalls.clear();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          sdkCalls.add(call.method);
          return null;
        });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  test('without a build-time key the RevenueCat SDK is never called', () async {
    final service = RevenueCatService();

    expect(RevenueCatConfig.isEnabled, isFalse);

    await service.initialize();
    await service.login('account-id');
    final status = await service.getSubscriptionStatus();
    final offerings = await service.getOfferings();
    final restore = await service.restorePurchases();
    service.addCustomerInfoListener((_) {});
    await service.logout();

    expect(service.isInitialized, isFalse);
    expect(status.hasUnlimited, isFalse);
    expect(offerings, isEmpty);
    expect(restore.kind, RestoreOutcomeKind.failed);
    expect(sdkCalls, isEmpty);
  });
}
