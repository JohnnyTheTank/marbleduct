# How it works

[Back to the README](../README.md)

A word goes in, files for the printer come out. In between, a run is planned, built, checked, taken apart and tested,
and it is thrown away and planned again if it fails:

```mermaid
flowchart LR
  word([word]) --> planner[Planner]
  planner -->|centre line| solid[Solid geometry]
  solid --> print{Prints without<br>supports?}
  print -->|yes| cut[Cut into parts,<br>soften the edges]
  cut --> sim{Nine marbles<br>arrive?}
  sim -->|yes| file([A 3MF per colour])
  print -->|no| planner
  sim -->|no| planner
```

- [The word](#the-word)
- [The planner](#the-planner)
- [The geometry](#the-geometry)
- [The print check](#the-print-check)
- [The parts](#the-parts)
- [The storeys](#the-storeys)
- [The edges](#the-edges)
- [The proof](#the-proof)
- [The switch](#the-switch)
- [The same everywhere](#the-same-everywhere)
- [The files](#the-files)
- [The ride](#the-ride)
- [The colours](#the-colours)

All sizes below are for 16 mm marbles. The channel, the hopper and the switch grow and shrink with the marble.

## The word

The word is the seed of a random number generator, together with the size, the marble and the number of the attempt.
Upper and lower case and extra spaces make no difference to the track, so `Pont du Gard` and `pont  du gard` grow
the same one. Another size is another run, not the same one scaled, and so is another number of seconds.

If a run fails one of the checks, the number of the attempt goes up by one and everything starts over. After twelve
failed attempts Marbleduct gives up on the word. In the
[test with 600 runs](../README.md#tested-on-600-runs) none needed more than three attempts.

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
| Switch   | [two lanes and a flipper](#the-switch), once per run; not every small run has room for it |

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

Every point of the surface that is lower than all around it is either the bottom of such a part or the bottom of a
pit, and only the first is a problem. The faces around the point tell which one it is, weighed by the angle that each
of them has there. Weighed by their area, a pit under a large leaning wall looks like something in mid-air.

More than 1.2 mm is not left to chance. First the run is repaired: the windows around the spot are closed and the
solid is built again, up to three times. If that does not help, the plan is thrown away.

Code: [`printcheck.ts`](../src/core/printcheck.ts)

## The parts

The finished run is divided, not built again, so it keeps its shape to the last corner. First it is split into zones:
the finish with its sign, every spiral, every funnel, the switch, and the track in between. Neighbours that get the
same colour stay in one piece, unless it would not fit the bed. In runs larger than that, a stretch that is wider than a bed
of 256 mm is cut once more.

**Everything lifts off upwards.** From the finish to the hopper, every part claims what stands under its own track, all
the way down to the bed. What comes later has to keep clear of that, by the gap of 0.2 mm. So no part can ever be
trapped below another one, and the order in which they plug together is the order along the track.

**No part needs glue.** Below the channel, the upper part ends in a rail with the outline of a T, and the lower part has
a slot that reaches around it. It goes in from above, and then the two can neither be pulled apart nor turned. The
joint hangs from the channel, so it holds just as well where the ground below belongs to another part. Two guides
beside the channel keep both ends in line, and at the foot two dovetails lock the plates into each other like a puzzle.
Close to the bed or right above another track, there is no height for a rail. There the dovetails get heads like
hammers and hold on their own.

A seam is put where both sides have solid ground and nothing is in the way of the rail. Afterwards the generator looks
at what is left of every joint. If other parts have taken something away from it, the two zones become one part.

A part has to be printable without its neighbours, so each one goes through the [print check](#the-print-check) on its
own. One that would start in mid-air, or that is more than five and a half times as high as its foot is wide, is joined
with a neighbour as well. In the end that is the whole run, so it always works out.

The optional base plate follows the outline of the feet, with a hollow for each of them. If it is larger than the bed, it
is cut as well.

Code: [`split.ts`](../src/core/split.ts), [`parts.ts`](../src/core/parts.ts), [`base.ts`](../src/core/base.ts)

## The storeys

A run of size XXL gets a time instead of a height. No printer is a metre high, and a planner that climbs backwards for that
long hardly ever gets out of its dead ends: at 900 mm, none of five attempts did. So a tall run is several runs, one
for every seven and a half seconds, and each of them is planned, built, cut and checked on its own, as if it stood on a
table.

**The marble falls from one into the next.** Only the lowest storey ends in a bowl with the sign. The others end in a shaft
right above the hopper below, so the planner starts there. It also keeps clear of the nine pillars that will
carry the next floor.

**The time is measured, not calculated.** A formula for the speed on slopes and in bends is off by about a second, which
is only good enough to put the finished plans in order. The most promising ones are built roughly, without windows and
seams, and a marble rolls down all storeys so far with a stopwatch. Every storey makes up for what the ones below
it are off, and the run counts as done within half a second of the wish. If that does not work out after four plans for the
last storey, the limit is loosened step by step.

A different gap between the parts changes the time a little, and that would change every storey above. So a tower always
grows with the usual gap and edges. What somebody has set comes last, on the finished run, and is tested once more.

**Floors come in four tiles that meet on the pillars.** They have beams from pillar to pillar, a hollow for every foot and a
hole for the shaft. Pillars are octagons that are printed lying down, so that their layers run lengthwise and
nothing tall and thin has to stand on the bed. The hole for the pin has a gable above it and needs no supports either.
The pin goes through the corners of the tiles into the next pillar, so the weight goes straight down.

In the end, all nine marbles of [the proof](#the-proof) roll once more, down the whole tower with its floors, shafts and
seams. The simulation takes the tower as rigid, though. How steady a metre of it stands, only a print can tell.

Code: [`tower.ts`](../src/core/tower.ts), [`deck.ts`](../src/core/deck.ts), [`storey.ts`](../src/core/storey.ts)

## The edges

Many edges only come into being when tunnels, windows and walls are cut out of each other, so there is no drawing that
knows them. They are looked up in the finished mesh instead: every edge that points outwards by more than 50 degrees is
strung together with its neighbours, and a wedge that follows the string takes off 0.6 mm.

The wedge gets narrower where two edges run close to each other, so that thin walls stay thick enough. Where it would
leave something hanging in the air, the edge stays as it was. A little more than a tenth of the sharp edges is left in the end, most
of them short. The letters stay crisp on purpose.

Code: [`edges.ts`](../src/core/edges.ts), [`crew.ts`](../src/core/crew.ts)

## The proof

[Rapier](https://rapier.rs) rolls marbles through the exported mesh itself, not through a simplified stand-in, with
600 steps per second and rolling resistance. The parts stand in their places with the gaps between them, so every joint
is part of the test. The flipper of the switch turns on its pin.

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

## The files

Taken apart, every colour is a 3MF of its own, with its parts laid out on the bed: turned in steps of 45 degrees, close
together, and on another bed if one is not enough. All of them come in a ZIP with instructions. In one piece, stripes
change the filament at a certain height, and a printer with an AMS can give every part its colour.

In every 3MF, what belongs together is one object. The letters are a part of their own with their own colour, but they
stay on their desk when a slicer arranges the plate.

If the letters have another colour than the desk and the run is taken apart, the sign is a sandwich. The letters stand
on a small plate that is printed lying down, and a frame in the colour of the desk comes on top. Both slide down the
slope from above, under a border around the desk that holds them without glue. For the frame to have a web between any
two letters, they move apart until 0.8 mm fit in between. The inside of an "o" would fall out of the frame, so there
the plate has a hole and shows the desk behind it.

Weight and printing time are estimated from the solids: the walls of a print go with its surface, the infill with
its volume, and every change of the filament costs time and material.

The files are standard 3MFs without settings for a certain printer. So far only Bambu Studio has sliced them.

Code: [`plates.ts`](../src/core/plates.ts), [`prints.ts`](../src/core/prints.ts),
[`export.ts`](../src/core/export.ts), [`estimate.ts`](../src/core/estimate.ts)

## The ride

On the page, the physics runs ahead in a worker and sends states with time stamps. The page only blends between them, on
a clock of its own. That is why the marbles can pause or go into slow motion without a jump.

A marble rocks in its channel, turns more than twice a second in a spiral and drops straight down through
the hole of a funnel. A camera that just follows it makes you seasick. This one gets the physics almost half a
second early, so it knows where the marble will be and smooths over past and future at once: nothing lags behind.
Its filter leaves curves as they are, which keeps it from cutting corners into the wall. The ride runs at half
speed, and slower still where the camera has to turn around.

Code: [`ride.ts`](../src/web/ride.ts), [`physics.worker.ts`](../src/web/physics.worker.ts)

## The colours

Colours that are drawn at random rarely look good together. So the die is thrown eighty times behind the scenes, always
with real spools of filament, and the best mix wins. Points go to colours that are easy to tell apart and lie in
directions on the colour wheel that go well with each other. Few of them may be grey or brown.

Code: [`mix.ts`](../src/web/mix.ts), [`filaments.ts`](../src/core/filaments.ts)
