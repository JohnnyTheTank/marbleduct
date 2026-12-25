/** Chooses how the run is shown: put together, taken apart, on the print beds, or step by step. */
import type { Step } from '../core/guide.ts';
import { t } from './i18n.ts';
import { VIEWS, type View, type ViewKind } from './views.ts';

export class ViewBar {
  onChange: (view: View, dragged: boolean) => void = () => {};

  private readonly root: HTMLElement;
  private readonly choice: HTMLFieldSetElement;
  private readonly far: HTMLInputElement;
  private readonly distance: HTMLElement;
  private readonly walk: HTMLElement;
  private view: View;
  private steps = 0;

  constructor(root: HTMLElement, view: View) {
    const find = <T extends HTMLElement>(selector: string) => root.querySelector(selector) as T;
    this.root = root;
    this.view = view;
    this.choice = find('fieldset');
    this.distance = find('.far');
    this.far = find('.far input');
    this.walk = find('.walk');
    for (const kind of VIEWS) {
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'view';
      input.value = kind;
      const text = document.createElement('span');
      text.dataset.t = `view_${kind}`;
      const label = document.createElement('label');
      label.append(input, text);
      this.choice.append(label);
      input.addEventListener('change', () => this.change({ kind, step: 0 }));
    }
    this.far.addEventListener('input', () =>
      this.change({ far: this.far.valueAsNumber / 100 }, true),
    );
    const go = (by: number) => () => {
      const step = Math.min(this.steps - 1, Math.max(0, this.view.step + by));
      this.change({ step });
    };
    find('.before').addEventListener('click', go(-1));
    find('.after').addEventListener('click', go(1));
  }

  private change(part: Partial<View>, dragged = false): void {
    this.view = { ...this.view, ...part };
    this.onChange(this.view, dragged);
  }

  /** `possible` are the views that there is something to see in. */
  show(view: View, possible: readonly ViewKind[], steps: readonly Step[]): void {
    this.view = view;
    this.steps = steps.length;
    this.root.classList.toggle('ready', possible.length > 1);
    for (const input of this.choice.querySelectorAll('input')) {
      const able = possible.includes(input.value as ViewKind);
      input.disabled = !able;
      input.checked = input.value === view.kind;
      (input.parentElement as HTMLElement).hidden = !able;
    }
    this.distance.hidden = view.kind !== 'apart';
    if (document.activeElement !== this.far) this.far.value = String(Math.round(view.far * 100));
    this.walk.hidden = view.kind !== 'build' || steps.length === 0;
    if (this.walk.hidden) return;
    const step = Math.min(view.step, steps.length - 1);
    const [before, after] = this.walk.querySelectorAll('button');
    // The focus would be lost on a button that switches off under it.
    before.setAttribute('aria-disabled', String(step === 0));
    after.setAttribute('aria-disabled', String(step === steps.length - 1));
    const title = this.walk.querySelector('strong') as HTMLElement;
    title.textContent = t('stepOf', { n: step + 1, of: steps.length });
    (this.walk.querySelector('p') as HTMLElement).textContent = steps[step].text;
  }
}
