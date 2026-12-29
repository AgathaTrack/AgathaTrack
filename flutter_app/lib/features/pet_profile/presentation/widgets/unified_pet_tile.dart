import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/providers/api_base_url_provider.dart';
import '../../../../core/theme/app_color_tokens.dart';
import '../../../../l10n/app_localizations.dart';
import '../../domain/entities/care_status.dart';
import '../../domain/entities/pet.dart';
import '../utils/pet_tile_dimensions.dart';
import 'pet_photo_image.dart';
import 'pet_tile_status_line.dart';
import 'temporary_care_marker.dart';

/// Reads [apiBaseUrlProvider] when a [ProviderScope] is present; otherwise web default.
String resolveApiBaseUrlForPetPhoto(BuildContext context) {
  try {
    return ProviderScope.containerOf(
      context,
      listen: false,
    ).read(apiBaseUrlProvider);
  } catch (_) {
    return '/backend';
  }
}

/// Cross-domain pet tile: photo-forward card with name and status line.
class UnifiedPetTile extends StatelessWidget {
  const UnifiedPetTile({
    super.key,
    required this.pet,
    required this.onTap,
    this.statusLine,
    this.width,
    this.height,
    this.semanticsLabel,
    this.apiBaseUrl,
    this.selected = false,
    this.photoProfilePeek,
    this.photoPlaceholder,
  });

  final Pet pet;
  final VoidCallback? onTap;
  final PetTileStatusLineData? statusLine;
  final double? width;
  final double? height;
  final String? semanticsLabel;
  final String? apiBaseUrl;

  /// Selection chrome for compact Care scope. Off by default so dashboard tiles
  /// stay unchanged (#2978).
  final bool selected;

  /// Optional profile affordance on the right quarter of the photo (48dp min).
  /// The name and status below stay uncovered so they keep their contrast.
  final Widget? photoProfilePeek;

  /// Optional surface-specific fallback when a photo is missing or fails.
  final Widget? photoPlaceholder;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final resolvedApiBaseUrl =
        apiBaseUrl ?? resolveApiBaseUrlForPetPhoto(context);
    final resolvedStatus =
        statusLine ??
        resolvePetTileStatusLine(
          l: l,
          pet: pet,
          context: PetTileContext.petCare,
          careStatus: CareStatus.allSet,
        );
    final careUntil = pet.temporaryCareUntil;
    final baseLabel = semanticsLabel ?? '${pet.name}, ${resolvedStatus.label}';
    final label = careUntil == null
        ? baseLabel
        : '$baseLabel, ${temporaryCareSemanticsLabel(context, careUntil)}';

    return LayoutBuilder(
      builder: (context, constraints) {
        final tileWidth =
            width ??
            (constraints.maxWidth.isFinite && constraints.maxWidth > 0
                ? constraints.maxWidth.clamp(
                    PetTileDimensions.minWidth,
                    PetTileDimensions.maxWidth,
                  )
                : PetTileDimensions.widthFor(MediaQuery.sizeOf(context).width));
        final tileHeight = height ?? PetTileDimensions.heightFor(context);
        final flex = PetTileDimensions.flexFor(context);

        final cardShape = RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: selected
              ? BorderSide(color: theme.colorScheme.primary, width: 2)
              : BorderSide.none,
        );

        final nameAndStatus = Padding(
          padding: const EdgeInsets.fromLTRB(8, 2, 8, 2),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.center,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                pet.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (resolvedStatus.label.isNotEmpty) ...[
                const SizedBox(height: 2),
                _StatusRow(status: resolvedStatus, tileWidth: tileWidth),
              ],
            ],
          ),
        );

        final tileColumn = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              flex: flex.photo,
              child: _PhotoArea(
                pet: pet,
                apiBaseUrl: resolvedApiBaseUrl,
                placeholder: photoPlaceholder,
              ),
            ),
            Expanded(flex: flex.text, child: nameAndStatus),
          ],
        );

        final profilePeek = photoProfilePeek;

        Widget cardChild;
        if (profilePeek == null) {
          cardChild = _ScopeSelectorSemantics(
            label: label,
            selected: selected,
            onTap: onTap,
            child: InkWell(onTap: onTap, child: tileColumn),
          );
        } else {
          final totalFlex = flex.photo + flex.text;
          cardChild = LayoutBuilder(
            builder: (context, constraints) {
              final photoHeight =
                  constraints.maxHeight * flex.photo / totalFlex;
              final peekWidth = (constraints.maxWidth * 0.25).clamp(
                48.0,
                constraints.maxWidth,
              );
              return Stack(
                clipBehavior: Clip.hardEdge,
                children: [
                  Positioned.fill(
                    child: _ScopeSelectorSemantics(
                      label: label,
                      selected: selected,
                      onTap: onTap,
                      child: InkWell(onTap: onTap, child: tileColumn),
                    ),
                  ),
                  Positioned(
                    top: 0,
                    right: 0,
                    width: peekWidth,
                    height: photoHeight,
                    child: profilePeek,
                  ),
                ],
              );
            },
          );
        }

        final card = Card(
          key: Key('unified_pet_tile_${pet.id}'),
          clipBehavior: Clip.antiAlias,
          margin: EdgeInsets.zero,
          shape: cardShape,
          child: careUntil == null
              ? cardChild
              : TemporaryCareBorder(selected: selected, child: cardChild),
        );

        return SizedBox(
          width: tileWidth,
          height: tileHeight,
          child: profilePeek == null
              ? MergeSemantics(child: card)
              : Semantics(
                  container: true,
                  explicitChildNodes: true,
                  child: card,
                ),
        );
      },
    );
  }
}

/// Scope-selection semantics node; pairs with [InkWell] under [ExcludeSemantics].
class _ScopeSelectorSemantics extends StatelessWidget {
  const _ScopeSelectorSemantics({
    required this.label,
    required this.selected,
    required this.onTap,
    required this.child,
  });

  final String label;
  final bool selected;
  final VoidCallback? onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      identifier: 'unified_pet_tile',
      button: onTap != null,
      selected: selected,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(child: child),
    );
  }
}

class _StatusRow extends StatelessWidget {
  const _StatusRow({required this.status, required this.tileWidth});

  final PetTileStatusLineData status;
  final double tileWidth;

  int _statusMaxLines(BuildContext context) {
    final scaled = MediaQuery.textScalerOf(context).scale(14);
    if (tileWidth < 140 || scaled > 14.5) return 2;
    return 1;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final maxLines = _statusMaxLines(context);
    if (!status.showCareStyling ||
        status.icon == null ||
        status.label.isEmpty) {
      return Text(
        status.label,
        maxLines: maxLines,
        overflow: TextOverflow.ellipsis,
        style: theme.textTheme.bodySmall?.copyWith(
          color: status.color ?? theme.colorScheme.onSurfaceVariant,
          fontWeight: FontWeight.w600,
        ),
      );
    }

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(status.icon, size: 14, color: status.color),
        const SizedBox(width: 4),
        Expanded(
          child: Text(
            status.label,
            maxLines: maxLines,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.bodySmall?.copyWith(
              color: status.color,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    );
  }
}

class _PhotoArea extends StatelessWidget {
  const _PhotoArea({
    required this.pet,
    required this.apiBaseUrl,
    required this.placeholder,
  });

  final Pet pet;
  final String apiBaseUrl;
  final Widget? placeholder;

  @override
  Widget build(BuildContext context) {
    final careUntil = pet.temporaryCareUntil;
    Widget image = buildPetPhotoOrPlaceholder(
      photoPath: pet.photoPath,
      apiBaseUrl: apiBaseUrl,
      fit: BoxFit.cover,
      species: pet.species,
      petName: pet.name,
      placeholder: placeholder,
    );

    if (pet.passedAway) {
      image = Stack(
        fit: StackFit.expand,
        children: [
          ColorFiltered(
            colorFilter: const ColorFilter.mode(
              AppColorTokens.passedAwayPhotoOverlay,
              BlendMode.lighten,
            ),
            child: image,
          ),
          Positioned(
            top: 6,
            right: 6,
            child: Opacity(
              opacity: 0.85,
              child: Image.asset(
                'assets/rainbow_wings.png',
                width: 24,
                height: 24,
                fit: BoxFit.contain,
              ),
            ),
          ),
        ],
      );
    }

    if (careUntil != null) {
      image = Stack(
        fit: StackFit.expand,
        children: [
          image,
          Positioned(
            top: 6,
            left: 6,
            right: 6,
            child: Align(
              alignment: Alignment.topLeft,
              child: TemporaryCarePill(until: careUntil),
            ),
          ),
        ],
      );
    }

    return image;
  }
}
