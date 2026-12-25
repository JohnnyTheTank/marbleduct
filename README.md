<h1 align="center">Marbleduct</h1>

<p align="center">
  <b>Type a word. It grows into a marble run. Drop marbles into it. Print it, one colour at a time.</b>
</p>

<p align="center">
  <a href="https://johnnythetank.github.io/marbleduct/"><b>Open Marbleduct in your browser</b></a>
</p>

<p align="center">
  <a href="https://johnnythetank.github.io/marbleduct/"><img src="docs/hero.webp" alt="Typing a word on the Marbleduct page: the track is planned as a string of beads, a marble run in three colours grows out of the ground, marbles rain through it, it changes its colours twice, then it comes apart and lies down on three print beds" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/JohnnyTheTank/marbleduct/actions/workflows/ci.yml"><img src="https://github.com/JohnnyTheTank/marbleduct/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/supports-none-brightgreen" alt="Prints without supports">
  <img src="https://img.shields.io/badge/AMS-not_needed-brightgreen" alt="No AMS needed">
  <img src="https://img.shields.io/badge/backend-none-brightgreen" alt="No backend">
</p>

Every word is the seed of its own marble run, with spirals, funnels, stairs and a switch that sends the
marbles left and right in turn. The same word gives the same run on every computer. Before you get to see it
finished, nine simulated marbles have rolled through the exact shape in the file. If one of them gets lost,
the run is thrown away and planned again.

What comes out prints **without supports**, plugs together **without screws**, and comes in up to eight colours
**without an AMS**.
Everything happens in your browser. There is no account and no upload. The only thing the page asks anybody is
the number of stars of this repository, and it asks GitHub.

<p align="center">
  <img src="docs/sheet.webp" alt="Twelve marble runs in different colours, each grown from a different word" width="100%">
</p>

## Is this for you?

**Yes**, if you have a 3D printer and a glass marble, know somebody who should get a marble run with their
name on it, or like looking at procedural geometry and physics that hold up.

**Not yet**, if you need proof on plastic. All numbers below come from simulation and from slicing with Bambu
Studio. [No run has been printed yet](#what-is-not-proven).

## One print per colour

A run comes apart into pieces that each have one colour. Every colour is a print of its own, so you change the
filament between two prints and not eight hundred times during one. The pieces plug together from the bottom to
the top, and the page shows how, step by step.

<p align="center">
  <img src="docs/parts.webp" alt="The run for the word Emma: pulled apart, its parts on three print beds in blue, white and red, and halfway through its assembly" width="100%">
</p>

Every new run comes in its own mix of the 30 plain colours of Bambu Lab PLA Basic. **Throw the die** and it wears
another one. The mixes are drawn by chance, but from colours that go together and can be told apart. Or choose the
spools you have, one to eight of them, and click a part to give it another colour.

There are three ways to print the same run:

|                         | What you get                                                          | Emma, medium, three colours              |
| ----------------------- | --------------------------------------------------------------------- | ---------------------------------------- |
| **Taken apart**         | A file per colour and instructions, in a ZIP                          | 3 prints, 254 g, 11 h                    |
| **Stripes**             | One piece. The colour changes with the height, by hand or by AMS      | 1 print, 250 g, 10 h                     |
| **In one piece by AMS** | One piece with a colour for every part, and a lot of filament flushed | 1 print, 470 g, 30 h, 790 colour changes |

<p align="center">
  <img src="docs/workshop.webp" alt="The page with the panel for colours and parts open next to a marble run in green, yellow and blue" width="100%">
</p>

The panel also has a base plate, the size of your print bed, how much is taken off the edges and how loosely the
parts fit. All of it is in the address of the page, so a link shows the same run in the same colours.

## Try it

[Open the page](https://johnnythetank.github.io/marbleduct/) and type. Or run it on your own computer with
[Node.js](https://nodejs.org) 22 or newer:

```bash
git clone https://github.com/JohnnyTheTank/marbleduct.git
cd marbleduct
npm install
npm run dev
```

|                             |                                                        |
| --------------------------- | ------------------------------------------------------ |
| Just type                   | starts a new word                                      |
| **Space** or the big marble | drops a marble                                         |
| **New run**                 | picks a new word and new colours                       |
| **Let it rain**             | sixty of them, one by one                              |
| **Ride along**              | puts the camera behind the next marble, in slow motion |
| **Apart**                   | pulls the run apart as far as you like                 |
| **Print beds**              | shows what goes on which bed                           |
| **Assembly**                | puts the run together, one part per step               |
| **The die**                 | mixes new colours                                      |
| **Colours and parts**       | opens everything that can be set                       |
| **Save picture**            | makes a poster of your run                             |
| Drag, scroll or pinch       | turn the run and look closer                           |

The page speaks English and German, works with keyboard and touch, and respects reduced motion.

<p align="center">
  <img src="docs/ride.webp" alt="The camera follows a marble through a funnel, past the switch, under arches and into the bowl" width="100%">
</p>

**Save picture** gives you the run as a poster, 1600 × 2000 pixels, with the marbles where they are at that moment:

<p align="center">
  <img src="docs/posters.webp" alt="Four posters with the words Pisa, Domino, Lisbon and Trevi, each in front of its own colour with its marble run" width="100%">
</p>

### Without the page

```bash
npm run build:cli
node dist-cli/cli.js Emma --colours "red, cobalt blue, jade white"
```

```text
Planned  0.86 m of track, 14 pieces
Built    188 × 202 × 140 mm
Proven   9 of 9 marbles arrived, the first after 5.5 s
Print 1  Red: 1 Finish, 3 Track, Frame of the sign; about 131 g and 5.7 h
Print 2  Jade White: 2 Switch, Letters; about 50 g and 2.4 h
Print 3  Cobalt Blue: 4 Funnel, Flipper; about 71 g and 3.3 h
Wrote    marbleduct-emma-m.zip
```

`node dist-cli/cli.js --help` lists all options.

## Print it

Two walls, 15 % infill, 0.2 mm layers, no supports. PLA is fine.

- **Print the test piece first.** It has a joint and the switch, takes 1 h 47 min and 39 g, and shows whether the
  parts fit on your printer, whether the flipper turns freely and whether your marbles are the right size. The page
  has it under "How it works", on the command line it is `node dist-cli/cli.js --test-piece`.
- **Plug the parts together in the order of the instructions.** Each one comes down from above. If they sit too
  tight or too loose, change the gap by a tenth of a millimetre.
- **The small loose part is the flipper** of the switch. Put it on the pin where the track parts, with the
  long tongue pointing uphill. It has to turn freely.
- **Drop marbles one or two at a time.** That is what the runs are tested for.

These runs were sliced with Bambu Studio's standard profile:

| Word         | Size   | Printer | Prints | Time        | Filament |
| ------------ | ------ | ------- | ------ | ----------- | -------- |
| Pont du Gard | small  | A1 mini | 3      | 5 h 39 min  | 135 g    |
| Emma         | medium | A1      | 3      | 11 h 9 min  | 254 g    |
| aqueduct     | large  | A1      | 3      | 14 h 38 min | 312 g    |

Page and command line estimate weight and time of every print. The formula was fitted to eight sliced prints, from
the test piece to a whole run. It is within 3 % of them for the weight and within 6 % for the time.

Bambu Studio may say that a part "has floating regions". It said so about the spiral of Pont du Gard, but in the
G-code every one of its 536 layers lies on the one below. You can print it without supports.

## How it works

```mermaid
flowchart LR
  word([word]) --> planner[Planner]
  planner -->|centre line| solid[Solid geometry]
  solid --> print{Prints without<br>supports?}
  print -->|yes| sim{Nine marbles<br>arrive?}
  sim -->|yes| cut[Cut into parts,<br>soften the edges]
  cut --> again{Marbles still<br>arrive?}
  again -->|yes| file([3MF per colour])
  print -->|no| planner
  sim -->|no| planner
```

**Planner.** The track is planned backwards, from the finish bowl up to the hopper. That way each piece knows
what it stands on. A depth-first search with backtracking compares up to 64 plans and keeps the best: long track,
many kinds of pieces, crossings, a compact footprint.

**Geometry.** [Manifold](https://github.com/elalish/manifold) joins everything into one watertight solid. Every
channel is a hexagonal gutter whose underside slopes at 45 degrees into a thin arcade wall. At the end, the
tunnel a marble needs is swept along the whole track and cut out of everything at once. Its roof is a 45 degree
gable, so wherever a wall crosses an older track, the crossing becomes an arch by itself.

**Parts.** The finished run is divided, not built again. From the bottom to the top, every part claims what stands
under its own track, all the way down to the bed. That is why each part can be lifted off upwards. Where two
channels meet, two guides take the end of the upper one between them, and dovetails at the foot hold the parts
together like a puzzle. A part that would start in mid-air or topple over alone is merged with its neighbour.

**Edges.** Rims, windows, feet and joints lose 0.6 mm wherever they would be sharp. Of the edges that only appear
when shapes are cut out of each other, most are found and broken too. About a tenth of the sharp edges is left, and
the letters stay crisp on purpose.

**Proof.** [Rapier](https://rapier.rs) rolls marbles through the exported mesh itself, not through a simplified
stand-in, with 600 steps per second and rolling resistance. The trials: as planned, off-centre, on rough and on
slippery plastic, bouncy, too small, too large, and two marbles at once. A run in parts is tested with its joints.

**The same everywhere.** Browsers round sines and cosines differently, and one wrong digit is enough for another
run. The core therefore only uses arithmetic that is exactly specified, with sine, cosine and friends of its
own. The plans are the same bit for bit in Chrome's and Safari's engines and on Mac and Linux, and the tests keep it
that way.

### The switch

<img src="docs/switch.webp" alt="Close-up of the switch: a flipper on a pin turns with every marble and sends the next one to the other side" width="420" align="right">

A flipper on a pin closes one lane. The marble that takes the other one pushes an arm aside, like a turnstile,
and that sets the tongue for the next marble. No spring, no magnet, only the weight of a glass marble.

The first version alternated perfectly, until two marbles arrived touching each other. Then it jammed, every
single time: the second marble was already next to the tongue and held it.

What fixed it came out of a test bench that tried more than a hundred shapes. The tongue is now so short that its tip
crosses the track exactly where two marbles touch, and the lanes drop steeply right behind the fork, so the
marble at the arm pushes harder than the one behind it pushes back. Trains of five touching marbles are now
told apart, one by one.

<br clear="both">

### 120 frames per second

Simulation and drawing never wait for each other. The physics runs 90 ms ahead in a worker and sends states with
time stamps, the page only blends between them. The marbles follow the page's own clock, so it can pause them or
slow them down without a jump. Light is almost free: how much sky each point sees is baked into
a small volume once per run, the sun's shadow map is only drawn while something moves that is not a marble, and
marbles cast their shadows through a coarse 3D texture. One marble costs as much as a hundred.

FPS_TABLE

If a GPU cannot keep up, the page lowers its resolution before it drops frames. The page also runs in Firefox and
Safari; Safari holds pages to about 60 frames per second unless you change that in its settings.

### A calm ride

A marble rocks in its channel, turns more than twice a second in a spiral and drops straight down through
the hole of a funnel. A camera that just follows it makes you seasick. This one gets the physics almost half a
second early, so it knows where the marble will be and smooths over past and future at once: nothing lags behind.
Its filter leaves curves as they are, which keeps it from cutting corners into the wall. The ride runs at half
speed, and slower still where the camera has to turn around.

BATCH_SECTION

## What is not proven

- **No run has been printed yet.** The slicer is happy, the simulation is happy, but friction, layer lines and
  stringing are guesses until somebody prints one. If you do, please
  [tell how it went](https://github.com/JohnnyTheTank/marbleduct/issues/new?template=print.yml), with a photo if you can.
- **The joints are only calculated.** Parts have 0.2 mm of clearance. Whether that is snug or stuck depends on your
  printer. The [test piece](#print-it) tells you before a long night of printing.
- **Only Bambu Studio has sliced them.** The 3MF is a standard one, and OpenSCAD reads the same solid from it, but
  PrusaSlicer, OrcaSlicer and Cura are untested.
- **The flipper is the most delicate part.** Its hole is 0.4 mm wider than the pin all around. If your printer
  runs tight, widen it with a drill bit.
- **Marbles differ.** Measure yours. The runs tolerate 0.8 mm more or less in diameter.

## Prior art

- [Marble Fountain](https://github.com/Will-Morr/MarbleFountain) by Will Morrison grows large, dense sculptures
  for steel balls, with a motor and a screw lift
  ([Hackaday](https://hackaday.com/2025/11/09/mesmerizing-marble-runs-from-procedural-generation)). It is written in
  Python and OpenSCAD and far wilder than anything here. Marbleduct is the small sibling for the desk: no motor, no
  supports, no installation, and a test before the print.
- An earlier [generator from 2020](https://hackaday.com/2020/03/04/procedurally-generating-marble-runs), also on
  Hackaday.

## Development

```bash
npm test                              # unit tests, a full run through the pipeline, the switch
npm run batch -- 20 s,m,l -v          # 20 words in three sizes through everything, with statistics
npx tsx scripts/crowd.ts 5 m,l -v     # several marbles at once
npx tsx scripts/switch-train.ts 24    # touching marbles on the switch
npx tsx scripts/page-check.ts         # every control of the page, in English and German (after npm run build)
npx tsx scripts/fps.ts aqueduct l 1512x860@2 --window   # frame times
npx tsx scripts/monkey.ts 60 1        # presses, types and drags on the page at random
```

| Folder       |                                                                                   |
| ------------ | --------------------------------------------------------------------------------- |
| `src/core`   | planner, geometry, parts, simulation, export; no DOM, runs in Node and in workers |
| `src/web`    | the page                                                                          |
| `src/cli.ts` | the command line                                                                  |
| `scripts`    | test benches, measurements and the camera for the pictures above                  |

## License

[MIT](LICENSE). The letters on the desk come from [Anybody](https://github.com/Etcetera-Type-Co/Anybody), the page
also uses [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk). Both are under the
[SIL Open Font License](src/core/font.LICENSE.txt). Bambu Lab and PLA Basic are names of their owner, this project
has nothing to do with them.
