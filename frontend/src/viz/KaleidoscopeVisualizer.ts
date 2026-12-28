/* Mandala Pulse — 8-fold kaleidoscopic sacred geometry driven by the spectrum.
 * Mirrored crystalline petals, radial harmonic spokes, and a blooming waveform
 * rosette spin slowly around the centre and open with bass and mid swells.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { TAU, clamp } from './util.ts';

const SECTORS = 8;
const BAND_COUNT = 32;
const WAVE_POINTS = 64;

export class KaleidoscopeVisualizer extends WaveScene {
  private readonly colours = new Uint32Array(BAND_COUNT);
  private readonly smooth = new Float32Array(BAND_COUNT);
  private radius = 180;
  private rot = 0;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: BAND_COUNT,
      wavePoints: WAVE_POINTS,
      bloom: 0.52,
      bandHeight: 0.44,
    });
    const ramp = rampByName(options.ramp ?? 'SPECTRUM');
    for (let i = 0; i < BAND_COUNT; i++) {
      this.colours[i] = ramp.hex(i / (BAND_COUNT - 1));
    }
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected onResize() {
    this.radius = Math.max(20, Math.min(this.W, this.H) * 0.44);
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const follow = 1 - Math.exp(-dt / 0.065);
    for (let i = 0; i < BAND_COUNT; i++) {
      this.smooth[i] += ((frame.bands[i] ?? 0) - this.smooth[i]) * follow;
    }

    const bass = frame.bass;
    const mid = frame.mid;
    const treble = frame.treble;
    const energy = clamp(frame.rms * 1.45 + bass * 0.5 + this.beatPulse * 0.3, 0.05, 1.4);
    this.rot += dt * (0.14 + mid * 0.35 + this.beatPulse * 0.16);
    const pad = 3;
    const R = this.radius;

    // 1) Outer mirrored petal tiers (3 concentric crystalline layers).
    for (let tier = 0; tier < 3; tier++) {
      const tierFrac = (tier + 1) / 3;
      const tierBand = this.smooth[Math.floor(tierFrac * (BAND_COUNT - 1))];
      const innerR = R * (0.12 + tier * 0.18) * (0.9 + bass * 0.12);
      const tipR = R * (0.34 + tier * 0.22 + tierBand * 0.14 + this.beatPulse * 0.03);
      const spread = (TAU / SECTORS) * (0.36 - tier * 0.05 + tierBand * 0.12);
      const baseRot = this.rot * (tier % 2 === 0 ? 1 : -0.75) + tier * (TAU / (SECTORS * 2));
      const col = this.colours[Math.floor(tierFrac * (BAND_COUNT - 1))];

      for (let s = 0; s < SECTORS; s++) {
        const a = baseRot + (s / SECTORS) * TAU;
        const midR = (innerR + tipR) * 0.58;
        const p0x = clamp(this.cx + Math.cos(a) * innerR, pad, this.W - pad);
        const p0y = clamp(this.cy + Math.sin(a) * innerR, pad, this.H - pad);
        const p1x = clamp(this.cx + Math.cos(a - spread) * midR, pad, this.W - pad);
        const p1y = clamp(this.cy + Math.sin(a - spread) * midR, pad, this.H - pad);
        const p2x = clamp(this.cx + Math.cos(a) * tipR, pad, this.W - pad);
        const p2y = clamp(this.cy + Math.sin(a) * tipR, pad, this.H - pad);
        const p3x = clamp(this.cx + Math.cos(a + spread) * midR, pad, this.W - pad);
        const p3y = clamp(this.cy + Math.sin(a + spread) * midR, pad, this.H - pad);

        g.moveTo(p0x, p0y).lineTo(p1x, p1y).lineTo(p2x, p2y).lineTo(p3x, p3y).closePath();
      }
      g.fill({ color: col, alpha: 0.09 + tierBand * 0.16 });
      g.stroke({ color: col, alpha: 0.45 + tierBand * 0.45, width: 1.0 + (2 - tier) * 0.35, join: 'round' });
    }

    // 2) Mirrored spectral ribbons woven inside every sector.
    const sectorSpan = TAU / SECTORS;
    for (let s = 0; s < SECTORS; s++) {
      const sectorAngle = this.rot + s * sectorSpan;
      const col = this.colours[Math.floor((s / SECTORS) * (BAND_COUNT - 1))];
      for (const mirror of [-1, 1]) {
        for (let i = 0; i < 16; i++) {
          const u = i / 15;
          const b = this.smooth[i * 2];
          const w = frame.waveRms[i * 4] ?? 0;
          const a = sectorAngle + mirror * u * sectorSpan * 0.48;
          const r = R * (0.20 + u * 0.56 + b * 0.16 + w * 0.08);
          const x = clamp(this.cx + Math.cos(a) * r, pad, this.W - pad);
          const y = clamp(this.cy + Math.sin(a) * r, pad, this.H - pad);
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
      }
      g.stroke({
        color: col,
        alpha: clamp(0.4 + energy * 0.42, 0.3, 0.92),
        width: 1.15 + mid * 0.9,
        join: 'round',
      });
    }

    // 3) Continuous blooming waveform rosette around the mandala perimeter.
    const haloSteps = SECTORS * 12;
    for (let i = 0; i <= haloSteps; i++) {
      const idx = i % haloSteps;
      const a = -this.rot * 0.6 + (idx / haloSteps) * TAU;
      const fold = Math.abs(((idx % 12) / 6) - 1); // symmetric fold inside each sector
      const bIdx = Math.min(BAND_COUNT - 1, Math.floor(fold * (BAND_COUNT - 1)));
      const wIdx = Math.min(WAVE_POINTS - 1, Math.floor(fold * (WAVE_POINTS - 1)));
      const r = R * (0.64 + this.smooth[bIdx] * 0.24 + (frame.waveRms[wIdx] ?? 0) * 0.12);
      const x = clamp(this.cx + Math.cos(a) * r, pad, this.W - pad);
      const y = clamp(this.cy + Math.sin(a) * r, pad, this.H - pad);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke({
      color: this.colours[BAND_COUNT - 1],
      alpha: 0.48 + treble * 0.44,
      width: 1.25 + treble * 0.8,
      join: 'round',
    });

    // 4) Central jewel core + radial starlight vertices.
    const coreR = R * (0.07 + bass * 0.065 + this.beatPulse * 0.025);
    g.circle(this.cx, this.cy, coreR)
      .fill({ color: this.colours[0], alpha: 0.32 + bass * 0.42 })
      .stroke({ color: this.colours[Math.floor(BAND_COUNT * 0.5)], alpha: 0.8, width: 1.2 });

    for (let s = 0; s < SECTORS; s++) {
      const a = this.rot + (s / SECTORS) * TAU;
      const tip = R * (0.78 + this.smooth[s * 4] * 0.18);
      const x = clamp(this.cx + Math.cos(a) * tip, pad + 3, this.W - pad - 3);
      const y = clamp(this.cy + Math.sin(a) * tip, pad + 3, this.H - pad - 3);
      g.circle(x, y, 1.5 + this.smooth[s * 4] * 2.5);
    }
    g.fill({ color: this.colours[BAND_COUNT - 2], alpha: 0.72 + treble * 0.25 });
  }
}
