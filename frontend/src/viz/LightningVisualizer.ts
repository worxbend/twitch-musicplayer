/* Tesla Arcs — high-voltage plasma discharges shaped directly by the song wave.
 * Multiple electrical conduits leap between orbiting magnetic poles, carrying
 * the live time-domain waveform and branching into sharp corona forks on peaks.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { TAU, clamp } from './util.ts';

const ARCS = 5;
const SEGMENTS = 56;
const BAND_COUNT = 48;

export class LightningVisualizer extends WaveScene {
  private readonly colours = new Uint32Array(ARCS);
  private readonly hotColours = new Uint32Array(ARCS);
  private readonly px = new Float32Array(SEGMENTS);
  private readonly py = new Float32Array(SEGMENTS);
  private readonly poleX = new Float32Array(ARCS + 1);
  private readonly poleY = new Float32Array(ARCS + 1);
  private flicker = 0;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: BAND_COUNT,
      wavePoints: SEGMENTS,
      bloom: 0.62,
      bandHeight: 0.42,
    });
    const ramp = rampByName(options.ramp ?? 'NEON');
    for (let i = 0; i < ARCS; i++) {
      const t = i / (ARCS - 1);
      this.colours[i] = ramp.hex(t);
      const [r, g, b] = ramp.sample(t);
      // Mix toward warm ivory/white for the bright plasma filament core.
      this.hotColours[i] =
        (Math.round(r * 0.45 + 245 * 0.55) << 16)
        | (Math.round(g * 0.45 + 248 * 0.55) << 8)
        | Math.round(b * 0.45 + 252 * 0.55);
    }
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const bass = frame.bass;
    const mid = frame.mid;
    const treble = frame.treble;
    const energy = clamp(frame.rms * 1.5 + bass * 0.5 + this.beatPulse * 0.35, 0.06, 1.5);
    this.flicker += dt * (12 + energy * 22);
    const snap = Math.floor(this.flicker);

    const pad = 8;
    const spanX = Math.max(16, this.W - this.marginX * 1.6);
    const spanY = Math.max(16, this.H * 0.36);

    // Arrange orbiting electrodes across the stage.
    const poleCount = ARCS + 1;
    for (let i = 0; i < poleCount; i++) {
      const u = i / (poleCount - 1);
      const angle = this.time * (0.45 + i * 0.09) + i * 1.45;
      const baseX = this.cx + (u - 0.5) * spanX * 0.92;
      const baseY = this.cy + Math.sin(angle) * spanY * (0.35 + (i % 2) * 0.25);
      const jitterX = Math.cos(angle * 1.3) * spanX * 0.045 * (0.4 + bass);
      const jitterY = Math.sin(angle * 0.9 + bass * 2) * spanY * 0.14;
      this.poleX[i] = clamp(baseX + jitterX, pad + 10, this.W - pad - 10);
      this.poleY[i] = clamp(baseY + jitterY, pad + 10, this.H - pad - 10);
    }

    const td = frame.timeDomain;
    const maxDisp = Math.min(this.W, this.H) * (0.09 + energy * 0.14);

    // Draw chained plasma bolts + a grand outer bridge arc.
    for (let arc = 0; arc < ARCS; arc++) {
      const x0 = this.poleX[arc];
      const y0 = this.poleY[arc];
      const x1 = arc === ARCS - 1 ? this.poleX[0] : this.poleX[arc + 1];
      const y1 = arc === ARCS - 1 ? this.poleY[0] : this.poleY[arc + 1];

      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      const bandBase = Math.floor((arc / ARCS) * (BAND_COUNT - 1));
      const arcBand = frame.bands[bandBase] ?? 0;

      for (let i = 0; i < SEGMENTS; i++) {
        const u = i / (SEGMENTS - 1);
        const env = Math.sin(u * Math.PI);
        const tdIdx = Math.floor(((u + arc * 0.17) % 1) * Math.max(1, td.length - 1));
        const waveSample = td[tdIdx] ?? 0;
        const waveRms = frame.waveRms[i] ?? 0;

        // Deterministic multi-octave fractal jaggedness coupled to live audio.
        const jag =
          Math.sin(u * 19 + snap * 1.7 + arc * 3.1) * 0.45
          + Math.sin(u * 43 - snap * 2.9 + arc * 5.7) * 0.35
          + Math.sin(u * 89 + snap * 4.3 + arc * 2.3) * 0.20;
        const offset =
          (waveSample * 0.85 + jag * (0.28 + waveRms * 1.15 + arcBand * 0.65))
          * maxDisp * env;

        this.px[i] = clamp(x0 + dx * u + nx * offset, pad, this.W - pad);
        this.py[i] = clamp(y0 + dy * u + ny * offset, pad, this.H - pad);
      }

      // 1) Wide luminous plasma sheath.
      this.strokePath();
      g.stroke({
        color: this.colours[arc],
        alpha: clamp(0.16 + energy * 0.18, 0.12, 0.42),
        width: 5.5 + bass * 4.5 + this.beatPulse * 2.0,
        join: 'round',
        cap: 'round',
      });

      // 2) Crisp ramp-coloured arc body.
      this.strokePath();
      g.stroke({
        color: this.colours[arc],
        alpha: clamp(0.62 + arcBand * 0.34, 0.45, 0.96),
        width: 1.7 + mid * 1.4,
        join: 'round',
        cap: 'round',
      });

      // 3) Hot filament core.
      this.strokePath();
      g.stroke({
        color: this.hotColours[arc],
        alpha: clamp(0.55 + treble * 0.4, 0.4, 0.95),
        width: 0.75 + treble * 0.45,
        join: 'round',
        cap: 'round',
      });

      // Branching corona forks sprout off peak segments.
      const branchCount = 2 + (energy > 0.45 ? 2 : 0);
      for (let b = 0; b < branchCount; b++) {
        const idx = Math.min(SEGMENTS - 4, Math.max(4, Math.floor(((b + 0.5) / branchCount) * (SEGMENTS - 8)) + 4));
        const bx0 = this.px[idx];
        const by0 = this.py[idx];
        const side = (b + arc + snap) % 2 === 0 ? 1 : -1;
        const branchLen = maxDisp * (0.45 + (frame.waveRms[idx] ?? 0) * 0.9 + treble * 0.5);
        g.moveTo(bx0, by0);
        let cx = bx0;
        let cy = by0;
        for (let step = 1; step <= 4; step++) {
          const frac = step / 4;
          const kink = Math.sin(step * 4.7 + snap * 2.1 + arc + b) * 0.45;
          cx = clamp(cx + (nx * side + kink * ny) * (branchLen * 0.28) + dx * 0.025, pad, this.W - pad);
          cy = clamp(cy + (ny * side - kink * nx) * (branchLen * 0.28) + dy * 0.025, pad, this.H - pad);
          g.lineTo(cx, cy);
          if (frac > 0.75) break;
        }
      }
      g.stroke({
        color: this.colours[arc],
        alpha: clamp(0.32 + treble * 0.48, 0.22, 0.85),
        width: 0.95,
        cap: 'round',
      });
    }

    // Glowing magnetic anchor poles at every arc junction.
    for (let i = 0; i < poleCount; i++) {
      const col = this.colours[Math.min(ARCS - 1, i)];
      const r = 4.5 + bass * 5.5 + this.beatPulse * 2.5;
      const x = this.poleX[i];
      const y = this.poleY[i];
      const safeR = Math.min(r * 2.2, x - 3, this.W - 3 - x, y - 3, this.H - 3 - y);
      if (safeR > 1) {
        g.circle(x, y, safeR).fill({ color: col, alpha: 0.14 + energy * 0.14 });
        g.circle(x, y, safeR * 0.45).stroke({ color: col, alpha: 0.75, width: 1.1 });
        g.circle(x, y, Math.max(1.5, safeR * 0.22)).fill({ color: this.hotColours[Math.min(ARCS - 1, i)], alpha: 0.9 });
      }
    }

    // Subtle orbital field halo linking the perimeter.
    const orbitRx = Math.min(this.W * 0.44, spanX * 0.48);
    const orbitRy = Math.min(this.H * 0.42, spanY * 0.95);
    const haloSteps = 48;
    for (let i = 0; i <= haloSteps; i++) {
      const a = (i / haloSteps) * TAU;
      const wave = 1 + (frame.waveRms[i % SEGMENTS] ?? 0) * 0.08;
      const x = clamp(this.cx + Math.cos(a) * orbitRx * wave, pad, this.W - pad);
      const y = clamp(this.cy + Math.sin(a) * orbitRy * wave, pad, this.H - pad);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke({ color: this.colours[2], alpha: 0.14 + energy * 0.14, width: 0.8 });
  }

  private strokePath() {
    this.gfx.moveTo(this.px[0], this.py[0]);
    for (let i = 1; i < SEGMENTS; i++) {
      this.gfx.lineTo(this.px[i], this.py[i]);
    }
  }
}
