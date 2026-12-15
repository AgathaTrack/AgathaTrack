import 'package:flutter/material.dart';

/// Heart outline with a small plus — compact Care **Add care** FAB icon.
class PetCareAddCareFabIcon extends StatelessWidget {
  const PetCareAddCareFabIcon({super.key, this.iconSize = 24});

  final double iconSize;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: iconSize + 6,
      height: iconSize + 2,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned(
            left: 4,
            bottom: 0,
            child: Icon(Icons.favorite_border, size: iconSize),
          ),
          Positioned(
            left: 0,
            top: -1,
            child: Icon(Icons.add_circle, size: iconSize * 0.42),
          ),
        ],
      ),
    );
  }
}

/// Plane with a small plus — Away hub **Away plan** FAB icon.
class PetCareAwayPlanFabIcon extends StatelessWidget {
  const PetCareAwayPlanFabIcon({super.key, this.iconSize = 24});

  final double iconSize;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: iconSize + 6,
      height: iconSize + 2,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned(
            left: 4,
            bottom: 0,
            child: Icon(Icons.flight_takeoff, size: iconSize),
          ),
          Positioned(
            left: 0,
            top: -1,
            child: Icon(Icons.add_circle, size: iconSize * 0.42),
          ),
        ],
      ),
    );
  }
}
