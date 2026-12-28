/* Borealis — vertical shimmering northern-lights curtains sculpted by the spectrum.
 * Four translucent drapes of vertical light rays rise from undulating wave ribbons,
 * lifting on harmonic swells and rippling across the sky with the live waveform.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { clamp } from './util.ts';

const LAYERS = 4;
const COLS = 44;
const BAND_COUNT = 44;
const WAVE_POINTS = 64;

export class AuroraVisualizer extends WaveScene {
  private readonly layerColours = new Uint32Array(LAYERS);
  private readonly colColours = new Uint32Array(COLS);
  private readonly smooth = new Float32Array(COLS);
  private readonly xs = new Float32Array(COLS);
  private readonly baseY = new Float32Array(COLS);
  private readonly topY = new Float32Array(COLS);
  private drift = 0;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: BAND_COUNT,
      wavePoints: WAVE_POINTS,
      bloom: 0.56,
      bandHeight: 0.44,
    });
    const ramp = rampByName(options.ramp ?? 'AURORA');
    for (let i = 0; i < LAYERS; i++) {
      this.layerColours[i] = ramp.hex(i / (LAYERS - 1));
    }
    for (let i = 0; i < COLS; i++) {
      this.colColours[i] = ramp.hex(i / (COLS - 1));
    }
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected onResize() {
    const padX = Math.max(8, this.W * 0.045);
    const span = Math.max(1, this.W - padX * 2);
    for (let i = 0; i < COLS; i++) {
      this.xs[i] = padX + (span * i) / (COLS - 1);
    }
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const follow = 1 - Math.exp(-dt / 0.08);
    for (let i = 0; i < COLS; i++) {
      this.smooth[i] += ((frame.bands[i] ?? 0) - this.smooth[i]) * follow;
    }

    const bass = frame.bass;
    const mid = frame.mid;
    const treble = frame.treble;
    const energy = clamp(frame.rms * 1.45 + bass * 0.5 + this.beatPulse * 0.25, 0.06, 1.4);
    this.drift += dt * (0.28 + mid * 0.55);
    const t = this.drift;
    const padY = Math.max(6, this.H * 0.04);
    const usableH = Math.max(20, this.H - padY * 2);

    // Subtle twinkling stars in the upper sky.
    for (let i = 0; i < 28; i++) {
      const u = (i * 0.61803398875 + 0.11) % 1;
      const v = (i * 0.3719 + 0.07) % 0.42;
      const sx = clamp(this.W * (0.04 + u * 0.92), 4, this.W - 4);
      const sy = clamp(padY + v * usableH, 4, this.H - 4);
      const twinkle = 0.8 + 0.7 * Math.sin(this.time * 2.1 + i * 1.7) + treble * 0.9;
      g.circle(sx, sy, clamp(twinkle, 0.7, 2.2));
    }
    g.fill({ color: this.layerColours[LAYERS - 1], alpha: 0.26 + treble * 0.35 });

    // Render 4 overlapping vertical aurora curtains from back to front.
    for (let layer = 0; layer < LAYERS; layer++) {
      const depth = layer / (LAYERS - 1);
      const anchorY = padY + usableH * (0.48 + depth * 0.34);
      const maxCurtainH = usableH * (0.34 + (1 - depth) * 0.22);
      const col = this.layerColours[layer];

      for (let i = 0; i < COLS; i++) {
        const u = i / (COLS - 1);
        const env = 0.22 + 0.78 * Math.pow(Math.sin(u * Math.PI), 0.65);
        const bIdx = (i + layer * 5) % COLS;
        const band = this.smooth[bIdx];
        const wave = frame.waveRms[Math.floor(u * (WAVE_POINTS - 1))] ?? 0;

        // Sinuous curtain fold along x.
        const fold =
          Math.sin(u * Math.PI * (2.6 + layer * 0.8) + t * (0.9 + depth * 0.35) + layer * 1.3) * 0.55
          + Math.sin(u * Math.PI * 6.2 - t * 0.65 + layer * 2.1) * 0.25;
        const by = clamp(anchorY + fold * usableH * 0.11 + (wave - 0.15) * usableH * 0.08, padY + 8, this.H - padY);
        const rayH = maxCurtainH * (0.24 + band * 0.72 + wave * 0.35 + this.beatPulse * 0.12) * env;
        const ty = clamp(by - rayH, padY, by - 4);

        this.baseY[i] = by;
        this.topY[i] = ty;
      }

      // 1) Translucent curtain veil polygon.
      g.moveTo(this.xs[0], this.baseY[0]);
      for (let i = 1; i < COLS; i++) g.lineTo(this.xs[i], this.baseY[i]);
      for (let i = COLS - 1; i >= 0; i--) g.lineTo(this.xs[i], this.topY[i]);
      g.closePath().fill({
        color: col,
        alpha: clamp(0.065 + depth * 0.045 + energy * 0.065, 0.05, 0.22),
      });

      // 2) Vertical hanging light rays along each column (batched per layer).
      for (let i = 0; i < COLS; i++) {
        const shimmer = 0.5 + 0.5 * Math.sin(i * 0.9 + t * 2.4 + layer * 1.9);
        if (shimmer < 0.22 && i % 2 === 1) continue;
        const x = this.xs[i];
        const by = this.baseY[i];
        const ty = this.topY[i];
        g.moveTo(x, by).lineTo(x, ty);
      }
      g.stroke({
        color: col,
        alpha: clamp(0.22 + depth * 0.18 + energy * 0.28, 0.18, 0.76),
        width: 1.0 + depth * 0.8 + bass * 0.6,
        cap: 'round',
      });

      // 3) Bright luminous lower ribbon edge (signature of real borealis arcs).
      g.moveTo(this.xs[0], this.baseY[0]);
      for (let i = 1; i < COLS; i++) g.lineTo(this.xs[i], this.baseY[i]);
      g.stroke({
        color: col,
        alpha: clamp(0.45 + depth * 0.35 + energy * 0.2, 0.35, 0.95),
        width: 1.3 + depth * 0.9 + this.beatPulse * 0.45,
        join: 'round',
      });
    }

    // Subtle spectral corona streaks across the foreground curtain crest.
    for (let i = 2; i < COLS - 2; i += 3) {
      const band = this.smooth[i];
      if (band < 0.08) continue;
      const x = this.xs[i];
      const by = this.baseY[i];
      const ty = this.topY[i];
      g.moveTo(x, by).lineTo(x, ty + (by - ty) * 0.22)
        .stroke({ color: this.colColours[i], alpha: 0.32 + band * 0.55, width: 1.4, cap: 'round' });
    }
  }
}
