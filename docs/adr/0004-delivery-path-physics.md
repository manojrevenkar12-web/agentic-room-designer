# 4. Delivery path model

## Decision
A piece passes a door if some orientation fits its width and height. It passes a right-angle corner if it fits the corridors and its length is below the classic limit for a rectangle of its width turning between two corridor widths, minimised over the angle. On a turning staircase, spare headroom (85% of it, for the pitch) buys half its height in extra length, standing in for movers lifting a piece over the handrail. Rugs travel rolled; sofas and armchairs pass openings by their diagonal depth; flat-packed pieces travel as their largest box.

The world and the agents use the same physics, so the only differences come from what the agents know: reported widths, margins and measured photos.

## Consequences
This is an approximation of a 3D manoeuvre. It is conservative for tilting tricks movers use and generous for very tight stairwells.
