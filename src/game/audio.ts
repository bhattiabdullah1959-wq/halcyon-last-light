export type Mood = 'title' | 'cryo' | 'orchard' | 'boss' | 'ending';

const BPM: Record<Mood, number> = {
  title: 68,
  cryo: 94,
  orchard: 102,
  boss: 138,
  ending: 62,
};

/**
 * Every sound in the game is synthesized here with WebAudio.
 * No audio files, no network, no external assets.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private droneOscs: OscillatorNode[] = [];
  private droneGains: GainNode[] = [];
  private airGain!: GainNode;
  private schedulerId: number | null = null;
  private nextNote = 0;
  private step = 0;
  private mood: Mood = 'title';
  private muted = false;
  private started = false;

  get ready(): boolean {
    return !!this.ctx && this.started;
  }

  /** Call from a user gesture (the start button). */
  unlock(): void {
    if (this.started) {
      void this.ctx?.resume();
      return;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.82;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 22;
    comp.ratio.value = 7;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    this.master.connect(comp).connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.55;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.78;
    this.sfxBus.connect(this.master);

    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this.buildDrone();
    this.started = true;
    this.applyMood(true);
    this.nextNote = ctx.currentTime + 0.15;
    this.schedulerId = window.setInterval(() => this.schedule(), 55);
    void ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.82, this.ctx.currentTime, 0.05);
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMood(mood: Mood): void {
    if (this.mood === mood && this.started) return;
    this.mood = mood;
    if (this.started) this.applyMood(false);
  }

  // ---------------------------------------------------------------- drone

  private buildDrone(): void {
    const ctx = this.ctx!;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 190;
    filter.Q.value = 2.5;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.42;
    filter.connect(droneGain).connect(this.musicBus);

    const baseFreqs = [41.2, 61.7, 82.4];
    const types: OscillatorType[] = ['sine', 'triangle', 'sawtooth'];
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      osc.type = types[i];
      osc.frequency.value = baseFreqs[i];
      osc.detune.value = i === 2 ? -7 : 0;
      const g = ctx.createGain();
      g.gain.value = i === 2 ? 0.1 : 0.3;
      osc.connect(g).connect(filter);
      osc.start();
      this.droneOscs.push(osc);
      this.droneGains.push(g);
    }
    // Ship air: filtered noise that never stops.
    const air = ctx.createBufferSource();
    air.buffer = this.noiseBuf;
    air.loop = true;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 240;
    airFilter.Q.value = 0.7;
    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0.045;
    air.connect(airFilter).connect(this.airGain).connect(this.musicBus);
    air.start();
    // Slow LFO for breathing motion.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 55;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
  }

  private applyMood(immediate: boolean): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const sets: Record<Mood, { freqs: [number, number, number]; air: number; music: number }> = {
      title: { freqs: [36.7, 55.0, 73.4], air: 0.05, music: 0.52 },
      cryo: { freqs: [41.2, 61.7, 92.5], air: 0.06, music: 0.46 },
      orchard: { freqs: [38.9, 58.3, 77.8], air: 0.045, music: 0.5 },
      boss: { freqs: [49.0, 73.4, 98.0], air: 0.035, music: 0.62 },
      ending: { freqs: [32.7, 49.0, 65.4], air: 0.04, music: 0.48 },
    };
    const s = sets[this.mood];
    const tc = immediate ? 0.01 : 1.6;
    this.droneOscs.forEach((o, i) => o.frequency.setTargetAtTime(s.freqs[i], t, tc * 0.6));
    this.airGain.gain.setTargetAtTime(s.air, t, tc);
    this.musicBus.gain.setTargetAtTime(s.music, t, tc);
    this.step = 0;
    this.nextNote = t + 0.08;
  }

  // ------------------------------------------------------------- scheduler

  private noteHz(semitonesFromA4: number): number {
    return 440 * Math.pow(2, semitonesFromA4 / 12);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const spb = 60 / BPM[this.mood] / 4;
    if (this.nextNote < ctx.currentTime - 0.3) this.nextNote = ctx.currentTime + 0.05;
    let guard = 0;
    while (this.nextNote < ctx.currentTime + 0.14 && guard++ < 8) {
      this.playStep(this.step, this.nextNote, spb);
      this.step = (this.step + 1) % 64;
      this.nextNote += spb;
    }
  }

  private playStep(step: number, t: number, spb: number): void {
    const m = this.mood;
    if (m === 'boss') {
      // Driving kick, distorted bass ostinato, metallic percussion.
      if (step % 4 === 0) this.kick(t, 0.95, 150, 44, 0.17);
      if (step % 8 === 4) this.snare(t, 0.45);
      if (step % 2 === 1) this.hihat(t, step % 4 === 3 ? 0.16 : 0.08);
      if (step % 32 === 30) this.snare(t, 0.32, true);
      const bassPattern = [0, 0, 3, 0, 7, 0, 3, 0, 0, 0, 10, 0, 7, 0, 5, 3];
      const off = bassPattern[step % 16];
      if (step % 2 === 0 || off > 0) {
        this.bass(t, this.noteHz(-31 + off), spb * (step % 2 === 0 ? 1.8 : 0.9), 0.24, 'sawtooth', 260 + (step % 4) * 90);
      }
      if (step % 16 === 0) {
        const root = step % 32 === 0 ? -31 : -28;
        this.stab(t, [root + 12, root + 19, root + 24], 0.09, 1.2);
      }
      if (step % 16 === 8 && this.mood === 'boss') this.stab(t + spb * 2, [-19, -12, -16], 0.05, 0.5);
    } else if (m === 'orchard') {
      // Heartbeat: two low thumps, then a long gap. Sparse, uneasy bells.
      if (step % 16 === 0) this.kick(t, 0.7, 88, 36, 0.22);
      if (step % 16 === 3) this.kick(t, 0.5, 70, 32, 0.18);
      if (step % 8 === 6) this.noise(t, 0.1, 0.06, 'bandpass', 900, 400, 2.2, 0.18);
      const bells = [12, -5, 3, 15, 10, 0];
      if (step % 8 === 0) this.bell(t, this.noteHz(bells[(step / 8) % bells.length]), 0.085, 1.6);
      if (step % 16 === 12) this.bass(t, this.noteHz(-31), spb * 3, 0.16, 'triangle', 180);
    } else if (m === 'cryo') {
      if (step % 8 === 0) this.bass(t, this.noteHz(-33), spb * 2.2, 0.2, 'triangle', 190);
      if (step % 8 === 3) this.bass(t, this.noteHz(-26), spb * 0.9, 0.1, 'sine', 260);
      if (step % 16 === 0) this.noise(t, 0.6, 0.05, 'bandpass', 3200, 1400, 3, 0.34);
      if (step % 8 === 5) this.bell(t, this.noteHz([10, 7, 14, 12][Math.floor(step / 8) % 4]), 0.05, 1.2);
      if (step % 16 === 14) this.kick(t, 0.35, 80, 40, 0.16);
    } else if (m === 'title') {
      if (step % 32 === 0) this.kick(t, 0.55, 64, 30, 0.3);
      const notes = [0, 7, 10, 3, 12, 7, -2, 5];
      if (step % 8 === 2) this.bell(t, this.noteHz(notes[Math.floor(step / 8) % notes.length]), 0.08, 2.4);
      if (step % 16 === 0) this.noise(t, 0.9, 0.04, 'bandpass', 700, 300, 1.4, 1.8);
    } else if (m === 'ending') {
      if (step % 16 === 0) this.kick(t, 0.35, 62, 34, 0.25);
      const chords = [
        [-21, -14, -9, -5],
        [-26, -19, -14, -10],
        [-23, -16, -11, -7],
        [-18, -11, -6, -2],
      ];
      if (step % 16 === 0) this.pad(t, chords[(step / 16) % chords.length], 2.6, 0.07);
      if (step % 8 === 4) this.bell(t, this.noteHz([3, 7, 10, 14][Math.floor(step / 8) % 4]), 0.055, 2.0);
    }
  }

  // ---------------------------------------------------------------- voices

  private kick(t: number, gain: number, f0: number, f1: number, dur: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.musicBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private snare(t: number, gain: number, reversed = false): void {
    this.noise(t, gain, 0.17, 'bandpass', reversed ? 4200 : 1800, 900, 0.8);
    if (!reversed) this.kick(t, gain * 0.5, 210, 90, 0.07);
  }

  private hihat(t: number, gain: number): void {
    this.noise(t, gain, 0.035, 'highpass', 7000, undefined, 0.8);
  }

  private bass(t: number, freq: number, dur: number, gain: number, type: OscillatorType, cutoff: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(90, cutoff * 0.35), t + dur);
    f.Q.value = 4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.musicBus);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private bell(t: number, freq: number, gain: number, dur: number): void {
    const ctx = this.ctx!;
    for (const [mult, g] of [
      [1, 1],
      [2.01, 0.3],
      [3.03, 0.12],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * mult;
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.exponentialRampToValueAtTime(gain * g, t + 0.01);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(gn).connect(this.musicBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  private stab(t: number, midi: number[], gain: number, dur: number): void {
    const ctx = this.ctx!;
    for (const n of midi) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = this.noteHz(n);
      o.detune.value = Math.random() * 14 - 7;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1400, t);
      f.frequency.exponentialRampToValueAtTime(260, t + dur);
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.exponentialRampToValueAtTime(gain, t + 0.015);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f).connect(gn).connect(this.musicBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  private pad(t: number, midi: number[], dur: number, gain: number): void {
    const ctx = this.ctx!;
    for (const n of midi) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = this.noteHz(n);
      o.detune.value = Math.random() * 10 - 5;
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.linearRampToValueAtTime(gain, t + dur * 0.35);
      gn.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(gn).connect(this.musicBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  // ------------------------------------------------------------------- SFX

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, gain: number, delay = 0, bus?: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, freq), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.04);
  }

  private noise(t: number, gain: number, dur: number, type: BiquadFilterType, freq: number, endFreq?: number, q = 1, delay = 0, bus?: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = Math.max(t, ctx.currentTime + delay);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, at);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), at + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(bus ?? this.sfxBus);
    src.start(at);
    src.stop(at + dur + 0.05);
  }

  private sfxNoise(gain: number, dur: number, type: BiquadFilterType, freq: number, endFreq?: number, q = 1, delay = 0): void {
    if (!this.ctx) return;
    this.noiseAt(this.ctx.currentTime + delay, gain, dur, type, freq, endFreq, q);
  }

  private noiseAt(t: number, gain: number, dur: number, type: BiquadFilterType, freq: number, endFreq?: number, q = 1): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t);
    src.stop(t + dur + 0.04);
  }

  shot(weapon: 'pistol' | 'rifle' | 'shotgun'): void {
    if (!this.ctx) return;
    if (weapon === 'pistol') {
      this.sfxNoise(0.55, 0.13, 'bandpass', 2100, 480, 0.8);
      this.tone(210, 60, 0.16, 'triangle', 0.5);
      this.sfxNoise(0.35, 0.035, 'highpass', 4200);
    } else if (weapon === 'rifle') {
      this.sfxNoise(0.42, 0.09, 'bandpass', 1500, 420, 0.9);
      this.tone(150, 50, 0.09, 'square', 0.24);
      this.sfxNoise(0.22, 0.025, 'highpass', 3200);
    } else {
      this.sfxNoise(0.85, 0.36, 'lowpass', 1900, 140, 0.7);
      this.tone(100, 34, 0.34, 'sine', 0.8);
      this.sfxNoise(0.45, 0.09, 'highpass', 2100);
      this.sfxNoise(0.3, 0.12, 'bandpass', 600, 200, 1.2, 0.05);
    }
  }

  empty(): void {
    this.tone(1300, 700, 0.035, 'square', 0.12);
    this.sfxNoise(0.16, 0.03, 'highpass', 3000);
  }

  reload(stage: 'out' | 'in'): void {
    if (!this.ctx) return;
    const base = stage === 'out' ? 0.05 : 0.75;
    this.sfxNoise(0.28, 0.045, 'bandpass', stage === 'out' ? 1700 : 2400, 800, 2.5, base);
    if (stage === 'in') {
      this.tone(420, 760, 0.06, 'square', 0.12, base + 0.2);
      this.sfxNoise(0.3, 0.05, 'bandpass', 1300, 500, 2, base + 0.3);
    }
  }

  hit(): void {
    this.tone(980, 560, 0.055, 'square', 0.11);
  }

  kill(): void {
    this.tone(260, 70, 0.28, 'sawtooth', 0.22);
    this.sfxNoise(0.3, 0.2, 'bandpass', 1200, 300, 1.2);
  }

  hurt(): void {
    this.tone(82, 46, 0.26, 'sine', 0.65);
    this.sfxNoise(0.42, 0.2, 'lowpass', 520, 180, 0.8);
  }

  pickup(): void {
    this.tone(520, 660, 0.09, 'sine', 0.2);
    this.tone(780, 1040, 0.14, 'sine', 0.16, 0.07);
  }

  heal(): void {
    this.tone(330, 520, 0.22, 'sine', 0.22);
    this.tone(520, 780, 0.3, 'sine', 0.14, 0.12);
  }

  orb(): void {
    this.tone(680, 250, 0.34, 'sine', 0.2);
    this.tone(340, 120, 0.3, 'sawtooth', 0.06);
  }

  orbHit(): void {
    this.sfxNoise(0.4, 0.2, 'bandpass', 900, 260, 1.2);
    this.tone(180, 60, 0.22, 'triangle', 0.3);
  }

  explode(): void {
    this.sfxNoise(0.95, 0.7, 'lowpass', 2200, 110, 0.8);
    this.tone(68, 28, 0.65, 'sine', 0.85);
    this.sfxNoise(0.35, 0.45, 'bandpass', 500, 180, 1.4, 0.09);
  }

  roar(): void {
    if (!this.ctx) return;
    this.tone(95, 48, 1.4, 'sawtooth', 0.34);
    this.tone(142, 61, 1.2, 'square', 0.14, 0.05);
    this.tone(210, 84, 0.9, 'sawtooth', 0.09, 0.12);
    this.sfxNoise(0.55, 1.2, 'bandpass', 520, 180, 1.6);
    this.sfxNoise(0.22, 0.4, 'highpass', 2600, undefined, 1, 0.1);
  }

  growl(): void {
    this.tone(160, 85, 0.42, 'sawtooth', 0.12);
    this.sfxNoise(0.25, 0.36, 'bandpass', 520, 240, 2.5);
  }

  telegraph(): void {
    this.tone(140, 520, 0.55, 'sawtooth', 0.13);
    this.tone(280, 1040, 0.5, 'sine', 0.06, 0.04);
  }

  interact(): void {
    this.tone(440, 660, 0.08, 'sine', 0.18);
    this.tone(880, 1320, 0.1, 'sine', 0.09, 0.06);
  }

  ui(): void {
    this.tone(600, 900, 0.06, 'sine', 0.14);
  }

  whisper(): void {
    if (!this.ctx) return;
    this.sfxNoise(0.2, 0.8, 'bandpass', 1400, 500, 4);
    this.sfxNoise(0.14, 0.6, 'bandpass', 2400, 900, 5, 0.28);
  }

  death(): void {
    this.tone(150, 36, 1.3, 'sawtooth', 0.3);
    this.sfxNoise(0.55, 0.9, 'lowpass', 800, 80, 0.8);
    this.tone(60, 30, 1.5, 'sine', 0.7, 0.08);
  }

  heartbeat(): void {
    this.tone(62, 40, 0.16, 'sine', 0.5);
    this.tone(54, 36, 0.2, 'sine', 0.38, 0.18);
  }
}
