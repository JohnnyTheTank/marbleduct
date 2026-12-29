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

**It works on the desk, too.** A run has been printed, and it works great. The numbers below come from simulation and
from slicing with Bambu Studio.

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

A run comes in four sizes. The page starts with a medium one in four colours. A large one is up to 340 mm wide, which
is more than most print beds. It is cut so that every part still fits a bed of 256 mm.

**XXL has no size but a time.** Say for how many seconds the marble shall roll, from 5 to 30, and the run grows by
storeys until it does. Each storey stands on a floor with nine pillars, and through a hole in it the marble drops into the
hopper below. 8 seconds take two storeys, 30 seconds take four of them, almost a metre high. That is a project for a week and
about three spools of filament, and every part of it still fits a bed of 256 mm and prints without supports.

<p align="center">
  <img src="docs/storeys.webp" alt="A run on two storeys for the word Lisbon: pulled apart, its floors, pillars and tracks on twelve print beds, and halfway through its assembly" width="100%">
</p>

There are three ways to print a run of the other sizes:

|                         | What you get                                                          | Emma, small, three colours               |
| ----------------------- | --------------------------------------------------------------------- | ---------------------------------------- |
| **Taken apart**         | A file per colour and instructions, in a ZIP                          | 3 prints, 253 g, 11 h                    |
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
| **New run**                 | picks a new word and new colours                       |
| **Space** or the big marble | drops a marble                                         |
| **Let it rain**             | drops sixty of them, one by one                        |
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
node dist-cli/cli.js Emma --size s --colours "red, cobalt blue, jade white"
```

```text
Planned  0.86 m of track, 14 pieces
Built    188 × 202 × 140 mm
Proven   9 of 9 marbles arrived, the first after 5.6 s
Print 1  Red: 1 Finish, 3 Track, Frame of the sign; about 134 g and 5.7 h
Print 2  Jade White: 2 Switch, Letters; about 52 g and 2.4 h
Print 3  Cobalt Blue: 4 Funnel, Flipper; about 71 g and 3.3 h
Wrote    marbleduct-emma-s.zip
```

For a run on storeys, say how long the marble shall roll: `--size xxl --seconds 20`.

`node dist-cli/cli.js --help` lists all options.

## Print it

Two walls, 15 % infill, 0.2 mm layers, no supports. PLA is fine.

- **Print the test piece first.** It has a joint and the switch, takes about 1 h 50 min and 40 g, and shows whether the
  parts fit on your printer, whether the flipper turns freely and whether your marbles are the right size. The page
  has it under "How it works", on the command line it is `node dist-cli/cli.js --test-piece`.
- **Plug the parts together in the order of the instructions.** Each one comes down from above and locks into the one
  before, so you need no glue. If they sit too tight or too loose, change the gap by a tenth of a millimetre.
- **The small loose part is the flipper** of the switch. Put it on the pin where the track parts, with the
  long tongue pointing uphill. It has to turn freely.
- **Drop marbles one or two at a time.** That is what the runs are tested for.
- **Build a run on storeys where it can stay**, on a firm and level table or on the floor beside a wall. It is tall and
  light, so keep small children from pulling at it. None of these towers has been printed yet, only sliced: start with
  8 seconds and not with 30.

These runs were sliced with Bambu Studio's standard profile:

| Word     | Size           | Printer | Prints | Time        | Filament |
| -------- | -------------- | ------- | ------ | ----------- | -------- |
| Emma     | small          | A1      | 3      | 11 h 8 min  | 253 g    |
| aqueduct | medium         | A1      | 3      | 14 h 44 min | 311 g    |
| Emma     | XXL, 8 seconds | A1      | 11     | 29 h 54 min | 815 g    |

The first two were sliced before the parts got their rails, which add about 1 % to both.

Page and command line estimate weight and time of every print. The formula was fitted to eight sliced prints, from
the test piece to a whole run. It is within 3 % of them for the weight and within 6 % for the time.
For the run on storeys it was 2 % too high for the weight and 13 % for the time, because pillars and floors print faster.

Bambu Studio may say that a part "has floating regions". It said so about one spiral, but in the
G-code every one of its 536 layers lies on the one below. You can print it without supports.

Printed one? [Tell how it went](https://github.com/JohnnyTheTank/marbleduct/issues/new?template=print.yml), with a photo
if you can.

## How it works

The track is planned backwards, from the finish up to the hopper, and the best of up to 64 plans becomes one
watertight solid. No surface leans out further than a printer can handle, and every crossing is an arch. Then the
solid is cut into parts that lock into each other and only lift off upwards, their edges are softened, and nine
simulated marbles have to make it to the finish, joints included.

**[Read how it works](docs/how-it-works.md)**: how the planner gets out of dead ends, why crossings turn into
arches by themselves, how a run comes apart without a screw, what it took to stop the switch from jamming, and why
the ride along does not make you seasick.

## Tested on 600 runs

200 words in three sizes, each planned, built, taken apart into three colours and rolled through. All 600 ended in a
run that passed every check, and in every one of them the parts fit together. For 573 the first plan was good enough. The
others were thrown away and planned again, at most twice: two times out of three because a part would have started in
mid-air, otherwise because a marble got lost.

| Median | Track  | Rolling time | Volume  | With a switch | Parts | Time to grow |
| ------ | ------ | ------------ | ------- | ------------- | ----- | ------------ |
| Tiny   | 0.50 m | 2.5 s        | 157 cm³ | none          | 5     | 2.7 s        |
| Small  | 0.75 m | 4.1 s        | 255 cm³ | 119 of 200    | 6     | 4.3 s        |
| Medium | 1.08 m | 5.4 s        | 377 cm³ | 200 of 200    | 7     | 5.5 s        |

The time to grow was taken on the page, on a Mac with eight cores, with seven words per size. The tiny size is gone by
now: when XXL got its storeys, every other size moved down by one. Links from before still lead to the same runs.

The large size came later and was tested with 24 words in four colours. All of them ended in a run whose parts fit
together and fit a bed of 256 mm, 18 of them with the first plan. The median has 1.63 m of track, rolls for 7.2 s, takes
545 cm³ and comes in 9 parts on 5 beds. Every one of them has a switch.

XXL was tested with 12 words for each of three times. All 36 ended in a run, 34 of them within half a second of the wish
and the other two less than 0.8 seconds off. Every part fits a bed of 256 mm:

| XXL, median | Track  | Rolling time | Bodies, with floors and pillars | Beds | Time to grow |
| ----------- | ------ | ------------ | ------------------------------- | ---- | ------------ |
| 8 seconds   | 1.62 m | 8.0 s        | 38                              | 12   | 17 s         |
| 15 seconds  | 2.28 m | 15.1 s       | 42                              | 12   |              |
| 30 seconds  | 4.57 m | 30.1 s       | 101                             | 21   | 90 to 110 s  |

The time to grow is that of three words for 8 seconds and two for 30. In 2 of the 36 runs, one part can still be tipped
over by hand in one direction while the run is being put together. All others are held by their joints.

Several marbles at once, on 90 runs from tiny to medium:

|                                | Runs without a jam | Marbles that arrived |
| ------------------------------ | ------------------ | -------------------- |
| Two at once                    | 87 of 90           | 174 of 180           |
| Two dozen, one after the other | 85 of 90           | 2077 of 2160         |
| Five poured in at once         | 49 of 90           | 309 of 450           |

A handful poured in at once wedges in the hopper of almost every other run. The outlet is only 1.3 marbles wide, and
none of the hopper shapes on the test bench got rid of it. On the page a small tap frees them. On your desk that is
your finger.

All of these tests were made before the parts got the rails that hold them without glue. The tracks are still planned
the same way. Another 72 runs from tiny to large were tested with the rails: all of them made it, and none of their parts
can be pushed away from the others.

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
npm run batch -- 5 xxl8,xxl30 -v      # the same for runs of 8 and 30 seconds
npx tsx scripts/crowd.ts 5 s,m -v     # several marbles at once
npx tsx scripts/switch-train.ts 24    # touching marbles on the switch
npx tsx scripts/page-check.ts         # every control of the page, in English and German (after npm run build)
npx tsx scripts/fps.ts aqueduct m 1512x860@2 --window   # frame times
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
