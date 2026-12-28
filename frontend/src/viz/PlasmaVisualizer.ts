/* Plasma — multi-harmonic interference plasma field driven by live song energy.
 * Computes a smooth scalar wave field across the viewport, renders luminous
 * ramp-coloured energy cells above a dynamic threshold, and traces electric
 * crest filaments along the plasma ridges. Low-field troughs stay unrendered
 * so transparent OBS overlays composite cleanly over live scenes.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { TAU, clamp } from './util.ts';

const COLS = 40;
const ROWS = 22;
const CELLS = COLS * ROWS;
const BUCKETS = 12;
const BAND_COUNT = 48;
const WAVE_POINTS = 64;

export class PlasmaVisualizer extends WaveScene {
  private readonly colours = new Uint32Array(BUCKETS);
  private readonly field = new Float32Array(CELLS);
  private readonly cellX = new Float32Array(CELLS);
  private readonly cellY = new Float32Array(CELLS);
  private readonly normX = new Float32Array(CELLS);
  private readonly normY = new Float32Array(CELLS);
  private readonly bandSmooth = new Float32Array(BAND_COUNT);
  private cellW = 16;
  private cellH = 16;
  private phase = 0;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: BAND_COUNT,
      wavePoints: WAVE_POINTS,
      bloom: 0.58,
      bandHeight: 0.44,
    });
    const ramp = rampByName(options.ramp ?? 'SPECTRUM');
    for (let i = 0; i < BUCKETS; i++) {
      this.colours[i] = ramp.hex(i / (BUCKETS - 1));
    }
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected onResize() {
    const padX = Math.max(8, this.W * 0.035);
    const padY = Math.max(8, this.H * 0.045);
    const usableW = Math.max(1, this.W - padX * 2);
    const usableH = Math.max(1, this.H - padY * 2);
    this.cellW = usableW / COLS;
    this.cellH = usableH / ROWS;

    for (let r = 0; r < ROWS; r++) {
      const ny = (r + 0.5) / ROWS * 2 - 1;
      const y = padY + (r + 0.5) * this.cellH;
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        this.normX[idx] = (c + 0.5) / COLS * 2 - 1;
        this.normY[idx] = ny;
        this.cellX[idx] = padX + (c + 0.5) * this.cellW;
        this.cellY[idx] = y;
      }
    }
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const follow = 1 - Math.exp(-dt / 0.07);
    for (let i = 0; i < BAND_COUNT; i++) {
      this.bandSmooth[i] += ((frame.bands[i] ?? 0) - this.bandSmooth[i]) * follow;
    }

    const bass = frame.bass;
    const mid = frame.mid;
    const treble = frame.treble;
    const energy = clamp(frame.rms * 1.45 + bass * 0.55 + this.beatPulse * 0.28, 0.05, 1.35);
    this.phase += dt * (0.65 + energy * 1.35);
    const t = this.phase;

    // Two orbiting harmonic poles warp the interference field.
    const pole1X = Math.sin(t * 0.71) * 0.55;
    const pole1Y = Math.cos(t * 0.53) * 0.52;
    const pole2X = Math.cos(t * 0.43 + 1.4) * 0.6;
    const pole2Y = Math.sin(t * 0.67 + 0.8) * 0.48;

    const k1 = 3.1 + bass * 2.4;
    const k2 = 2.6 + mid * 2.8;
    const k3 = 4.2 + treble * 3.0;

    for (let r = 0; r < ROWS; r++) {
      const wy = Math.floor((r / (ROWS - 1)) * (WAVE_POINTS - 1));
      const waveBias = (frame.waveRms[wy] ?? 0) * 1.65;
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const x = this.normX[idx];
        const y = this.normY[idx];
        const bIdx = Math.floor((c / (COLS - 1)) * (BAND_COUNT - 1));
        const band = this.bandSmooth[bIdx];

        const d1 = Math.hypot(x - pole1X, y - pole1Y);
        const d2 = Math.hypot(x - pole2X, y - pole2Y);
        const radial = Math.hypot(x, y);

        const w1 = Math.sin(x * k1 + t * 1.15 + band * 2.1);
        const w2 = Math.sin((x * 0.7 + y * 0.85) * k2 - t * 0.9 + waveBias * 2.4);
        const w3 = Math.sin(d1 * (4.8 + bass * 3.2) - t * 1.6);
        const w4 = Math.cos(d2 * k3 + t * 1.1 + this.beatPulse * 1.8);

        // Soft vignette keeps edges inside the viewport and preserves transparent
        // margins in overlay mode while keeping the centre rich.
        const vignette = clamp(1.12 - radial * 0.58, 0.12, 1);
        const raw = ((w1 + w2 + w3 + w4) * 0.25 + 0.5) * (0.52 + 0.48 * band + waveBias * 0.25);
        this.field[idx] = clamp(raw * vignette, 0, 1);
      }
    }

    // Dynamic threshold keeps troughs genuinely empty (transparent in OBS overlays).
    const threshold = clamp(0.38 - energy * 0.12, 0.20, 0.36);
    const maxRx = Math.max(1, this.cellW * 0.92);
    const maxRy = Math.max(1, this.cellH * 0.92);
    const pad = 2;

    // Batch plasma blobs by quantized ramp bucket for low draw-call cost.
    for (let bucket = 0; bucket < BUCKETS; bucket++) {
      let drawn = 0;
      const bucketT = bucket / (BUCKETS - 1);
      for (let idx = 0; idx < CELLS; idx++) {
        const v = this.field[idx];
        if (v < threshold) continue;
        const norm = clamp((v - threshold) / (1 - threshold), 0, 1);
        const colourT = clamp(
          (norm * 0.65 + (this.normX[idx] * 0.5 + 0.5) * 0.35 + Math.sin(t * 0.35) * 0.08) % 1,
          0,
          0.9999,
        );
        const b = Math.min(BUCKETS - 1, Math.floor(colourT * BUCKETS));
        if (b !== bucket) continue;

        const cx = this.cellX[idx];
        const cy = this.cellY[idx];
        const scale = 0.42 + norm * (0.54 + energy * 0.24);
        const rx = Math.min(maxRx * scale, cx - pad, this.W - pad - cx);
        const ry = Math.min(maxRy * scale, cy - pad, this.H - pad - cy);
        if (rx <= 0.5 || ry <= 0.5) continue;
        g.ellipse(cx, cy, rx, ry);
        drawn++;
      }
      if (drawn > 0) {
        g.fill({
          color: this.colours[bucket],
          alpha: 0.14 + bucketT * 0.22 + energy * 0.14,
        });
      }
    }

    // Luminous plasma crest filaments trace live audio contours across the field.
    const crestRows = 5;
    for (let s = 0; s < crestRows; s++) {
      const u = (s + 0.5) / crestRows;
      const baseRow = Math.min(ROWS - 1, Math.floor(u * ROWS));
      const baseY = this.cellY[baseRow * COLS];
      const colour = this.colours[Math.min(BUCKETS - 1, Math.floor(u * (BUCKETS - 1)))];
      const waveAmp = this.cellH * (1.1 + energy * 1.45);
      for (let c = 0; c < COLS; c++) {
        const idx = baseRow * COLS + c;
        const x = this.cellX[idx];
        const f = this.field[idx];
        const wave = (frame.waveRms[Math.floor((c / (COLS - 1)) * (WAVE_POINTS - 1))] ?? 0);
        const dy = Math.sin(c * 0.32 + t * 1.3 + s * 1.4) * waveAmp * (0.25 + f * 0.75)
          + (wave - 0.18) * waveAmp * 0.9;
        const y = clamp(baseY + dy, pad + 1, this.H - pad - 1);
        if (c === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke({
        color: colour,
        alpha: clamp(0.28 + energy * 0.42, 0.2, 0.82),
        width: 1.0 + treble * 1.4 + this.beatPulse * 0.5,
        join: 'round',
        cap: 'round',
      });
    }

    // Bright plasma core ring at the hottest pole reacts to transients.
    const coreX = clamp(this.cx + pole1X * (this.W * 0.32), pad + 16, this.W - pad - 16);
    const coreY = clamp(this.cy + pole1Y * (this.H * 0.30), pad + 16, this.H - pad - 16);
    const maxCoreR = Math.min(coreX - pad, this.W - pad - coreX, coreY - pad, this.H - pad - coreY);
    const coreR = Math.min(maxCoreR, Math.min(this.W, this.H) * (0.045 + bass * 0.075 + this.beatPulse * 0.03));
    if (coreR > 1) {
      g.circle(coreX, coreY, coreR)
        .stroke({ color: this.colours[BUCKETS - 1], alpha: 0.38 + bass * 0.45, width: 1.3 });
      g.circle(coreX, coreY, coreR * 0.45)
        .fill({ color: this.colours[Math.floor(BUCKETS * 0.5)], alpha: 0.24 + energy * 0.28 });
    }

    // Subtle spectral sparks along the plasma perimeter.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + t * 0.4;
      const b = this.bandSmooth[i * 3] ?? 0;
      const rx = (this.W * 0.26 + b * this.W * 0.12);
      const ry = (this.H * 0.26 + b * this.H * 0.12);
      const sx = clamp(this.cx + Math.cos(a) * rx, pad + 3, this.W - pad - 3);
      const sy = clamp(this.cy + Math.sin(a) * ry, pad + 3, this.H - pad - 3);
      g.circle(sx, sy, 1.2 + b * 2.2);
    }
    g.fill({ color: this.colours[BUCKETS - 2], alpha: 0.45 + treble * 0.4 });
  }
}
