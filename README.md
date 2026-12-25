<h1 align="center">Marbleduct</h1>

<p align="center">
  <b>Type a word. It grows into a marble run. Drop marbles into it. Print it.</b>
</p>

<p align="center">
  <img src="docs/hero.webp" alt="Typing a word on the Marbleduct page: the track is planned as a string of beads, the marble run grows out of the ground and marbles rain through it" width="100%">
</p>

<p align="center">
  <a href="https://github.com/JohnnyTheTank/marbleduct/actions/workflows/ci.yml"><img src="https://github.com/JohnnyTheTank/marbleduct/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/supports-none-brightgreen" alt="Prints without supports">
  <img src="https://img.shields.io/badge/backend-none-brightgreen" alt="No backend">
</p>

Every word is the seed of its own marble run, with spirals, funnels, stairs and a switch that sends the
marbles left and right in turn. The same word gives the same run on every computer. Before you get to see it
finished, nine simulated marbles have rolled through the exact shape in the file. If one of them gets lost,
the run is thrown away and planned again.

What comes out is a 3MF that prints **without supports, glue or screws**. Everything happens in your browser.

<p align="center">
  <img src="docs/sheet.webp" alt="Twelve marble runs in different colours, each grown from a different word" width="100%">
</p>

## Is this for you?

**Yes**, if you have a 3D printer and a glass marble, know somebody who should get a marble run with their
name on it, or like looking at procedural geometry and physics that hold up.

**Not yet**, if you need proof on plastic. All numbers below come from simulation and from slicing with Bambu
Studio. [No run has been printed yet](#what-is-not-proven).

## Try it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/JohnnyTheTank/marbleduct.git
cd marbleduct
npm install
npm run dev
```

Or skip the page and grow a file on the command line:

```bash
npm run build:cli
node dist-cli/cli.js "Pont du Gard" --size s
```

```text
Planned  0.50 m of track, 4 pieces
Built    162 × 166 × 107 mm, about 132 g and 5 h on a Bambu Lab A1
Proven   9 of 9 marbles arrived, the first after 1.4 s
Wrote    marbleduct-pont-du-gard-s.3mf
```

| Option           |                                                        | Default       |
| ---------------- | ------------------------------------------------------ | ------------- |
| `-s`, `--size`   | `s`, `m` or `l`: footprint of up to 172, 208 or 244 mm | `m`           |
| `-b`, `--marble` | marble diameter in mm, 12 to 20                        | `16`          |
| `-o`, `--out`    | output file, `.3mf` or `.stl`                          | from the word |
| `--json`         | print the test report as JSON                          |               |
| `--test-piece`   | only the switch, to try the fit                        |               |

## On the page

|                             |                                                        |
| --------------------------- | ------------------------------------------------------ |
| **Space** or the big marble | drops a marble                                         |
| **Let it rain**             | sixty of them, one by one                              |
| **Ride along**              | puts the camera behind the next marble, in slow motion |
| **Pause**                   | holds the marbles, you can still turn the run          |
| **Stop**                    | takes all marbles off the run                          |
| **Restart**                 | clears the run and repeats the last drop, rain or ride |
| **New run**                 | picks a new word and grows its run                     |
| Drag, scroll or pinch       | turn the run and look closer                           |
| Just type                   | starts a new word                                      |
| **Save picture**            | makes a poster of your run                             |

The page speaks English and German, works with keyboard and touch, and respects reduced motion.

<p align="center">
  <img src="docs/ride.webp" alt="The camera follows a marble through a funnel, past the switch, under arches and into the bowl" width="100%">
</p>

**Save picture** gives you the run as a poster, 1600 × 2000 pixels, with the marbles where they are at that moment:

<p align="center">
  <img src="docs/posters.webp" alt="Four posters with the words Pisa, Domino, Lisbon and Leonardo, each in front of its own colour with its marble run" width="100%">
</p>

## Print it

Two walls, 15 % infill, 0.2 mm layers, no supports. PLA is fine.

These runs were sliced with Bambu Studio's standard profile, without a warning. Page and command line
estimate weight and time of every run. The formula was fitted to nine sliced runs; on two it had never seen it
was within 2 % for the weight and 5 % for the time.

| Word         | Size               | Printer | Time       | Filament |
| ------------ | ------------------ | ------- | ---------- | -------- |
| Pont du Gard | small              | A1 mini | 5 h 16 min | 132 g    |
| marbleduct   | medium             | A1      | 8 h 10 min | 205 g    |
| aqueduct     | large, two colours | A1      | 14 h 5 min | 326 g    |

- **Print the test piece first.** It is the switch on its own, takes 1 h 25 min and 30 g, and shows whether the
  flipper turns freely on your printer and whether your marbles fit. The page has it under "How it works", on the
  command line it is `node dist-cli/cli.js --test-piece`.
- **Two colours are optional.** The letters on the desk are a part of their own, so an AMS or a second
  extruder can print them in another colour. With one filament they come out raised.
- **The small loose part is the flipper** of the switch. Put it on the pin where the track parts, with the
  long tongue pointing uphill. It has to turn freely.
- **Drop marbles one or two at a time.** That is what the runs are tested for.

## How it works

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

**Planner.** The track is planned backwards, from the finish bowl up to the hopper. That way each piece knows
what it stands on. A depth-first search with backtracking compares up to 64 plans and keeps the best: long track,
many kinds of pieces, crossings, a compact footprint.

**Geometry.** [Manifold](https://github.com/elalish/manifold) joins everything into one watertight solid. Every
channel is a hexagonal gutter whose underside slopes at 45 degrees into a thin arcade wall. At the end, the
tunnel a marble needs is swept along the whole track and cut out of everything at once. Its roof is a 45 degree
gable, so wherever a wall crosses an older track, the crossing becomes an arch by itself.

**Proof.** [Rapier](https://rapier.rs) rolls marbles through the exported mesh itself, not through a simplified
stand-in, with 600 steps per second and rolling resistance. The trials: as planned, off-centre, on rough and on
slippery plastic, bouncy, too small, too large, and two marbles at once.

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
a small volume once per run, the sun's shadow map is only drawn while the run grows, and marbles cast their
shadows through a coarse 3D texture. One marble costs as much as a hundred.

Measured in a Chrome window on a 144 Hz display (MacBook Pro, M1 Pro, 3024 × 1720 pixels), large run:

|                    | Frames per second | Slowest frame | CPU per frame | GPU per frame |
| ------------------ | ----------------- | ------------- | ------------- | ------------- |
| Three marbles      | 144               | 10.1 ms       | 0.2 ms        | 2.3 ms        |
| 60 marbles at once | 144               | 8.8 ms        | 0.2 ms        | 3.0 ms        |

The ride along got a new camera later. On a 120 Hz display it runs at 120 frames per second, the slowest took
11.6 ms, with 0.3 ms per frame on the CPU and 2.2 ms on the GPU.

If a GPU cannot keep up, the page lowers its resolution before it drops frames. The page also runs in Firefox and
Safari; Safari holds pages to about 60 frames per second unless you change that in its settings.

### A calm ride

A marble rocks in its channel, turns more than twice a second in a spiral and drops straight down through
the hole of a funnel. A camera that just follows it makes you seasick. This one gets the physics almost half a
second early, so it knows where the marble will be and smooths over past and future at once: nothing lags behind.
Its filter leaves curves as they are, which keeps it from cutting corners into the wall. The ride runs at half
speed, and slower still where the track turns tightly.

## Tested on 1,020 runs

340 words in three sizes, each through the whole pipeline. All 1,020 ended in a run that passed every check, for
948 of them the first plan was good enough. The others were thrown away and planned again, at most three times,
mostly because a part would have started in mid-air.

| Median | Track  | Rolling time | Volume  | With a switch | Time to grow |
| ------ | ------ | ------------ | ------- | ------------- | ------------ |
| Small  | 0.49 m | 2.7 s        | 161 cm³ | none          | 1.8 s        |
| Medium | 0.77 m | 4.1 s        | 256 cm³ | 214 of 340    | 2.9 s        |
| Large  | 1.10 m | 5.4 s        | 373 cm³ | 340 of 340    | 3.9 s        |

Several marbles at once, on 90 runs of all sizes:

|                                | Runs without a jam | Marbles that arrived |
| ------------------------------ | ------------------ | -------------------- |
| Two at once                    | 87 of 90           | 174 of 180           |
| Two dozen, one after the other | 85 of 90           | 2082 of 2160         |
| Five poured in at once         | 51 of 90           | 314 of 450           |

A handful poured in at once wedges in the hopper in four runs out of ten. The outlet is only 1.3 marbles wide,
and none of the hopper shapes on the test bench got rid of it. On the page a small tap frees them. On your desk
that is your finger.

## What is not proven

- **No run has been printed yet.** The slicer is happy, the simulation is happy, but friction, layer lines and
  stringing are guesses until somebody prints one. If you do, please open an issue, with a photo if you can.
- **Only Bambu Studio has sliced them.** The 3MF is a standard one, and OpenSCAD reads the same solid from it, but
  PrusaSlicer, OrcaSlicer and Cura are untested.
- **The flipper is the most delicate part.** Its hole is 0.4 mm wider than the pin all around. If your printer
  runs tight, widen it with a drill bit. The [test piece](#print-it) tells you before a long night of printing.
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
npm run batch -- 20 s,m,l -v          # 60 words through everything, with statistics
npx tsx scripts/crowd.ts 5 m,l -v     # several marbles at once
npx tsx scripts/switch-train.ts 24    # touching marbles on the switch
npx tsx scripts/fps.ts aqueduct l 1512x860@2 --window   # frame times (after npm run build)
npx tsx scripts/monkey.ts 60 1        # presses, types and drags on the page at random
```

| Folder       |                                                                            |
| ------------ | -------------------------------------------------------------------------- |
| `src/core`   | planner, geometry, simulation, export; no DOM, runs in Node and in workers |
| `src/web`    | the page                                                                   |
| `src/cli.ts` | the command line                                                           |
| `scripts`    | test benches, measurements and the camera for the pictures above           |

## License

[MIT](LICENSE). The letters on the desk come from [Anybody](https://github.com/Etcetera-Type-Co/Anybody), the page
also uses [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk). Both are under the
[SIL Open Font License](src/core/font.LICENSE.txt).
