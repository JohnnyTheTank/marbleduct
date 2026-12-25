/** Keeps the frame rate: fewer pixels as soon as the GPU or the display cannot keep up. */
const WINDOW = 90;
const LEAST = 0.8;
const SIXTY = 1000 / 60;

export class Pace {
  /** Refresh interval of the display in ms, as far as it can be told. */
  interval = SIXTY;

  private readonly recent: number[] = [];
  private slow = 0;
  private calm = 0;

  // The rest is for browsers that do not tell how long the GPU works, such as Safari.
  /** The interval to reach: sixty pictures a second, or more once more has been seen. */
  private target = SIXTY;
  /** The interval before the resolution went down. */
  private before = 0;
  private patience = 4;
  /** The resolution before the last step up, 0 once that step has proven itself. */
  private safe = 0;

  /** Takes the time of a frame, returns the resolution to go on with. `gpu` is -1 if unknown. */
  next(delta: number, gpu: number, ratio: number, max: number): number {
    const r = this.recent;
    r.push(delta);
    if (r.length < WINDOW) return ratio;
    const sorted = r.splice(0).sort((a, b) => a - b);
    this.interval = Math.max(1000 / 144, sorted[Math.floor(WINDOW * 0.2)]);
    const least = Math.min(LEAST, max);
    return gpu < 0 ? this.byDisplay(sorted, ratio, least, max) : this.byGpu(gpu, ratio, least, max);
  }

  private byGpu(gpu: number, ratio: number, least: number, max: number): number {
    const budget = Math.min(this.interval, SIXTY) * 0.62;
    this.slow = gpu > budget ? this.slow + 1 : 0;
    this.calm = gpu < budget * 0.45 ? this.calm + 1 : 0;
    if (this.slow >= 2 && ratio > least) {
      this.slow = 0;
      return Math.max(least, ratio * 0.84);
    }
    if (this.calm >= 4 && ratio < max) {
      this.calm = 0;
      return Math.min(max, ratio * 1.12);
    }
    return ratio;
  }

  private byDisplay(sorted: number[], ratio: number, least: number, max: number): number {
    const median = sorted[WINDOW / 2];
    this.target = Math.min(this.target, Math.max(median, 1000 / 240));
    const missed = sorted.filter((d) => d > this.target * 1.5).length;
    const slow = median > this.target * 1.3 || missed > 12;
    const good = median <= this.target * 1.1 && missed <= 2;
    this.slow = slow ? this.slow + 1 : 0;
    this.calm = good ? this.calm + 1 : 0;

    if (this.slow >= 2) {
      this.slow = 0;
      if (this.safe > 0) {
        // One step too many. Every failed attempt makes the wait for the next one longer.
        const back = Math.min(this.safe, max);
        this.patience *= 2;
        this.safe = 0;
        return back;
      }
      if (ratio > least) {
        this.before ||= median;
        return Math.max(least, ratio * (median > this.target * 1.8 ? 0.7 : 0.84));
      }
      if (median > this.before * 0.9) {
        // Fewer pixels were no help, so something else sets the pace, such as a low power mode.
        this.target = median;
        this.before = 0;
        return max;
      }
    }
    if (this.calm >= 4) this.safe = 0;
    if (this.calm >= this.patience && ratio < max) {
      this.calm = 0;
      this.before = 0;
      this.safe = ratio;
      return Math.min(max, ratio * 1.12);
    }
    return ratio;
  }
}
