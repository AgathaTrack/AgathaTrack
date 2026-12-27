import 'package:flutter/material.dart';

/// A labelled edit entry point. Focus returns here when its editor closes.
class CareEditButton extends StatefulWidget {
  const CareEditButton({
    super.key,
    required this.identifier,
    required this.label,
    required this.onPressed,
    this.semanticLabel,
    this.icon = Icons.edit_outlined,
  });

  final String identifier;
  final String label;
  final String? semanticLabel;
  final IconData icon;

  /// Completes when the editor is closed.
  final Future<void> Function()? onPressed;

  @override
  State<CareEditButton> createState() => _CareEditButtonState();
}

class _CareEditButtonState extends State<CareEditButton> {
  final _focus = FocusNode();
  bool _busy = false;

  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  Future<void> _open() async {
    setState(() => _busy = true);
    try {
      await widget.onPressed!();
    } finally {
      if (mounted) {
        setState(() => _busy = false);
        WidgetsBinding.instance.addPostFrameCallback((_) {
          // Not when another editor or screen has opened on top.
          if (mounted && (ModalRoute.of(context)?.isCurrent ?? true)) {
            _focus.requestFocus();
          }
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final onPressed = widget.onPressed == null || _busy ? null : _open;
    return Semantics(
      identifier: widget.identifier,
      button: true,
      enabled: onPressed != null,
      label: widget.semanticLabel ?? widget.label,
      onTap: onPressed,
      excludeSemantics: true,
      child: TextButton.icon(
        key: Key(widget.identifier),
        focusNode: _focus,
        style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
        onPressed: onPressed,
        icon: Icon(widget.icon, size: 18),
        label: Text(widget.label),
      ),
    );
  }
}
