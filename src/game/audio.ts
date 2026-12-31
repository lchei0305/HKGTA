/**
 * 100% Procedural Web Audio API sound synthesizer for Hong Kong 2026 GTA.
 * Zero external audio files — engine hum, police siren, taxi horn, collision impact, mission chime, drift screech.
 */
export class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private muted = false;
  private started = false;

  public unlock() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Engine continuous hum
      const engOsc = ctx.createOscillator();
      const engFilter = ctx.createBiquadFilter();
      const engGain = ctx.createGain();
      engOsc.type = 'sawtooth';
      engOsc.frequency.value = 58;
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 220;
      engGain.gain.value = 0.0;
      engOsc.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(ctx.destination);
      engOsc.start();
      this.engineOsc = engOsc;
      this.engineGain = engGain;

      // Police siren continuous oscillator
      const sirOsc = ctx.createOscillator();
      const sirGain = ctx.createGain();
      sirOsc.type = 'triangle';
      sirOsc.frequency.value = 680;
      sirGain.gain.value = 0.0;
      sirOsc.connect(sirGain);
      sirGain.connect(ctx.destination);
      sirOsc.start();
      this.sirenOsc = sirOsc;
      this.sirenGain = sirGain;

      this.started = true;
    } catch {
      // AudioContext unavailable in headless environments
    }
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (m && this.ctx) {
      const now = this.ctx.currentTime;
      this.engineGain?.gain.setTargetAtTime(0, now, 0.05);
      this.sirenGain?.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateContinuous(
    speedKmh: number,
    isFoot: boolean,
    isFly: boolean,
    wantedStars: number,
    elapsed: number
  ) {
    if (!this.ctx || !this.engineOsc || !this.engineGain || !this.sirenOsc || !this.sirenGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (this.muted || this.ctx.state !== 'running') {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    // Engine / rotor synth
    if (isFoot) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
    } else {
      const norm = Math.min(1, Math.abs(speedKmh) / 140);
      const baseFreq = isFly ? 145 + norm * 165 : 54 + norm * 118;
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.022 + norm * 0.032, now, 0.08);
    }

    // Hong Kong two-tone police siren when wanted!
    if (wantedStars > 0) {
      const phase = Math.floor(elapsed * 2.4) % 2;
      const targetFreq = phase === 0 ? 780 : 590;
      this.sirenOsc.frequency.setTargetAtTime(targetFreq, now, 0.03);
      this.sirenGain.gain.setTargetAtTime(0.028 + wantedStars * 0.004, now, 0.08);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.12);
    }
  }

  public playHorn() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    for (const freq of [392, 493.88]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  }

  public playCollision(intensity = 0.7) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.18);
    gain.gain.setValueAtTime(Math.min(0.14, 0.06 + intensity * 0.08), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playChime(type: 'pickup' | 'complete' | 'wanted' | 'stunt') {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes =
      type === 'complete'
        ? [523.25, 659.25, 783.99, 1046.5]
        : type === 'stunt'
          ? [440, 554.37, 659.25, 880]
          : type === 'wanted'
            ? [320, 240]
            : [660, 880];

    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type === 'wanted' ? 'sawtooth' : 'sine';
      osc.frequency.value = freq;
      const t0 = now + idx * 0.085;
      gain.gain.setValueAtTime(0.06, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  public dispose() {
    try {
      this.engineOsc?.stop();
      this.sirenOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
