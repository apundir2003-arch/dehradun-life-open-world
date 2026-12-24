/**
 * Step 21: Procedural Web Audio Engine (100% license-free synthesized cues; zero external audio asset risk).
 * - Respects browser user-gesture activation rules.
 * - Independent Master, SFX, and Ambient volume controls + Mute toggle.
 * - Enforces a strict simultaneous voice budget (<= 6 active voices) to prevent distortion or mobile CPU spikes.
 * - Location-aware subtle ambient pulses (city/market murmur, Himalayan ridge wind, river rush, rain patter, birds/owls)
 *   spaced out cleanly to avoid repetitive audio fatigue.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private masterVolume = 0.8;
  private sfxVolume = 0.85;
  private ambientVolume = 0.6;
  private activeVoices = 0;
  private readonly maxVoices = 6;

  private stepCooldown = 0;
  private wildlifeCooldown = 8;
  private locationAmbientCooldown = 5;
  private rainCooldown = 1.6;
  private noiseBuffer: AudioBuffer | null = null;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVolumes(partial: { master?: number; sfx?: number; ambient?: number }) {
    if (typeof partial.master === 'number') {
      this.masterVolume = Math.max(0, Math.min(1, partial.master));
    }
    if (typeof partial.sfx === 'number') {
      this.sfxVolume = Math.max(0, Math.min(1, partial.sfx));
    }
    if (typeof partial.ambient === 'number') {
      this.ambientVolume = Math.max(0, Math.min(1, partial.ambient));
    }
  }

  getVolumes() {
    return {
      muted: this.muted,
      masterVolume: this.masterVolume,
      sfxVolume: this.sfxVolume,
      ambientVolume: this.ambientVolume,
    };
  }

  private getEffectiveSfxGain(): number {
    if (this.muted) return 0;
    return this.masterVolume * this.sfxVolume;
  }

  private getEffectiveAmbientGain(): number {
    if (this.muted) return 0;
    return this.masterVolume * this.ambientVolume;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.masterVolume <= 0.005) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private acquireVoice(durationSec: number): boolean {
    if (this.activeVoices >= this.maxVoices) return false;
    this.activeVoices++;
    window.setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, Math.ceil(durationSec * 1000) + 40);
    return true;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  playStartChime() {
    const g = this.getEffectiveSfxGain();
    if (g <= 0.005) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      if (!this.acquireVoice(0.42)) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.08 * g, now + idx * 0.08 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.38);
    });
  }

  playJump() {
    const g = this.getEffectiveSfxGain();
    if (g <= 0.005 || !this.acquireVoice(0.18)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.14);
    gain.gain.setValueAtTime(0.085 * g, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playPickupChime() {
    const g = this.getEffectiveSfxGain();
    if (g <= 0.005) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((f, i) => {
      if (!this.acquireVoice(0.24)) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.055);
      gain.gain.setValueAtTime(0.06 * g, now + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.055 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.2);
    });
  }

  playPurchaseChime() {
    const g = this.getEffectiveSfxGain();
    if (g <= 0.005) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [587.33, 880];
    freqs.forEach((f, i) => {
      if (!this.acquireVoice(0.32)) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.09);
      gain.gain.setValueAtTime(0.075 * g, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.28);
    });
  }

  playDoorSlide() {
    const g = this.getEffectiveSfxGain();
    if (g <= 0.005 || !this.acquireVoice(0.25)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.04 * g, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.24);
  }

  playPoliceSirenPulse() {
    const g = this.getEffectiveSfxGain();
    if (g <= 0.005 || !this.acquireVoice(0.65)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.linearRampToValueAtTime(940, now + 0.28);
    osc.frequency.linearRampToValueAtTime(620, now + 0.56);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045 * g, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  playVehicleHorn(isTwoWheeler = false) {
    const g = this.getEffectiveSfxGain();
    if (g <= 0.005) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const tones = isTwoWheeler ? [520] : [415, 515];
    tones.forEach((freq) => {
      if (!this.acquireVoice(0.36)) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime((isTwoWheeler ? 0.05 : 0.042) * g, now + 0.02);
      gain.gain.setValueAtTime((isTwoWheeler ? 0.05 : 0.042) * g, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.34);
    });
  }

  /**
   * Subtle, non-continuous procedural ambient bird chirp / owl hoot (respects Ambient volume slider).
   */
  tickAmbientNature(dt: number, isNight: boolean, nearWildlife: boolean) {
    const g = this.getEffectiveAmbientGain();
    if (!nearWildlife || g <= 0.005) return;
    this.wildlifeCooldown -= dt;
    if (this.wildlifeCooldown > 0) return;
    this.wildlifeCooldown = 14 + Math.random() * 18;
    if (!this.acquireVoice(0.4)) return;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    if (isNight) {
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(290, now + 0.32);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.026 * g, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    } else {
      osc.frequency.setValueAtTime(1650 + Math.random() * 450, now);
      osc.frequency.exponentialRampToValueAtTime(2450, now + 0.09);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.022 * g, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    }
  }

  /**
   * Location-appropriate filtered noise ambient swell (river rush in Rishikesh, mountain wind in Mussoorie,
   * gentle rain patter during rain weather, or soft city hum in Dehradun). Non-continuous to prevent fatigue.
   */
  tickLocationAmbient(
    dt: number,
    regionId: string,
    elevationASL: number,
    isRaining: boolean,
    isIndoors: boolean
  ) {
    const g = this.getEffectiveAmbientGain();
    if (g <= 0.005 || isIndoors) return;

    if (isRaining) {
      this.rainCooldown -= dt;
      if (this.rainCooldown <= 0 && this.acquireVoice(1.25)) {
        this.rainCooldown = 1.15;
        const ctx = this.ensureContext();
        if (ctx) {
          const now = ctx.currentTime;
          const src = ctx.createBufferSource();
          src.buffer = this.getNoiseBuffer(ctx);
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(2400, now);
          filter.Q.setValueAtTime(0.7, now);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(0.024 * g, now + 0.35);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
          src.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          src.start(now);
          src.stop(now + 1.22);
        }
      }
    }

    this.locationAmbientCooldown -= dt;
    if (this.locationAmbientCooldown > 0) return;
    this.locationAmbientCooldown = 7 + Math.random() * 6;
    if (!this.acquireVoice(1.3)) return;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';

    let peakGain = 0.015 * g;
    if (elevationASL >= 1200 || regionId === 'mussoorie') {
      // Mountain hill breeze
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.linearRampToValueAtTime(760, now + 0.65);
      filter.Q.setValueAtTime(1.8, now);
      peakGain = 0.022 * g;
    } else if (regionId === 'rishikesh' || regionId === 'doiwala') {
      // Soft Ganga / Song river rush
      filter.frequency.setValueAtTime(1100, now);
      filter.Q.setValueAtTime(0.9, now);
      peakGain = 0.02 * g;
    } else {
      // Subtle valley city/market air hum
      filter.frequency.setValueAtTime(260, now);
      filter.Q.setValueAtTime(1.2, now);
      peakGain = 0.014 * g;
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 1.28);
  }

  tickFootstep(dt: number, isMoving: boolean, isGrounded: boolean, isRunning: boolean) {
    if (!isMoving || !isGrounded) {
      this.stepCooldown = 0;
      return;
    }
    this.stepCooldown -= dt;
    if (this.stepCooldown <= 0) {
      this.playStep(isRunning);
      this.stepCooldown = isRunning ? 0.27 : 0.42;
    }
  }

  private playStep(isRunning: boolean) {
    const g = this.getEffectiveSfxGain();
    if (g <= 0.005 || !this.acquireVoice(0.09)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isRunning ? 125 : 95, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.06);
    gain.gain.setValueAtTime((isRunning ? 0.07 : 0.045) * g, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
