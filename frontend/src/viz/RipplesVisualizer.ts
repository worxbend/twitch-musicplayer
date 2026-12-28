/* Sonic Ripples — cymatic standing waves and beat-triggered radial shockwaves.
 * Standing harmonic rings oscillate around the centre with Chladni petal modes
 * sculpted by the live spectrum, while expanding transient rings radiate outward.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { TAU, clamp } from './util.ts';

const BAND_COUNT = 48;
const RING_VERTS = 84;
const STANDING_RINGS = 6;
const PULSE_POOL = 10;

export class RipplesVisualizer extends WaveScene {
  private readonly colours = new Uint32Array(BAND_COUNT);
  private readonly pulseAge = new Float32Array(PULSE_POOL);
  private readonly pulseStrength = new Float32Array(PULSE_POOL);
  private readonly pulseColour = new Uint32Array(PULSE_POOL);
  private readonly pulseMode = new Uint8Array(PULSE_POOL);
  private readonly bandSmooth = new Float32Array(BAND_COUNT);
  private nextPulse = 0;
  private spawnClock = 0;
  private maxRadius = 200;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: BAND_COUNT,
      wavePoints: RING_VERTS,
      bloom: 0.50,
      bandHeight: 0.44,
    });
    const ramp = rampByName(options.ramp ?? 'AURORA');
    for (let i = 0; i < BAND_COUNT; i++) {
      this.colours[i] = ramp.hex(i / (BAND_COUNT - 1));
    }
    // Pre-seed deterministic ripples so the first rendered frame is complete.
    for (let i = 0; i < PULSE_POOL; i++) {
      this.pulseAge[i] = i / PULSE_POOL;
      this.pulseStrength[i] = 0.45 + (i % 3) * 0.18;
      this.pulseColour[i] = this.colours[Math.floor((i / PULSE_POOL) * (BAND_COUNT - 1))];
      this.pulseMode[i] = 3 + (i % 5);
    }
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected onResize() {
    this.maxRadius = Math.max(20, Math.min(this.W, this.H) * 0.45);
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const follow = 1 - Math.exp(-dt / 0.065);
    let dominantBand = 0;
    let dominantVal = -1;
    for (let i = 0; i < BAND_COUNT; i++) {
      const v = frame.bands[i] ?? 0;
      this.bandSmooth[i] += (v - this.bandSmooth[i]) * follow;
      if (this.bandSmooth[i] > dominantVal) {
        dominantVal = this.bandSmooth[i];
        dominantBand = i;
      }
    }

    const bass = frame.bass;
    const mid = frame.mid;
    const treble = frame.treble;
    const energy = clamp(frame.rms * 1.5 + bass * 0.5 + this.beatPulse * 0.3, 0.05, 1.4);
    const pad = 3;
    const aspectX = clamp(this.W / Math.max(1, this.H) * 0.72, 0.85, 1.45);
    const maxRx = Math.min(this.W * 0.46, this.maxRadius * aspectX);
    const maxRy = Math.min(this.H * 0.45, this.maxRadius);

    // Spawn new ripples on beats or steady harmonic intervals.
    this.spawnClock += dt;
    if (frame.beat || this.spawnClock >= 0.42) {
      this.spawnClock = 0;
      const slot = this.nextPulse;
      this.nextPulse = (this.nextPulse + 1) % PULSE_POOL;
      this.pulseAge[slot] = 0.02;
      this.pulseStrength[slot] = clamp(0.35 + frame.beatStrength * 0.55 + energy * 0.35, 0.3, 1.2);
      this.pulseColour[slot] = this.colours[dominantBand];
      this.pulseMode[slot] = 3 + (dominantBand % 6);
    }

    // Advance and draw expanding shockwave ripples.
    const speed = 0.24 + energy * 0.28;
    for (let p = 0; p < PULSE_POOL; p++) {
      this.pulseAge[p] = (this.pulseAge[p] + dt * speed) % 1;
      const age = this.pulseAge[p];
      const fade = Math.sin(age * Math.PI);
      if (fade <= 0.02) continue;

      const rx = maxRx * (0.08 + age * 0.86);
      const ry = maxRy * (0.08 + age * 0.86);
      const mode = this.pulseMode[p];
      const str = this.pulseStrength[p];
      const wobbleAmp = (0.03 + energy * 0.09 * str) * (1 - age * 0.35);

      for (let i = 0; i <= RING_VERTS; i++) {
        const u = (i % RING_VERTS) / RING_VERTS;
        const a = u * TAU;
        const wave = frame.waveRms[i % RING_VERTS] ?? 0;
        const petal = Math.cos(a * mode + this.time * 0.75 + p) * wobbleAmp;
        const rMod = 1 + petal + wave * 0.08 * str;
        const x = clamp(this.cx + Math.cos(a) * rx * rMod, pad, this.W - pad);
        const y = clamp(this.cy + Math.sin(a) * ry * rMod, pad, this.H - pad);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke({
        color: this.pulseColour[p],
        alpha: clamp(fade * (0.28 + energy * 0.45), 0.08, 0.82),
        width: 0.8 + (1 - age) * 1.8 + this.beatPulse * 0.3,
        join: 'round',
      });
    }

    // Standing cymatic interference rings continuously modulated by spectrum bands.
    for (let r = 0; r < STANDING_RINGS; r++) {
      const frac = (r + 1) / (STANDING_RINGS + 0.6);
      const rx = maxRx * frac * (0.9 + bass * 0.08);
      const ry = maxRy * frac * (0.9 + bass * 0.08);
      const bandIdx = Math.floor((r / (STANDING_RINGS - 1)) * (BAND_COUNT - 1));
      const band = this.bandSmooth[bandIdx];
      const mode = 4 + r * 2;
      const rot = this.time * (r % 2 === 0 ? 0.25 : -0.21) + r * 0.7;

      for (let i = 0; i <= RING_VERTS; i++) {
        const idx = i % RING_VERTS;
        const a = (idx / RING_VERTS) * TAU;
        const localBand = this.bandSmooth[Math.floor((idx / RING_VERTS) * BAND_COUNT) % BAND_COUNT];
        const wave = frame.waveRms[idx] ?? 0;
        const cymatic = Math.cos(a * mode + rot) * (0.03 + band * 0.12 + mid * 0.05);
        const mod = 1 + cymatic + localBand * 0.075 + wave * 0.06;
        const x = clamp(this.cx + Math.cos(a) * rx * mod, pad, this.W - pad);
        const y = clamp(this.cy + Math.sin(a) * ry * mod, pad, this.H - pad);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      if (r === 0) {
        g.fill({ color: this.colours[0], alpha: 0.14 + bass * 0.22 });
      }
      g.stroke({
        color: this.colours[bandIdx],
        alpha: clamp(0.36 + band * 0.54, 0.28, 0.94),
        width: 1.0 + band * 1.65,
        join: 'round',
      });
    }

    // Resonant nodal sparks mark standing-wave antinodes.
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU + this.time * 0.18;
      const b = this.bandSmooth[(i * 2) % BAND_COUNT];
      const dist = 0.25 + b * 0.62;
      const x = clamp(this.cx + Math.cos(a) * maxRx * dist, pad + 3, this.W - pad - 3);
      const y = clamp(this.cy + Math.sin(a) * maxRy * dist, pad + 3, this.H - pad - 3);
      g.circle(x, y, 1.2 + b * 2.4);
    }
    g.fill({ color: this.colours[BAND_COUNT - 1], alpha: 0.5 + treble * 0.42 });
  }
}
