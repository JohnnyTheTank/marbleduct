/** Clicks and rolling noise, made on the spot. Nothing is loaded and nothing plays until asked. */
export class Sound {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private roll: GainNode | null = null;
  private tone: BiquadFilterNode | null = null;
  private last = 0;
  enabled = false;

  async toggle(): Promise<boolean> {
    this.enabled = !this.enabled;
    if (this.enabled && !this.context) this.build();
    if (this.enabled) await this.context?.resume();
    else await this.context?.suspend();
    return this.enabled;
  }

  private build(): void {
    const c = new AudioContext({ latencyHint: 'interactive' });
    const master = new GainNode(c, { gain: 0.7 });
    master
      .connect(new DynamicsCompressorNode(c, { threshold: -14, ratio: 6 }))
      .connect(c.destination);
    // Brown noise through a narrow band sounds like a ball on ribbed plastic.
    const buffer = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const data = buffer.getChannelData(0);
    let level = 0;
    for (let i = 0; i < data.length; i++) {
      level = (level + 0.06 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = level * 3.5;
    }
    const noise = new AudioBufferSourceNode(c, { buffer, loop: true });
    const tone = new BiquadFilterNode(c, { type: 'bandpass', frequency: 420, Q: 0.8 });
    const roll = new GainNode(c, { gain: 0 });
    noise.connect(tone).connect(roll).connect(master);
    noise.start();
    this.context = c;
    this.master = master;
    this.roll = roll;
    this.tone = tone;
  }

  /** `rolling` is the sum of all speeds in m/s. */
  update(hits: number[], rolling: number): void {
    const { context: c, roll, tone } = this;
    if (!this.enabled || !c || !roll || !tone) return;
    roll.gain.setTargetAtTime(Math.min(0.5, 0.34 * Math.sqrt(rolling)), c.currentTime, 0.06);
    tone.frequency.setTargetAtTime(300 + 420 * Math.min(1.5, rolling), c.currentTime, 0.08);
    for (const hit of hits.sort((a, b) => b - a).slice(0, 3)) this.click(hit);
  }

  private click(strength: number): void {
    const { context: c, master } = this;
    if (!c || !master) return;
    const now = Math.max(c.currentTime, this.last + 0.004);
    this.last = now;
    const pitch = 1500 + Math.random() * 900;
    for (const [ratio, level, length] of [
      [1, 0.5, 0.05],
      [2.76, 0.28, 0.03],
      [0.31, 0.5, 0.07],
    ]) {
      const osc = new OscillatorNode(c, { frequency: pitch * ratio });
      const gain = new GainNode(c, { gain: 0 });
      gain.gain.setValueAtTime(level * strength * 0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
      osc.connect(gain).connect(master);
      osc.start(now);
      osc.stop(now + length + 0.01);
    }
  }
}
