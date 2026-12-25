/** The panel for colours and parts. */
import { FILAMENTS, type Filament } from '../core/filaments.ts';
import { FLIPPER, LETTERS, MAX_COLOURS, SCHEMES, type Scheme } from '../core/paint.ts';
import type { ZoneKind } from '../core/split.ts';
import { type Key, language, t } from './i18n.ts';
import type { Look } from './look.ts';

export interface Part {
  slot: number;
  name: string;
  colour: number;
}

export interface View {
  look: Look;
  spools: Filament[];
  parts: Part[];
}

type Child = Node | string;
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
  element.append(...children);
  return element;
}

const label = (f: Filament) => (language() === 'de' ? f.de : f.en);

/** The names of all parts, counted where there are several of a kind. */
export function partsOf(
  zones: readonly ZoneKind[],
  extras: { letters: boolean; flipper: boolean },
  colours: readonly number[],
): Part[] {
  const out: Part[] = [];
  // Counted from the start, the way the marble comes.
  const seen: Partial<Record<ZoneKind, number>> = {};
  for (let i = zones.length - 1; i >= 0; i--) {
    const kind = zones[i];
    const n = (seen[kind] ?? 0) + 1;
    seen[kind] = n;
    const several = zones.filter((z) => z === kind).length > 1;
    const name = t(`zone_${kind}` as Key);
    out.push({ slot: i, name: several ? `${name} ${n}` : name, colour: colours[i] });
  }
  if (extras.flipper) out.push({ slot: FLIPPER, name: t('flipper'), colour: colours[FLIPPER] });
  if (extras.letters) out.push({ slot: LETTERS, name: t('letters'), colour: colours[LETTERS] });
  return out;
}

export class Workshop {
  onChange: (look: Look) => void = () => {};
  /** The part under the pointer or with the focus, null for none. */
  onPoint: (slot: number | null) => void = () => {};
  onToggle: (open: boolean) => void = () => {};

  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private view: View | null = null;
  /** The colour whose palette is unfolded. */
  private choosing: number | null = null;
  private picked: number | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.body = root.querySelector('.benches') as HTMLElement;
    root.querySelector('.shut')?.addEventListener('click', () => this.toggle(false));
    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (this.choosing === null) this.toggle(false);
      else this.choose(null);
    });
    const point = (event: Event) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-slot]');
      this.onPoint(row ? Number(row.dataset.slot) : null);
    };
    for (const type of ['pointerover', 'focusin']) this.body.addEventListener(type, point);
    for (const type of ['pointerleave', 'focusout'])
      this.body.addEventListener(type, () => this.onPoint(null));
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  toggle(open = !this.isOpen): void {
    if (open === this.isOpen) return;
    this.root.hidden = !open;
    this.choosing = null;
    this.picked = null;
    this.onPoint(null);
    this.render();
    this.onToggle(open);
    if (open) (this.root.querySelector('.shut') as HTMLElement).focus({ preventScroll: true });
  }

  show(view: View): void {
    this.view = view;
    this.render();
  }

  /** Somebody clicked a part of the run. */
  pick(slot: number): void {
    this.picked = slot;
    this.render();
    const row = this.body.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
    row?.scrollIntoView({ block: 'nearest' });
    row?.querySelector<HTMLElement>('input:checked')?.focus({ preventScroll: true });
  }

  private change(part: Partial<Look>): void {
    if (this.view) this.onChange({ ...this.view.look, ...part });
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
    if (!this.view || !this.isOpen) return;
    const active = document.activeElement?.closest<HTMLElement>('[data-key]')?.dataset.key;
    const { scrollTop } = this.body;
    this.body.replaceChildren(this.colours(this.view), this.parts(this.view));
    this.body.scrollTop = scrollTop;
    if (active)
      this.body
        .querySelector<HTMLElement>(`[data-key="${active}"]`)
        ?.focus({ preventScroll: true });
  }

  private colours({ look, spools }: View): HTMLElement {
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
        this.change({ count: n, overrides: {} });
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

    const scheme = h('select', { 'data-key': 'scheme' });
    for (const s of SCHEMES)
      scheme.append(
        h('option', { value: s, selected: s === look.scheme }, t(`scheme_${s}` as Key)),
      );
    scheme.addEventListener('change', () =>
      this.change({ scheme: scheme.value as Scheme, overrides: {} }),
    );

    const section = h(
      'section',
      {},
      h('h3', {}, t('colours')),
      counts,
      list,
      h('label', { class: 'line' }, h('span', {}, t('scheme')), scheme),
    );
    if (look.spools) {
      const reset = h('button', { type: 'button', class: 'link', 'data-key': 'reset' }, t('reset'));
      reset.addEventListener('click', () => {
        this.choosing = null;
        this.change({ spools: null });
      });
      section.append(reset);
    }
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
        if (!this.view) return;
        const { spools, look } = this.view;
        const all = [...(look.spools ?? spools.map((s) => s.code))];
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

  private parts({ parts, spools, look }: View): HTMLElement {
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
}

function dot(hex: string): HTMLElement {
  const span = h('span', { class: 'dot', 'aria-hidden': 'true' });
  span.style.setProperty('--dot', hex);
  return span;
}
