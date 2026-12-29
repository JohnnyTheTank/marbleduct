/** Names for the parts of a run, and the page of instructions that comes with the files. */
import type { Filament } from './filaments.ts';
import type { Order } from './files.ts';
import type { Body } from './make.ts';
import type { Print } from './prints.ts';
import type { Zone, ZoneKind } from './split.ts';

const TEXT = {
  en: {
    kinds: {
      finish: 'Finish',
      track: 'Track',
      switch: 'Switch',
      helix: 'Spiral',
      funnel: 'Funnel',
    } satisfies Record<ZoneKind, string>,
    and: ' and ',
    run: 'Run',
    back: 'Letters',
    frame: 'Frame of the sign',
    flipper: 'Flipper',
    base: 'Base plate',
    drop: 'Drop',
    deck: 'Floor',
    pillar: 'Pillar',
    pin: 'Pin',
    all: (names: string, last: string) => `${names} to ${last}`,
    title: (word: string) => `Marble run “${word}”`,
    lead: (marble: number) =>
      `For marbles of ${marble} mm. Print with 0.2 mm layers, two walls and 15 % infill, without supports.`,
    prints: 'Prints',
    file: 'File',
    colour: 'Filament',
    parts: 'Parts',
    cost: 'About',
    layer: (n: number, z: string, name: string) => `From layer ${n} (${z} mm): ${name}`,
    byHand:
      'Slice the file, drag the layer slider to each of these layers and add a pause there with a right click. The printer waits until the next spool is in.',
    byItself: 'Every colour is a filament of its own in the file, in this order.',
    build: 'Putting it together',
    steps: {
      base: 'Lay down the base plate. If it comes in pieces, push their tabs into each other from above.',
      first: (name: string, base: boolean) =>
        `Put “${name}” ${base ? 'into its pocket in the plate' : 'on the table'}. Everything else follows from here.`,
      sign: 'Lay the frame over the plate with the letters, letters through the holes. Slide both together from above down the slope of the desk, under its border. They stay there without glue.',
      next: (name: string) =>
        `Slide “${name}” in from above, until it goes no further. Below the channel or at its foot, it locks into the part before and holds without glue.`,
      flipper:
        'Put the flipper on the pin where the track parts, tongue uphill. It has to swing by its own weight.',
      pillars: (storey: number) =>
        `Stand the pillars of storey ${storey} in their pockets, holes up. Push the long pins into them as far as they go. If the pillars come in pieces, the pins hold those together as well.`,
      caps: (storey: number) =>
        `Stand the pillars of storey ${storey} in their pockets, holes up, and push the pins into them as far as they go. These are the short ones, which end level with the floor.`,
      deck: (storey: number) =>
        `Push the four tiles of floor ${storey} into each other from above. Lower them onto the pillars, pins through the holes, until the floor lies flat. Its large hole is now right above the hopper.`,
      storey: (name: string) =>
        `Put “${name}” into its pocket, with the round end of the track above the large hole.`,
      stable:
        'Build it where it can stay, on a firm and level table or on the floor beside a wall. It is tall and light: keep small children from pulling at it.',
      marble: 'Drop a marble into the hopper.',
    },
    tight:
      'Parts too tight or too loose? The page has a setting for the clearance, and a small test piece to try it.',
  },
  de: {
    kinds: {
      finish: 'Ziel',
      track: 'Strecke',
      switch: 'Weiche',
      helix: 'Spirale',
      funnel: 'Trichter',
    } satisfies Record<ZoneKind, string>,
    and: ' und ',
    run: 'Bahn',
    back: 'Buchstaben',
    frame: 'Rahmen des Schilds',
    flipper: 'Weichenhebel',
    base: 'Grundplatte',
    drop: 'Ablauf',
    deck: 'Boden',
    pillar: 'Säule',
    pin: 'Stift',
    all: (names: string, last: string) => `${names} bis ${last}`,
    title: (word: string) => `Murmelbahn „${word}“`,
    lead: (marble: number) =>
      `Für Murmeln mit ${marble} mm. Drucke mit 0,2 mm Schichten, zwei Wänden und 15 % Füllung, ohne Stützen.`,
    prints: 'Drucke',
    file: 'Datei',
    colour: 'Filament',
    parts: 'Teile',
    cost: 'Etwa',
    layer: (n: number, z: string, name: string) => `Ab Schicht ${n} (${z} mm): ${name}`,
    byHand:
      'Slice die Datei, zieh den Schichtregler auf jede dieser Schichten und füge dort per Rechtsklick eine Pause ein. Der Drucker wartet, bis die nächste Spule drin ist.',
    byItself: 'Jede Farbe ist in der Datei ein eigenes Filament, in dieser Reihenfolge.',
    build: 'Zusammenbauen',
    steps: {
      base: 'Leg die Grundplatte hin. Besteht sie aus mehreren Stücken, drück deren Nasen von oben ineinander.',
      first: (name: string, base: boolean) =>
        `Stell „${name}“ ${base ? 'in die Mulde der Platte' : 'auf den Tisch'}. Von hier aus geht es weiter.`,
      sign: 'Leg den Rahmen auf die Platte mit den Buchstaben, die Buchstaben durch die Löcher. Schieb beides zusammen von oben die Schräge des Pults hinunter, unter seinen Rand. Dort hält es ohne Kleber.',
      next: (name: string) =>
        `Schieb „${name}“ von oben ein, bis es nicht mehr weitergeht. Unter der Rinne oder am Fuß greift es ins vorige Teil und hält ohne Kleber.`,
      flipper:
        'Steck den Weichenhebel auf den Stift an der Gabelung, Zunge bergauf. Er muss durch sein eigenes Gewicht schwenken.',
      pillars: (storey: number) =>
        `Stell die Säulen von Stockwerk ${storey} in ihre Mulden, Löcher nach oben. Steck die langen Stifte hinein, so tief es geht. Bestehen die Säulen aus mehreren Stücken, halten Stifte auch die zusammen.`,
      caps: (storey: number) =>
        `Stell die Säulen von Stockwerk ${storey} in ihre Mulden, Löcher nach oben, und steck die Stifte hinein, so tief es geht. Das sind die kurzen, die bündig mit dem Boden enden.`,
      deck: (storey: number) =>
        `Drück die vier Kacheln von Boden ${storey} von oben ineinander. Senk sie auf die Säulen, die Stifte durch die Löcher, bis der Boden flach aufliegt. Sein großes Loch sitzt nun genau über dem Trichter.`,
      storey: (name: string) =>
        `Stell „${name}“ in die Mulde, das runde Ende der Strecke über das große Loch.`,
      stable:
        'Bau sie dort auf, wo sie stehen bleibt: auf einem festen, geraden Tisch oder am Boden neben einer Wand. Sie ist hoch und leicht. Lass kleine Kinder nicht daran ziehen.',
      marble: 'Wirf eine Murmel in den Trichter am Start.',
    },
    tight:
      'Sitzt etwas zu fest oder zu locker? Auf der Seite lässt sich das Spiel einstellen, und ein kleines Teststück zeigt, ob es passt.',
  },
};

export type Tongue = keyof typeof TEXT;

export const kindName = (kind: ZoneKind, tongue: Tongue): string => TEXT[tongue].kinds[kind];

/** All that has to be known of a body to talk about it. */
type Named = Pick<Body, 'kind' | 'zones' | 'storey'>;

const storeyOf = ({ storey = 0 }: Named) => storey;

/** Names of the bodies. Parts are numbered in the order in which they are put together. */
export function titlesOf(
  bodies: readonly Named[],
  zones: readonly Pick<Zone, 'kind'>[],
  tongue: Tongue,
): string[] {
  const { kinds, and, run, back, frame, flipper, base, deck, pillar, pin, drop } = TEXT[tongue];
  const parts = bodies.filter((b) => b.kind === 'part').length;
  const plates = bodies.filter((b) => b.kind === 'base').length;
  const high = bodies.some((b) => storeyOf(b) > 0);
  const seen = new Map<string, number>();
  /** Counts what is of a kind, on every storey anew. */
  const count = (body: Named) => {
    const key = `${body.kind}/${storeyOf(body)}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return high ? `${storeyOf(body) + 1}.${n}` : `${n}`;
  };
  let sign = 0;
  return bodies.map((body) => {
    if (body.kind === 'flipper') return high ? `${flipper} ${storeyOf(body) + 1}` : flipper;
    if (body.kind === 'sign') return sign++ === 0 ? back : frame;
    if (body.kind === 'base') return plates > 1 ? `${base} ${count(body)}` : base;
    if (body.kind === 'deck') return `${deck} ${count(body)}`;
    if (body.kind === 'pillar') return `${pillar} ${count(body)}`;
    if (body.kind === 'pin') return `${pin} ${count(body)}`;
    if (parts === 1) return run;
    const all = [...new Set(body.zones.map((i) => zones[i].kind))];
    // A stretch of plain track goes without saying.
    const special = all.filter((k) => k !== 'track');
    // Only the lowest storey has a bowl at its end, the others a hole.
    const names = (special.length ? special : all).map((k) =>
      k === 'finish' && storeyOf(body) > 0 ? drop : kinds[k],
    );
    return `${count(body)} ${names.join(and)}`;
  });
}

/** Names of some bodies for a list. Of pillars and pins there are so many that it only names two. */
export function listOf(
  own: readonly number[],
  bodies: readonly Named[],
  titles: readonly string[],
  tongue: Tongue,
): string[] {
  const out: string[] = [];
  const rows = new Map<string, number[]>();
  for (const i of own) {
    const { kind } = bodies[i];
    if (kind !== 'pillar' && kind !== 'pin') out.push(titles[i]);
    else {
      const key = `${kind}/${storeyOf(bodies[i])}`;
      rows.set(key, [...(rows.get(key) ?? []), i]);
    }
  }
  for (const row of rows.values()) {
    const [first, last] = [titles[row[0]], titles[row[row.length - 1]]];
    const number = last.slice(last.lastIndexOf(' ') + 1);
    out.push(row.length > 1 ? TEXT[tongue].all(first, number) : first);
  }
  return out;
}

export interface Step {
  text: string;
  /** The bodies that are added. */
  bodies: number[];
}

/** How the bodies become a run, one step after the other. */
export function stepsOf(
  bodies: readonly Named[],
  titles: readonly string[],
  tongue: Tongue,
): Step[] {
  const { steps: x } = TEXT[tongue];
  const top = bodies.reduce((highest, b) => Math.max(highest, storeyOf(b)), 0);
  const out: Step[] = [];
  for (let storey = 0; storey <= top; storey++) {
    const all = (...kinds: Body['kind'][]) =>
      bodies.flatMap((b, i) => (kinds.includes(b.kind) && storeyOf(b) === storey ? [i] : []));
    const [base, deck, sign, flipper] = [all('base'), all('deck'), all('sign'), all('flipper')];
    const [first, ...others] = all('part');
    const posts = all('pillar', 'pin');
    if (base.length > 0)
      out.push({ text: top > 0 ? `${x.stable} ${x.base}` : x.base, bodies: base });
    if (deck.length > 0) out.push({ text: x.deck(storey + 1), bodies: deck });
    if (deck.length > 0) out.push({ text: x.storey(titles[first]), bodies: [first] });
    else if (others.length > 0 || base.length > 0 || sign.length > 0)
      out.push({ text: x.first(titles[first], base.length > 0), bodies: [first] });
    if (sign.length > 0) out.push({ text: x.sign, bodies: sign });
    for (const i of others) out.push({ text: x.next(titles[i]), bodies: [i] });
    if (flipper.length > 0) out.push({ text: x.flipper, bodies: flipper });
    if (posts.length > 0) {
      const text = storey === top - 1 ? x.caps(storey + 1) : x.pillars(storey + 1);
      out.push({ text, bodies: posts });
    }
  }
  out.push({ text: x.marble, bodies: [] });
  return out;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** The number of the first layer above a height. */
export const layerAbove = (z: number): number => Math.round(z / 0.2) + 1;

export interface GuideOptions {
  order: Order;
  prints: readonly Print[];
  /** Names of the files, one for each print. */
  files: readonly string[];
  spools: readonly Filament[];
  tongue: Tongue;
  /** The run taken apart, as the address of a picture. */
  picture?: string;
}

/** A page with everything that has to be done, as a file that needs nothing else. */
export function guide({ order, prints, files, spools, tongue, picture }: GuideOptions): string {
  const x = TEXT[tongue];
  const { bodies, making, titles, word, marble } = order;
  const number = (v: number, digits = 0) =>
    v.toLocaleString(tongue, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const name = (c: number) => `${spools[c][tongue]} (${spools[c].code})`;
  const chip = (c: number) =>
    `<span class="chip"><i style="background:${spools[c].hex}"></i>${escapeHtml(name(c))}</span>`;
  const rows = prints.map(
    (p, i) =>
      `<tr><td><b>${escapeHtml(files[i])}</b></td><td>${p.colours.map(chip).join('')}</td><td>${listOf(
        p.items.map((item) => item.body),
        bodies,
        titles,
        tongue,
      )
        .map(escapeHtml)
        .join('<br>')}</td><td>${number(p.grams)} g<br>${number(p.hours, 1)} h</td></tr>`,
  );
  const stripes = prints[0]?.changes ?? [];
  const notes: string[] = [];
  if (stripes.length > 0 && !making.ams) {
    const list = stripes.map(
      ({ z, colour }) =>
        `<li>${escapeHtml(x.layer(layerAbove(z), number(z, 1), name(colour)))}</li>`,
    );
    notes.push(`<p>${x.byHand}</p><ul>${list.join('')}</ul>`);
  } else if (prints.some((p) => p.colours.length > 1)) notes.push(`<p>${x.byItself}</p>`);

  const steps = stepsOf(bodies, titles, tongue);
  const parts = bodies.filter((b) => b.kind === 'part').length;

  return `<!doctype html>
<html lang="${tongue}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${escapeHtml(x.title(word))}</title>
<style>
body{font:16px/1.55 system-ui,sans-serif;color:#1d2733;max-width:46rem;margin:2.5rem auto;padding:0 1.25rem}
h1{font-size:2rem;line-height:1.15;margin:0 0 .5rem}h2{font-size:1.25rem;margin:2.25rem 0 .5rem}
img{width:100%;border-radius:12px;margin:1rem 0}table{width:100%;border-collapse:collapse}
td,th{text-align:left;vertical-align:top;padding:.55rem .75rem .55rem 0;border-top:1px solid #d5dbe1}th{border:0}
td b{font-weight:600;overflow-wrap:anywhere}td:last-child{white-space:nowrap}
.chip{display:flex;gap:.45rem;align-items:center}.chip i{width:1rem;height:1rem;border-radius:50%;flex:none;box-shadow:inset 0 0 0 1px #0003}
li{margin:.4rem 0}@media print{body{margin:0 auto}tr,li{break-inside:avoid}.chip i{print-color-adjust:exact}}
</style>
<h1>${escapeHtml(x.title(word))}</h1>
<p>${x.lead(marble)}</p>
${picture ? `<img src="${picture}" alt="">` : ''}
<h2>${x.prints}</h2>
<table><tr><th>${x.file}<th>${x.colour}<th>${x.parts}<th>${x.cost}</tr>
${rows.join('\n')}
</table>
${notes.join('\n')}
<h2>${x.build}</h2>
<ol>${steps.map((s) => `<li>${escapeHtml(s.text)}</li>`).join('\n')}</ol>
${parts > 1 ? `<p>${x.tight}</p>` : ''}
</html>
`;
}
