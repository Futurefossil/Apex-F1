import { SpeedModeId } from './types';

export class F1AudioEngine {
  private ctx: AudioContext | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private active = false;
  private sample: AudioBufferSourceNode | null = null;

  // Plays public/audio/engine.mp3 if present; otherwise the synth stays.
  private async loadSample() {
    const ctx = this.ctx!, gain = this.masterGain!;
    try {
      const res = await fetch('/audio/engine.mp3');
      const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
      if (this.masterGain !== gain) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      this.filter?.disconnect();
      src.connect(gain);
      src.start();
      this.sample = src;
    } catch {
      // no usable clip
    }
  }

  public setRev(rev: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sample?.playbackRate.setTargetAtTime(0.6 + rev, t, 0.1);
    this.oscPrimary?.frequency.setTargetAtTime(96 + rev * 300, t, 0.1);
    this.oscHarmonic?.frequency.setTargetAtTime(192 + rev * 600, t, 0.1);
    this.filter?.frequency.setTargetAtTime(280 + rev * 900, t, 0.1);
  }

  public start(mode: SpeedModeId): boolean {
    if (this.active) return true;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.001, this.ctx.currentTime);
      this.masterGain.gain.exponentialRampToValueAtTime(0.08, this.ctx.currentTime + 0.25);

      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'bandpass';
      this.filter.Q.value = 2.4;

      this.oscPrimary = this.ctx.createOscillator();
      this.oscPrimary.type = 'sawtooth';

      this.oscHarmonic = this.ctx.createOscillator();
      this.oscHarmonic.type = 'triangle';

      const harmGain = this.ctx.createGain();
      harmGain.gain.value = 0.55;

      this.oscPrimary.connect(this.filter);
      this.oscHarmonic.connect(harmGain);
      harmGain.connect(this.filter);
      this.filter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.oscPrimary.start();
      this.oscHarmonic.start();
      this.active = true;
      this.setMode(mode);
      void this.loadSample();
      return true;
    } catch {
      return false;
    }
  }

  public setMode(mode: SpeedModeId) {
    if (!this.active || !this.ctx || !this.oscPrimary || !this.oscHarmonic || !this.filter) {
      return;
    }
    this.sample?.playbackRate.setTargetAtTime(mode === 'track' ? 1.4 : mode === 'pit' ? 1 : 0.7, this.ctx.currentTime, 0.2);
    const now = this.ctx.currentTime;
    // 1.6L V6 firing frequency: (RPM / 60) * 3 cylinders per rev
    const targetFreq =
      mode === 'track' ? 310 : mode === 'pit' ? 175 : 96;
    const filterFreq =
      mode === 'track' ? 980 : mode === 'pit' ? 520 : 280;

    this.oscPrimary.frequency.setTargetAtTime(targetFreq, now, 0.22);
    this.oscHarmonic.frequency.setTargetAtTime(targetFreq * 2.0, now, 0.22);
    this.filter.frequency.setTargetAtTime(filterFreq, now, 0.22);
  }

  public stop() {
    if (!this.active || !this.ctx) return;
    this.sample?.stop();
    this.sample = null;
    try {
      const now = this.ctx.currentTime;
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
      const p = this.oscPrimary;
      const h = this.oscHarmonic;
      setTimeout(() => {
        try {
          p?.stop();
          h?.stop();
          p?.disconnect();
          h?.disconnect();
        } catch {
          // ignore
        }
      }, 120);
    } finally {
      this.oscPrimary = null;
      this.oscHarmonic = null;
      this.filter = null;
      this.masterGain = null;
      this.active = false;
    }
  }

  public dispose() {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
