import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../domain/health_remote_exception.dart';

void checkHealthRemoteResponse(http.Response response) {
  if (response.statusCode >= 400) {
    final body = response.body;
    String message;
    String? code;
    try {
      final decoded = json.decode(body) as Map<String, dynamic>;
      message = decoded['error'] as String? ?? 'Unknown error';
      code = decoded['code'] as String?;
    } catch (_) {
      message = 'HTTP ${response.statusCode}';
    }
    throw HealthRemoteException(response.statusCode, message, code: code);
  }
}
