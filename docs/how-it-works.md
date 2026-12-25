# How it works

[Back to the README](../README.md)

A word goes in, a file for the printer comes out. In between, a run is planned, built, checked and tested, and it
is thrown away and planned again if it fails:

```mermaid
flowchart LR
  word([word]) --> planner[Planner]
  planner -->|centre line| solid[Solid geometry]
  solid --> print{Prints without<br>supports?}
  print -->|yes| sim{Nine marbles<br>arrive?}
  sim -->|yes| file([3MF])
  print -->|no| planner
  sim -->|no| planner
```

- [The word](#the-word)
- [The planner](#the-planner)
- [The geometry](#the-geometry)
- [The print check](#the-print-check)
- [The proof](#the-proof)
- [The switch](#the-switch)
- [The same everywhere](#the-same-everywhere)
- [The file](#the-file)

All sizes below are for 16 mm marbles. The channel, the hopper and the switch grow and shrink with the marble.

## The word

The word is the seed of a random number generator, together with the size, the marble and the number of the attempt.
Upper and lower case and extra spaces make no difference to the track, so `Pont du Gard` and `pont  du gard` grow
the same one. Another size is another run, not the same one scaled.

If a run fails one of the checks, the number of the attempt goes up by one and everything starts over. After twelve
failed attempts Marbleduct gives up on the word. In the
[test with 1,020 runs](../README.md#tested-on-1020-runs) none needed more than four attempts.

Code: [`rng.ts`](../src/core/rng.ts), [`generate.ts`](../src/core/generate.ts)

## The planner

The planner only draws a line: the path of the marble's centre. It works **backwards**, from the finish bowl on the bed
up to the hopper. That way everything placed so far lies below the next piece, and two questions are enough to
tell whether it fits:

1. Is there enough height where it crosses older track? From centre line to centre line that takes 26 mm.
2. Can the wall below it reach the bed? Where the wall crosses a tunnel it loses its footing, for 28 mm at most.

These are the pieces it can choose from:

| Piece    |                                                                                       |
| -------- | ------------------------------------------------------------------------------------- |
| Straight | 14 to 72 mm                                                                           |
| Curve    | 45 to 225 degrees                                                                     |
| Wave     | three to five bends, left and right in turn                                           |
| Spiral   | one and a half to almost three turns; from the second on, it stands on the turn below |
| Stairs   | three to five steps of about 4 mm                                                     |
| Funnel   | the marble circles in a bowl and drops through the hole in the middle                 |
| Switch   | [two lanes and a flipper](#the-switch), once per run; it is too long for small runs   |

Straights and curves drop by 5 to 7 mm for every 100 mm of track.

The next piece is drawn at random, with weights: after a straight, a curve is far more likely than another straight.
If the piece does not fit, the planner draws another one. After seven tries without luck it takes back the piece
before and goes on from there. This is a depth-first search with backtracking, and it has a budget, so that it cannot
get lost in a corner. The longer it takes, the lower a hopper is good enough.

Up to 64 finished plans are compared this way, and the best one wins. Points go to long track, to special pieces
and to plans that make use of the whole bed. A track that is short for its height loses points: a funnel is
no fun when the marble is home before you have looked.

Code: [`planner.ts`](../src/core/planner.ts)

## The geometry

[Manifold](https://github.com/elalish/manifold) turns the line into one watertight solid. Two ideas keep it free of
supports.

**Everything leans at 45 degrees or steeper.** Every channel is a gutter with a hexagonal cross-section. Its underside
slopes at 45 degrees into a wall 2.4 mm thin, which runs down to a wide foot on the bed. The windows in the wall are
pointed arches, in storeys like those of an aqueduct. Funnels and hoppers stand on cones and pillars.

**Solids first, cuts last.** At first the walls simply run through older tracks. Only when everything has been
joined, the tunnel a marble needs is swept along the whole track and cut out of everything at once. The tunnel is
round below and a 45 degree gable above. So wherever a wall crosses an older track, the crossing becomes an arch by
itself, with room for the marble. Only a wall that ends right above a tunnel needs extra care: it gets a slope or a
leg, so that nothing is left hanging from the roof.

The side walls change their height along the way. On straights they are low, so that you can see the marble. In bends
they close in above it until the opening is narrower than the marble, and they stay up for a few centimetres after
the bend, until it has stopped swaying.

Code: [`geometry.ts`](../src/core/geometry.ts), [`sign.ts`](../src/core/sign.ts)

## The print check

The slopes take care of the overhangs. What remains are parts that would start in mid-air, for example the rest of
an arch that a tunnel has cut in half.

To find them, the check fills the surface of the model with imaginary water, from the bed upwards. A part that hangs in the
air shows up as a puddle of its own. The height at which it joins a puddle that stands on the bed tells how far the
printer would have to print into nothing.

More than 1.2 mm is not left to chance. First the run is repaired: the windows around the spot are closed and the
solid is built again, up to three times. If that does not help, the plan is thrown away.

Code: [`printcheck.ts`](../src/core/printcheck.ts)

## The proof

[Rapier](https://rapier.rs) rolls marbles through the exported mesh itself, not through a simplified stand-in, with
600 steps per second and rolling resistance. The flipper of the switch is a part of its own that turns on its pin.

A print is never the ideal one, and nobody drops a marble in the exact middle. So there are eight trials with nine
marbles:

| Trial      |                                                          |
| ---------- | -------------------------------------------------------- |
| Standard   | dropped in the middle of the hopper                      |
| Off-centre | dropped 9 mm beside it                                   |
| Rough      | more friction, almost twice the rolling resistance       |
| Slippery   | less than half the friction, half the rolling resistance |
| Bouncy     | twice as bouncy                                          |
| Small      | a marble 0.8 mm smaller than planned                     |
| Large      | a marble 0.8 mm larger than planned                      |
| Pair       | two marbles at once                                      |

From the third trial on, the marbles are dropped off-centre as well, each time on another side. The switch starts on the
left and on the right in turn.

A marble has failed when it leaves the track, when it hardly moves for a second and a half, or when it takes far too
long. One failure is enough and the plan is thrown away.

Code: [`sim.ts`](../src/core/sim.ts), [`stress.ts`](../src/core/stress.ts)

## The switch

<img src="switch.webp" alt="Close-up of the switch: a flipper on a pin turns with every marble and sends the next one to the other side" width="420" align="right">

A flipper on a pin closes one lane. The marble that takes the other one pushes an arm aside, like a turnstile,
and that sets the tongue for the next marble. No spring, no magnet, only the weight of a glass marble.

The first version alternated perfectly, until two marbles arrived touching each other. Then it jammed, every
single time: the second marble was already next to the tongue and held it.

What fixed it came out of a test bench that tried more than a hundred shapes:

- **A short tongue.** Its tip crosses the track exactly where two marbles touch, so it gets in between them.
- **A steep start.** The lanes drop by an extra 8 mm right behind the fork, so the marble at the arm pushes harder
  than the one behind it pushes back.

Trains of five touching marbles are now told apart, one by one.

<br clear="both">

The flipper is printed next to the run, upside down, with its flat top on the bed. Its hole is 0.4 mm wider than the
pin all around. If your printer runs tight, widen it with a drill bit. The [test piece](../README.md#print-it) is this
switch on its own.

Code: [`flipper.ts`](../src/core/flipper.ts), test bench: [`switch-train.ts`](../scripts/switch-train.ts)

## The same everywhere

The same word has to give the same run on every computer. That is harder than it sounds: browsers round sines and
cosines differently, and one wrong digit is enough for another run. A piece that fits by a hair in one browser
does not fit in the other, and from there on everything is different.

The planner therefore only adds, subtracts, multiplies, divides and takes square roots. The standard for floating-point
numbers defines the result of these down to the last bit. Sine, cosine and friends are built from them.

The plans are the same bit for bit in Chrome's and Safari's engines and on Mac and Linux. The tests keep it that way:
they compare checksums of whole plans with stored ones.

Code: [`dmath.ts`](../src/core/dmath.ts), [`same-plans.ts`](../scripts/same-plans.ts)

## The file

The 3MF holds two objects: the run with the letters on its desk, and the flipper, if there is a switch. The letters are a
part of their own with their own colour, but they belong to the run, so they stay in place when a slicer
arranges the plate. The flipper goes to a free spot on the same plate, as close to the front edge as possible. If there
is no such spot, the run is planned again.

Weight and printing time are estimated from the solid: the walls of a print go with its surface, the infill with
its volume.

Code: [`export.ts`](../src/core/export.ts), [`parking.ts`](../src/core/parking.ts),
[`estimate.ts`](../src/core/estimate.ts)
