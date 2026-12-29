/** The panel for colours, for the way to print them, and for the files. */
import { FILAMENTS, type Filament } from '../core/filaments.ts';
import { kindName, layerAbove } from '../core/guide.ts';
import { LIMITS, type Making, MODES, type Mode } from '../core/make.ts';
import {
  FLIPPER,
  LETTERS,
  MAX_COLOURS,
  PLATE,
  SCHEMES,
  type Scheme,
  SLOTS,
  slotOf,
} from '../core/paint.ts';
import { type Cost, type Print, stripeHeights } from '../core/prints.ts';
import type { ZoneKind } from '../core/split.ts';
import { decimal, type Key, language, t } from './i18n.ts';
import type { Look } from './look.ts';

export interface Part {
  slot: number;
  name: string;
  colour: number;
}

export interface Bench {
  look: Look;
  spools: Filament[];
  /** Numbers of all eight spools, those included that are not in use. */
  stock: readonly string[];
  parts: Part[];
  /** Height of the run in mm. */
  top: number;
  /** The jobs, null while they are being worked out. */
  prints: readonly Print[] | null;
  costs: Record<Mode, Cost> | null;
  /** Names of what is in a job. */
  contents: (print: Print) => string[];
  /** Slots of the bodies in the jobs. */
  slots: readonly (readonly number[])[];
  /** Whether every new run gets new colours. */
  surprise: boolean;
  /** Whether there are colours from before the last mix. */
  mixed: boolean;
  /** Size XXL, which only comes in parts, and whether it has several storeys. */
  xxl: boolean;
  storeys: boolean;
  /** What there is to say while there are no jobs. */
  notice: Key | null;
}

const TABS = ['colours', 'print', 'files'] as const;
type Tab = (typeof TABS)[number];

const BEDS = [180, 256];

type Child = Node | string | null;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | boolean> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === true) element.setAttribute(name, '');
    else if (value !== false) element.setAttribute(name, value);
  }
  element.append(...children.filter((c) => c !== null));
  return element;
}

const label = (f: Filament) => f[language()];

/**
 * The names of all parts, counted where there are several of a kind. Storeys have so many that their
 * zones are `named` like the bodies.
 */
export function partsOf(
  zones: readonly ZoneKind[],
  extras: { letters: boolean; flipper: boolean; plate: Key | null },
  colours: readonly number[],
  named: (zone: number) => string | null = () => null,
): Part[] {
  const out: Part[] = [];
  // Counted from the start, the way the marble comes.
  const seen: Partial<Record<ZoneKind, number>> = {};
  for (let i = zones.length - 1; i >= 0; i--) {
    const kind = zones[i];
    const n = (seen[kind] ?? 0) + 1;
    seen[kind] = n;
    const several = zones.filter((z) => z === kind).length > 1;
    const name = kindName(kind, language());
    const slot = slotOf(i);
    const counted = several ? `${name} ${n}` : name;
    out.push({ slot, name: named(i) ?? counted, colour: colours[slot] });
  }
  const extra = (slot: number, name: string) => out.push({ slot, name, colour: colours[slot] });
  if (extras.flipper) extra(FLIPPER, t('flipper'));
  if (extras.letters) extra(LETTERS, t('letters'));
  if (extras.plate) extra(PLATE, t(extras.plate));
  return out;
}

/** How many prints, how heavy, how long, and how often the colour changes. */
export function costText({ prints, grams, hours, swaps }: Cost): string {
  const text = t('cost', {
    prints: prints === 1 ? t('onePrint') : t('prints', { n: prints }),
    grams: decimal(grams, 0),
    hours: decimal(hours, hours < 10 ? 1 : 0),
  });
  if (swaps === 0) return text;
  return `${text}, ${swaps === 1 ? t('oneSwap') : t('swaps', { n: decimal(swaps, 0) })}`;
}

export class Workshop {
  onChange: (look: Look) => void = () => {};
  /** While something is being dragged; `onChange` follows when it is let go. */
  onPreview: (look: Look) => void = () => {};
  /** The parts under the pointer or with the focus. */
  onPoint: (slots: readonly number[]) => void = () => {};
  onToggle: (open: boolean) => void = () => {};
  /** The number of a print, or null for all of them. */
  onDownload: (print: number | null) => void = () => {};
  onTestPiece: () => void = () => {};
  /** New colours by chance. */
  onMix: () => void = () => {};
  onSurprise: (on: boolean) => void = () => {};
  /** The colours before the last mix. */
  onUnmix: () => void = () => {};

  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly tabs: HTMLElement;
  private bench: Bench | null = null;
  private tab: Tab = 'colours';
  /** The colour whose palette is unfolded. */
  private choosing: number | null = null;
  private picked: number | null = null;
  private dragging = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.body = root.querySelector('.benches') as HTMLElement;
    this.tabs = root.querySelector('.tabs') as HTMLElement;
    root.querySelector('.shut')?.addEventListener('click', () => this.toggle(false));
    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (this.choosing === null) this.toggle(false);
      else this.choose(null);
    });
    const point = (event: Event) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-slot]');
      this.onPoint(row?.dataset.slot ? row.dataset.slot.split(' ').map(Number) : []);
    };
    for (const type of ['pointerover', 'focusin']) this.body.addEventListener(type, point);
    for (const type of ['pointerleave', 'focusout'])
      this.body.addEventListener(type, () => this.onPoint([]));
    this.tabs.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = TABS[(TABS.indexOf(this.tab) + step + TABS.length) % TABS.length];
      this.turnTo(next);
      this.tabs.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  toggle(open = !this.isOpen): void {
    if (open === this.isOpen) return;
    this.root.hidden = !open;
    this.dragging = false;
    this.choosing = null;
    this.picked = null;
    this.onPoint([]);
    this.render();
    this.onToggle(open);
    if (open) (this.root.querySelector('.shut') as HTMLElement).focus({ preventScroll: true });
  }

  show(bench: Bench): void {
    this.bench = bench;
    this.render();
  }

  turnTo(tab: Tab): void {
    this.tab = tab;
    this.choosing = null;
    this.onPoint([]);
    this.render();
    this.body.scrollTop = 0;
  }

  /** Somebody clicked a part of the run. */
  pick(slot: number): void {
    if (this.bench?.look.making.mode === 'stripes') return;
    this.tab = 'colours';
    this.picked = slot;
    this.render();
    const row = this.body.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
    row?.scrollIntoView({ block: 'nearest' });
    row?.querySelector<HTMLElement>('input:checked')?.focus({ preventScroll: true });
  }

  private change(part: Partial<Look>): void {
    if (this.bench) this.onChange({ ...this.bench.look, ...part });
  }

  private set(part: Partial<Making>): void {
    if (this.bench) this.change({ making: { ...this.bench.look.making, ...part } });
  }

  private choose(index: number | null): void {
    const before = this.choosing;
    this.choosing = index;
    this.render();
    if (index === null && before !== null)
      this.body.querySelector<HTMLElement>(`[data-key="spool-${before}"]`)?.focus();
  }

  /** Builds the panel anew and gives the focus back to where it was. */
  private render(): void {
    const { bench } = this;
    // What is under a finger must not be replaced.
    if (!bench || !this.isOpen || this.dragging) return;
    const active = document.activeElement?.closest<HTMLElement>('[data-key]')?.dataset.key;
    const { scrollTop } = this.body;
    this.tabs.replaceChildren(
      ...TABS.map((tab) => {
        const button = h(
          'button',
          {
            type: 'button',
            role: 'tab',
            id: `tab-${tab}`,
            'aria-controls': 'bench',
            'aria-selected': String(tab === this.tab),
            tabindex: tab === this.tab ? '0' : '-1',
            'data-key': `tab-${tab}`,
          },
          t(`tab_${tab}`),
        );
        button.addEventListener('click', () => this.turnTo(tab));
        return button;
      }),
    );
    this.body.setAttribute('aria-labelledby', `tab-${this.tab}`);
    const sections = {
      colours: () => [
        this.colours(bench),
        bench.look.making.mode === 'stripes' ? this.stripes(bench) : this.parts(bench),
      ],
      print: () => [this.modes(bench), this.settings(bench)],
      files: () => [this.files(bench)],
    };
    this.body.replaceChildren(...sections[this.tab]());
    this.body.scrollTop = scrollTop;
    if (active)
      this.root
        .querySelector<HTMLElement>(`[data-key="${active}"]`)
        ?.focus({ preventScroll: true });
  }

  private colours({ look, spools, mixed, surprise }: Bench): HTMLElement {
    const counts = h('fieldset', { class: 'counts' }, h('legend', {}, t('count')));
    for (let n = 1; n <= MAX_COLOURS; n++) {
      const input = h('input', {
        type: 'radio',
        name: 'count',
        value: String(n),
        checked: n === look.count,
        'data-key': `count-${n}`,
      });
      input.addEventListener('change', () => {
        this.choosing = null;
        const making = { ...look.making, stripes: null };
        this.change({ count: n, overrides: {}, making });
      });
      counts.append(h('label', {}, input, h('span', {}, String(n))));
    }

    const list = h('ul', { class: 'spools' });
    spools.forEach((spool, i) => {
      const open = this.choosing === i;
      const button = h(
        'button',
        { type: 'button', 'aria-expanded': String(open), 'data-key': `spool-${i}` },
        dot(spool.hex),
        h('span', { class: 'name' }, label(spool)),
        h('span', { class: 'code' }, spool.code),
      );
      button.addEventListener('click', () => this.choose(open ? null : i));
      const item = h('li', {}, button);
      if (open) item.append(this.shelf(i, spool));
      list.append(item);
    });

    const mix = h('button', { type: 'button', class: 'mix', 'data-key': 'mix' }, t('mix'));
    mix.addEventListener('click', () => {
      this.choosing = null;
      this.onMix();
    });
    const chance = h('div', { class: 'chance' }, mix);
    if (mixed) chance.append(link(t('unmix'), 'unmix', () => this.onUnmix()));
    const always = h('input', {
      type: 'checkbox',
      role: 'switch',
      checked: surprise,
      'data-key': 'surprise',
    });
    always.addEventListener('change', () => this.onSurprise(always.checked));
    const section = h('section', {}, h('h3', {}, t('count')), counts, list, chance);
    section.append(h('label', { class: 'line switch' }, h('span', {}, t('surprise')), always));
    if (look.making.mode !== 'stripes') {
      const scheme = h('select', { 'data-key': 'scheme' });
      for (const s of SCHEMES)
        scheme.append(h('option', { value: s, selected: s === look.scheme }, t(`scheme_${s}`)));
      scheme.addEventListener('change', () =>
        this.change({ scheme: scheme.value as Scheme, overrides: {} }),
      );
      section.append(h('label', { class: 'line' }, h('span', {}, t('scheme')), scheme));
    }
    if (look.spools)
      section.append(
        link(t('reset'), 'reset', () => {
          this.choosing = null;
          this.change({ spools: null });
        }),
      );
    return section;
  }

  /** All colours there are, for one of the spools. */
  private shelf(index: number, current: Filament): HTMLElement {
    const shelf = h('div', { class: 'shelf', role: 'group', 'aria-label': t('shelf') });
    for (const f of FILAMENTS) {
      const button = h(
        'button',
        {
          type: 'button',
          title: `${label(f)}, ${f.code}`,
          'aria-label': `${label(f)}, ${f.code}`,
          'aria-pressed': String(f.code === current.code),
          'data-key': `shelf-${f.code}`,
        },
        dot(f.hex),
      );
      button.addEventListener('click', () => {
        if (!this.bench) return;
        const all = [...this.bench.stock];
        // A colour that is in use already changes places.
        const twin = all.indexOf(f.code);
        if (twin >= 0) all[twin] = all[index];
        all[index] = f.code;
        this.change({ spools: all });
      });
      shelf.append(button);
    }
    return shelf;
  }

  private parts({ parts, spools, look }: Bench): HTMLElement {
    const list = h('ul', { class: 'parts' });
    for (const { slot, name, colour } of parts) {
      const row = h('fieldset', {
        'data-slot': String(slot),
        class: slot === this.picked ? 'picked' : false,
      });
      row.append(h('legend', {}, name));
      spools.forEach((spool, i) => {
        const input = h('input', {
          type: 'radio',
          name: `part-${slot}`,
          value: String(i),
          checked: i === colour,
          'aria-label': label(spool),
          'data-key': `part-${slot}-${i}`,
        });
        input.addEventListener('change', () =>
          this.change({ overrides: { ...look.overrides, [slot]: i } }),
        );
        row.append(h('label', { title: label(spool) }, input, dot(spool.hex)));
      });
      list.append(h('li', {}, row));
    }
    return h(
      'section',
      {},
      h('h3', {}, t('parts')),
      h('p', { class: 'hint' }, t('partsHint')),
      list,
    );
  }

  /** Where one colour ends and the next one begins. */
  private stripes({ look, spools, top }: Bench): HTMLElement {
    const heights = stripeHeights(look.making, look.count, top);
    const making = (z: number, i: number): Making => ({
      ...look.making,
      stripes: heights.map((old, j) => (j === i ? z : old)),
    });
    const list = h('ul', { class: 'sliders' });
    heights.forEach((z, i) => {
      const spool = spools[i + 1];
      list.append(
        h(
          'li',
          {},
          this.slider({
            key: `stripe-${i}`,
            name: h(
              'span',
              { class: 'with-dot' },
              dot(spool.hex),
              t('stripe', { name: label(spool) }),
            ),
            value: z,
            // A stripe cannot be pushed past its neighbours.
            range: [(heights[i - 1] ?? 0) + 1, (heights[i + 1] ?? top) - 1],
            step: 1,
            text: (v) => `${decimal(v, 0)} mm`,
            preview: (v) => this.onPreview({ ...look, making: making(v, i) }),
            commit: (v) => this.change({ making: making(v, i) }),
          }),
        ),
      );
    });
    const section = h(
      'section',
      {},
      h('h3', {}, t('stripes')),
      h('p', { class: 'hint' }, t('stripesHint')),
      list,
    );
    if (look.making.stripes)
      section.append(link(t('even'), 'even', () => this.set({ stripes: null })));
    return section;
  }

  private slider(options: {
    key: string;
    name: Child;
    value: number;
    range: readonly [number, number];
    step: number;
    text: (value: number) => string;
    preview?: (value: number) => void;
    commit: (value: number) => void;
  }): HTMLElement {
    const { key, name, value, range, step, text, preview, commit } = options;
    const input = h('input', {
      type: 'range',
      min: String(range[0]),
      max: String(range[1]),
      step: String(step),
      'data-key': key,
    });
    input.value = String(value);
    const output = h('output', {}, text(value));
    input.addEventListener('input', () => {
      this.dragging = true;
      output.textContent = text(input.valueAsNumber);
      preview?.(input.valueAsNumber);
    });
    // Back where it was, some browsers do not call it a change.
    for (const type of ['pointerup', 'pointercancel', 'blur'])
      input.addEventListener(type, () => {
        this.dragging = false;
      });
    input.addEventListener('change', () => {
      this.dragging = false;
      commit(input.valueAsNumber);
    });
    return h('label', { class: 'slider' }, h('span', { class: 'line' }, name, output), input);
  }

  private modes({ look, costs, xxl }: Bench): HTMLElement {
    if (xxl)
      return h(
        'section',
        {},
        h('h3', {}, t('mode_parts')),
        h('p', { class: 'hint' }, `${t('mode_parts_text')} ${t('onlyParts')}`),
        h('p', { class: 'hint cost' }, costs ? costText(costs.parts) : '\u00a0'),
      );
    const list = h('fieldset', { class: 'modes' }, h('legend', {}, t('mode')));
    for (const mode of MODES) {
      const input = h('input', {
        type: 'radio',
        name: 'mode',
        value: mode,
        checked: mode === look.making.mode,
        'data-key': `mode-${mode}`,
      });
      input.addEventListener('change', () => this.set({ mode }));
      list.append(
        h(
          'label',
          {},
          input,
          h('span', { class: 'name' }, t(`mode_${mode}`)),
          h('span', { class: 'hint' }, t(`mode_${mode}_text`)),
          h('span', { class: 'hint cost' }, costs ? costText(costs[mode]) : '\u00a0'),
        ),
      );
    }
    return h('section', {}, h('h3', {}, t('mode')), list);
  }

  private settings({ look, xxl, storeys }: Bench): HTMLElement {
    const { making } = look;
    const section = h('section', { class: 'settings' });

    const own = !BEDS.includes(making.bed);
    const bed = h('select', { 'data-key': 'bed' });
    for (const size of [...BEDS, 'own'] as const)
      bed.append(
        h(
          'option',
          { value: String(size), selected: size === 'own' ? own : size === making.bed },
          t(`bed_${size}` as Key),
        ),
      );
    bed.addEventListener('change', () =>
      // Any number will do that is not one of the others.
      this.set({ bed: bed.value === 'own' ? 220 : Number(bed.value) }),
    );
    section.append(h('label', { class: 'line' }, h('span', {}, t('bed')), bed));
    if (own) {
      const [min, max] = LIMITS.bed;
      const size = h('input', {
        type: 'number',
        min: String(min),
        max: String(max),
        value: String(making.bed),
        inputmode: 'numeric',
        'data-key': 'bed-size',
      });
      size.addEventListener('change', () => {
        const value = Math.round(size.valueAsNumber);
        this.set({ bed: Math.min(max, Math.max(min, value || making.bed)) });
      });
      section.append(h('label', { class: 'line' }, h('span', {}, t('bedSize')), size));
    }

    const check = (key: 'ams' | 'base' | 'small', text: string) => {
      const input = h('input', {
        type: 'checkbox',
        role: 'switch',
        checked: making[key],
        'data-key': key,
      });
      input.addEventListener('change', () => this.set({ [key]: input.checked }));
      section.append(h('label', { class: 'line switch' }, h('span', {}, text), input));
    };
    if (making.mode === 'stripes') check('ams', t('ams'));
    // Storeys stand on a plate anyway, and every part of them is on its own.
    if (making.mode === 'parts' && !storeys) {
      check('base', t('base'));
      if (!xxl) check('small', t('divide'));
    }

    const mm = (v: number) => `${decimal(v, 2).replace(/0$/, '')} mm`;
    section.append(
      this.slider({
        key: 'edge',
        name: t('edge'),
        value: making.edge,
        range: LIMITS.edge,
        step: 0.1,
        text: (v) => (v === 0 ? t('sharp') : mm(v)),
        commit: (edge) => this.set({ edge }),
      }),
    );
    if (making.mode === 'parts')
      section.append(
        this.slider({
          key: 'gap',
          name: t('gap'),
          value: making.gap,
          range: LIMITS.gap,
          step: 0.05,
          text: mm,
          commit: (gap) => this.set({ gap }),
        }),
        h('p', { class: 'hint' }, t('gapHint')),
        link(t('testPiece'), 'test', () => this.onTestPiece()),
      );
    return section;
  }

  private files(bench: Bench): HTMLElement {
    const { look, spools, prints, contents, slots, notice } = bench;
    const { mode, ams } = look.making;
    const section = h('section', { class: 'files' }, h('h3', {}, t('files')));
    if (!prints) {
      if (notice) section.append(h('p', {}, t(notice)));
      return section;
    }
    const inParts = mode === 'parts';
    if (inParts) {
      const all = h('button', { type: 'button', class: 'main', 'data-key': 'zip' }, t('zip'));
      all.addEventListener('click', () => this.onDownload(null));
      section.append(all, h('p', { class: 'hint' }, t('filesHint')));
    }
    const list = h('ol', { class: 'prints' });
    prints.forEach((print, i) => {
      const { items, grams, hours, fits, colours, swaps } = print;
      const button = h(
        'button',
        {
          type: 'button',
          class: 'link',
          'aria-label': t('fileOf', { n: i + 1 }),
          'data-key': `file-${i}`,
        },
        t('file'),
      );
      button.addEventListener('click', () => this.onDownload(i));
      const own = [...new Set(items.flatMap(({ body }) => slots[body] ?? []))];
      const every = Array.from({ length: SLOTS }, (_, slot) => slot);
      list.append(
        h(
          'li',
          { 'data-slot': (inParts ? own : every).join(' ') },
          h('span', { class: 'number', 'aria-hidden': 'true' }, String(i + 1)),
          h(
            'div',
            {},
            ...(inParts
              ? [
                  h(
                    'p',
                    { class: 'with-dot name' },
                    dot(spools[colours[0]].hex),
                    label(spools[colours[0]]),
                  ),
                ]
              : []),
            h('p', { class: 'hint' }, contents(print).join(', ')),
            h(
              'p',
              { class: 'hint' },
              costText({ prints: 1, grams, hours, swaps }).replace(/^[^,]+, /, ''),
            ),
            fits ? null : h('p', { class: 'warning' }, t('tooLarge')),
          ),
          button,
        ),
      );
    });
    section.append(list);
    if (!inParts) {
      const [{ changes, colours }] = prints;
      const named = (c: number) => `${label(spools[c])} (${spools[c].code})`;
      const byHand = mode === 'stripes' && !ams && changes.length > 0;
      const rows = byHand
        ? changes.map(
            ({ z, colour }) =>
              [
                colour,
                t('layer', { n: layerAbove(z), z: decimal(z, 1), name: named(colour) }),
              ] as const,
          )
        : colours.map((c) => [c, named(c)] as const);
      if (byHand || colours.length > 1)
        section.append(
          h('p', { class: 'hint' }, t(byHand ? 'byHand' : 'order')),
          h(
            'ul',
            { class: 'layers' },
            ...rows.map(([c, text]) => h('li', { class: 'with-dot' }, dot(spools[c].hex), text)),
          ),
        );
    }
    return section;
  }
}

function link(text: string, key: string, onClick: () => void): HTMLElement {
  const button = h('button', { type: 'button', class: 'link', 'data-key': key }, text);
  button.addEventListener('click', onClick);
  return button;
}

function dot(hex: string): HTMLElement {
  const span = h('span', { class: 'dot', 'aria-hidden': 'true' });
  span.style.setProperty('--dot', hex);
  return span;
}
