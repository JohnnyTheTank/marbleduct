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

**It works on the desk, too.** A run has been printed, and it works great. The numbers below come from simulation and
from slicing with Bambu Studio.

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

|                             |                                        |
| --------------------------- | -------------------------------------- |
| **Space** or the big marble | drops a marble                         |
| **Let it rain**             | sixty of them                          |
| **Ride along**              | puts the camera behind the next marble |
| Drag, scroll or pinch       | turn the run and look closer           |
| Just type                   | starts a new word                      |
| **Surprise me**             | picks a word for you                   |
| **Save picture**            | makes a poster of your run             |

The page speaks English and German, works with keyboard and touch, and respects reduced motion.

<p align="center">
  <img src="docs/ride.webp" alt="The camera follows a marble down the track, through arches and around a spiral" width="100%">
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

Printed one? [Tell how it went](https://github.com/JohnnyTheTank/marbleduct/issues/new?template=print.yml), with a photo
if you can.

## How it works

The track is planned backwards, from the finish up to the hopper, and the best of up to 64 plans becomes one
watertight solid. No surface leans out further than a printer can handle, and every crossing is an arch. Then nine
simulated marbles have to make it to the finish.

**[Read how it works](docs/how-it-works.md)**: how the planner gets out of dead ends, why crossings turn into
arches by themselves, and what it took to stop the switch from jamming.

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
