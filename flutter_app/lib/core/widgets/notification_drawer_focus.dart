import 'package:flutter/material.dart';

/// Restores screen-reader focus to the shell bell after the notification drawer closes.
class NotificationDrawerFocus {
  NotificationDrawerFocus._();

  static FocusNode? bellFocusNode;

  static void requestBellFocus() {
    final node = bellFocusNode;
    if (node == null || !node.canRequestFocus) return;
    node.requestFocus();
  }
}
