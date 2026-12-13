// Pure Web Audio API engine — zero external CDNs or audio files

interface AmbienceNodes {
  rainSource: AudioBufferSourceNode;
  rainGain: GainNode;
  vinylSource: AudioBufferSourceNode;
  vinylGain: GainNode;
  hearthSource: AudioBufferSourceNode;
  hearthGain: GainNode;
}

// Warm lo-fi jazz 7th-chord progression: Fmaj7 -> Em7 -> Dm9 -> Cmaj7
const COZY_CHORD_PROGRESSION: number[][] = [
  [174.61, 220.0, 261.63, 329.63], // Fmaj7 (F3, A3, C4, E4)
  [164.81, 196.0, 246.94, 293.66], // Em7   (E3, G3, B3, D4)
  [146.83, 220.0, 261.63, 329.63, 392.0], // Dm9 (D3, A3, C4, E4, G4)
  [130.81, 196.0, 246.94, 329.63], // Cmaj7 (C3, G3, B3, E4)
];

class CozyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambience: AmbienceNodes | null = null;

  private loopGain: GainNode | null = null;
  private loopTimer: number | null = null;
  private loopStep = 0;
  private isLoopActive = false;
  private loopVolume = 0.35;

  private rainLevel = 0;
  private vinylLevel = 0;
  private hearthLevel = 0;

  private ensureContext(): { ctx: AudioContext; master: GainNode } {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, master: this.masterGain! };
  }

  public createNoiseBuffer(ctx: AudioContext, seconds = 4, pink = true): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (!pink) {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    // Paul Kellet's refined pink noise approximation
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private createVinylCrackleBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    let last = 0;
    for (let i = 0; i < length; i++) {
      const dust = (Math.random() * 2 - 1) * 0.035;
      let pop = 0;
      if (Math.random() < 0.0014) {
        pop = (Math.random() * 2 - 1) * (0.45 + Math.random() * 0.4);
      }
      last = last * 0.72 + (dust + pop) * 0.28;
      data[i] = Math.max(-1, Math.min(1, last + pop * 0.65));
    }
    return buffer;
  }

  private ensureAmbienceNodes(): AmbienceNodes {
    const { ctx, master } = this.ensureContext();
    if (this.ambience) return this.ambience;

    const pinkBuffer = this.createNoiseBuffer(ctx, 5, true);
    const vinylBuffer = this.createVinylCrackleBuffer(ctx, 5);

    // 1. Rain: band-passed pink noise (~1100Hz)
    const rainSource = ctx.createBufferSource();
    rainSource.buffer = pinkBuffer;
    rainSource.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1100;
    rainFilter.Q.value = 0.75;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSource.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSource.start();

    // 2. Vinyl: high-passed crackle buffer with random pops (~1600Hz)
    const vinylSource = ctx.createBufferSource();
    vinylSource.buffer = vinylBuffer;
    vinylSource.loop = true;
    const vinylFilter = ctx.createBiquadFilter();
    vinylFilter.type = 'highpass';
    vinylFilter.frequency.value = 1600;
    vinylFilter.Q.value = 0.7;
    const vinylGain = ctx.createGain();
    vinylGain.gain.value = 0;
    vinylSource.connect(vinylFilter);
    vinylFilter.connect(vinylGain);
    vinylGain.connect(master);
    vinylSource.start();

    // 3. Hearth: low-passed pink noise (~280Hz)
    const hearthSource = ctx.createBufferSource();
    hearthSource.buffer = pinkBuffer;
    hearthSource.loop = true;
    const hearthFilter = ctx.createBiquadFilter();
    hearthFilter.type = 'lowpass';
    hearthFilter.frequency.value = 280;
    hearthFilter.Q.value = 0.9;
    const hearthGain = ctx.createGain();
    hearthGain.gain.value = 0;
    hearthSource.connect(hearthFilter);
    hearthFilter.connect(hearthGain);
    hearthGain.connect(master);
    hearthSource.start();

    this.ambience = {
      rainSource,
      rainGain,
      vinylSource,
      vinylGain,
      hearthSource,
      hearthGain,
    };
    return this.ambience;
  }

  public setAmbienceLevels(rain: number, vinyl: number, hearth: number): void {
    this.rainLevel = Math.max(0, Math.min(1, rain));
    this.vinylLevel = Math.max(0, Math.min(1, vinyl));
    this.hearthLevel = Math.max(0, Math.min(1, hearth));

    const hasSound = this.rainLevel > 0.005 || this.vinylLevel > 0.005 || this.hearthLevel > 0.005;
    if (!hasSound && !this.ambience) return;

    const nodes = this.ensureAmbienceNodes();
    const now = this.ctx!.currentTime;
    const ramp = 0.18;

    nodes.rainGain.gain.setTargetAtTime(this.rainLevel * 0.42, now, ramp);
    nodes.vinylGain.gain.setTargetAtTime(this.vinylLevel * 0.38, now, ramp);
    nodes.hearthGain.gain.setTargetAtTime(this.hearthLevel * 0.55, now, ramp);
  }

  private playChordStep(): void {
    if (!this.isLoopActive || !this.ctx || !this.loopGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const freqs = COZY_CHORD_PROGRESSION[this.loopStep % COZY_CHORD_PROGRESSION.length];
    this.loopStep += 1;

    const durationSec = 2.7;

    freqs.forEach((freq, idx) => {
      const noteStart = now + idx * 0.045; // Gentle strum stagger
      const triOsc = ctx.createOscillator();
      const sineOsc = ctx.createOscillator();
      const noteFilter = ctx.createBiquadFilter();
      const noteEnv = ctx.createGain();

      triOsc.type = 'triangle';
      triOsc.frequency.setValueAtTime(freq, noteStart);

      sineOsc.type = 'sine';
      sineOsc.frequency.setValueAtTime(freq * 2, noteStart); // Soft octave shimmer

      noteFilter.type = 'lowpass';
      noteFilter.frequency.setValueAtTime(920, noteStart);

      const peak = 0.095 / Math.sqrt(freqs.length);
      noteEnv.gain.setValueAtTime(0.0001, noteStart);
      noteEnv.gain.linearRampToValueAtTime(peak, noteStart + 0.16);
      noteEnv.gain.exponentialRampToValueAtTime(peak * 0.55, noteStart + 1.4);
      noteEnv.gain.exponentialRampToValueAtTime(0.0001, noteStart + durationSec);

      const shimmerGain = ctx.createGain();
      shimmerGain.gain.value = 0.18;

      triOsc.connect(noteFilter);
      sineOsc.connect(shimmerGain);
      shimmerGain.connect(noteFilter);
      noteFilter.connect(noteEnv);
      noteEnv.connect(this.loopGain!);

      triOsc.start(noteStart);
      sineOsc.start(noteStart);
      triOsc.stop(noteStart + durationSec + 0.08);
      sineOsc.stop(noteStart + durationSec + 0.08);
    });
  }

  public startCozyLoop(volume = 0.35): void {
    this.loopVolume = Math.max(0, Math.min(1, volume));
    const { ctx, master } = this.ensureContext();

    if (!this.loopGain) {
      this.loopGain = ctx.createGain();
      this.loopGain.gain.value = 0;
      this.loopGain.connect(master);
    }

    const now = ctx.currentTime;
    this.loopGain.gain.setTargetAtTime(this.loopVolume, now, 0.22);

    if (this.isLoopActive) return;
    this.isLoopActive = true;
    this.playChordStep();
    this.loopTimer = window.setInterval(() => {
      this.playChordStep();
    }, 2800);
  }

  public setCozyLoopVolume(volume: number): void {
    this.loopVolume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.loopGain) {
      this.loopGain.gain.setTargetAtTime(this.loopVolume, this.ctx.currentTime, 0.15);
    }
  }

  public stopCozyLoop(): void {
    this.isLoopActive = false;
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.ctx && this.loopGain) {
      this.loopGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.18);
    }
  }

  public isCozyLoopRunning(): boolean {
    return this.isLoopActive;
  }
}

export const cozyAudioEngine = new CozyAudioEngine();
