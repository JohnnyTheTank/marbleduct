/** Sets the word as large as the window allows, using the width axis of the typeface. */
const MIN_STRETCH = 50;
const MAX_STRETCH = 150;
/** Height of a line, compared to the size of its letters. */
const LINE = 0.82;

export interface Fit {
  size: number;
  stretch: number;
  lines: string[];
}

export class Poster {
  private readonly element: HTMLElement;
  private readonly probe: HTMLElement;
  private readonly font: string;
  private word = '';
  /** Height of all lines, in pixels. */
  height = 1;

  constructor(element: HTMLElement) {
    this.element = element;
    this.probe = document.createElement('span');
    this.probe.style.cssText =
      'position:absolute;visibility:hidden;font-size:100px;white-space:pre';
    element.after(this.probe);
    const { fontFamily, fontWeight } = getComputedStyle(element);
    this.probe.style.fontFamily = fontFamily;
    this.probe.style.fontWeight = fontWeight;
    this.font = `${fontWeight} 100px ${fontFamily}`;
  }

  set(word: string): void {
    this.word = word;
    this.show();
    // The event for loaded fonts once went missing in Safari, and the word stayed far too wide.
    document.fonts.load(this.font, word).then(
      () => word === this.word && this.show(),
      () => {},
    );
  }

  /** The largest size, the width of the letters and the line breaks that fill an area. */
  fit(word: string, width: number, height: number): Fit {
    let best: Fit = { size: 0, stretch: 100, lines: [word] };
    for (const lines of splits(word)) {
      const limit = height / (lines.length * LINE);
      const measure = (stretch: number) => {
        this.probe.style.fontStretch = `${stretch}%`;
        let widest = 1;
        for (const line of lines) {
          this.probe.textContent = line;
          widest = Math.max(widest, this.probe.getBoundingClientRect().width);
        }
        return widest / 100;
      };
      const size = Math.min(limit, width / measure(MIN_STRETCH));
      if (size <= best.size * 1.02) continue;
      let lo = MIN_STRETCH;
      let hi = MAX_STRETCH;
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2;
        if (measure(mid) * size > width) hi = mid;
        else lo = mid;
      }
      best = { size, stretch: lo, lines };
    }
    this.probe.textContent = '';
    return best;
  }

  show(): void {
    const { clientWidth, clientHeight } = this.element;
    const best = this.fit(this.word, clientWidth * 0.965, clientHeight * 0.96);
    this.height = Math.max(1, best.lines.length * best.size * LINE);
    this.element.style.fontSize = `${best.size}px`;
    this.element.style.fontStretch = `${best.stretch}%`;
    this.element.replaceChildren(
      ...best.lines.map((line) => {
        const span = document.createElement('span');
        span.textContent = line;
        return span;
      }),
    );
  }
}

/** The word in one line, or broken at its spaces into up to four. */
function splits(word: string): string[][] {
  const words = word.split(' ');
  const out: string[][] = [[word]];
  for (let n = 2; n <= Math.min(4, words.length); n++) {
    const lines: string[] = [];
    const share = word.length / n;
    let line = '';
    for (const w of words) {
      if (line && line.length + w.length / 2 > share && lines.length < n - 1) {
        lines.push(line);
        line = w;
      } else {
        line = line ? `${line} ${w}` : w;
      }
    }
    lines.push(line);
    out.push(lines);
  }
  return out;
}
