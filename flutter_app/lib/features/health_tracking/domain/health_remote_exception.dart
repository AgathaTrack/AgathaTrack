/// A refused health or care request, with the server's stable [code].
class HealthRemoteException implements Exception {
  const HealthRemoteException(this.statusCode, this.message, {this.code});

  final int statusCode;
  final String message;
  final String? code;

  @override
  String toString() => 'Exception: $message';
}
