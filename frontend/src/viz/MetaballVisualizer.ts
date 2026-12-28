/* Liquid Plasma (Metaballs) — merging organic energy pools driven by frequency bands.
 * Evaluates a classic metaball scalar potential field across a grid and extracts
 * smooth Marching Squares iso-contours at three nested energy thresholds so blobs
 * fuse seamlessly on bass swells and split apart in quiet passages.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { TAU, clamp } from './util.ts';

const BALLS = 10;
const GX = 42;
const GY = 24;
const BAND_COUNT = 32;

// Marching Squares edge pairs per 4-bit corner mask (TL=8, TR=4, BR=2, BL=1).
// Edges: 0=top, 1=right, 2=bottom, 3=left.
const MS_SEGMENTS: readonly (readonly number[])[] = [
  [],
  [3, 2],
  [2, 1],
  [3, 1],
  [0, 1],
  [0, 3, 2, 1],
  [0, 2],
  [0, 3],
  [0, 3],
  [0, 2],
  [0, 1, 3, 2],
  [0, 1],
  [3, 1],
  [2, 1],
  [3, 2],
  [],
];

export class MetaballVisualizer extends WaveScene {
  private readonly ballColours = new Uint32Array(BALLS);
  private readonly levelColours = new Uint32Array(3);
  private readonly bx = new Float32Array(BALLS);
  private readonly by = new Float32Array(BALLS);
  private readonly br = new Float32Array(BALLS);
  private readonly bandSmooth = new Float32Array(BALLS);
  private readonly field = new Float32Array((GX + 1) * (GY + 1));
  private readonly gridX = new Float32Array(GX + 1);
  private readonly gridY = new Float32Array(GY + 1);
  private flow = 0;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: BAND_COUNT,
      wavePoints: 64,
      bloom: 0.56,
      bandHeight: 0.44,
    });
    const ramp = rampByName(options.ramp ?? 'EMBER');
    for (let i = 0; i < BALLS; i++) {
      this.ballColours[i] = ramp.hex(i / (BALLS - 1));
    }
    this.levelColours[0] = ramp.hex(0.15);
    this.levelColours[1] = ramp.hex(0.55);
    this.levelColours[2] = ramp.hex(0.95);
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected onResize() {
    const padX = Math.max(8, this.W * 0.04);
    const padY = Math.max(8, this.H * 0.05);
    const spanX = Math.max(1, this.W - padX * 2);
    const spanY = Math.max(1, this.H - padY * 2);
    for (let i = 0; i <= GX; i++) this.gridX[i] = padX + (spanX * i) / GX;
    for (let j = 0; j <= GY; j++) this.gridY[j] = padY + (spanY * j) / GY;
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const follow = 1 - Math.exp(-dt / 0.08);
    const energy = clamp(frame.rms * 1.4 + frame.bass * 0.5 + this.beatPulse * 0.25, 0.05, 1.3);
    this.flow += dt * (0.45 + energy * 0.85);
    const t = this.flow;

    const minDim = Math.min(this.W, this.H);
    const pad = 4;

    // Position 10 orbiting ferrofluid blobs, each coupled to its own frequency band.
    for (let i = 0; i < BALLS; i++) {
      const bandIdx = Math.floor((i / (BALLS - 1)) * (BAND_COUNT - 1));
      const target = clamp((frame.bands[bandIdx] ?? 0) * 0.85 + (frame.waveRms[i * 6] ?? 0) * 0.45, 0, 1.2);
      this.bandSmooth[i] += (target - this.bandSmooth[i]) * follow;
      const lvl = this.bandSmooth[i];

      const angle = (i / BALLS) * TAU + t * (0.28 + (i % 3) * 0.14) * (i % 2 === 0 ? 1 : -1);
      const orbitX = this.W * (0.14 + 0.19 * Math.sin(t * 0.37 + i * 1.31));
      const orbitY = this.H * (0.14 + 0.18 * Math.cos(t * 0.41 + i * 1.73));
      const rawX = this.cx + Math.cos(angle) * orbitX;
      const rawY = this.cy + Math.sin(angle * 1.15 + i * 0.4) * orbitY;
      const radius = minDim * (0.048 + lvl * 0.068 + this.beatPulse * 0.015);

      this.bx[i] = clamp(rawX, pad + radius, this.W - pad - radius);
      this.by[i] = clamp(rawY, pad + radius, this.H - pad - radius);
      this.br[i] = Math.max(4, Math.min(radius, this.bx[i] - pad, this.W - pad - this.bx[i], this.by[i] - pad, this.H - pad - this.by[i]));
    }

    // Evaluate metaball scalar field on the (GX+1) x (GY+1) vertex grid.
    const stride = GX + 1;
    for (let j = 0; j <= GY; j++) {
      const y = this.gridY[j];
      const rowOff = j * stride;
      for (let i = 0; i <= GX; i++) {
        const x = this.gridX[i];
        let sum = 0;
        for (let b = 0; b < BALLS; b++) {
          const dx = x - this.bx[b];
          const dy = y - this.by[b];
          const r = this.br[b];
          sum += (r * r) / (dx * dx + dy * dy + 24);
        }
        this.field[rowOff + i] = sum;
      }
    }

    // Soft translucent core pools give liquid body inside the contour shells.
    for (let b = 0; b < BALLS; b++) {
      const r = this.br[b];
      const lvl = this.bandSmooth[b];
      g.circle(this.bx[b], this.by[b], r * 0.92)
        .fill({ color: this.ballColours[b], alpha: 0.10 + lvl * 0.16 });
      g.circle(this.bx[b], this.by[b], r * 0.42)
        .fill({ color: this.ballColours[b], alpha: 0.22 + lvl * 0.30 });
    }

    // Three nested Marching Squares iso-contours form organic fusing membranes.
    const levels = [0.76, 1.15, 1.65];
    const widths = [1.0, 1.55, 2.0];
    const alphas = [0.42 + energy * 0.25, 0.65 + energy * 0.25, 0.85];

    for (let l = 0; l < 3; l++) {
      const iso = levels[l];
      let segCount = 0;
      for (let j = 0; j < GY; j++) {
        const y0 = this.gridY[j];
        const y1 = this.gridY[j + 1];
        const r0 = j * stride;
        const r1 = (j + 1) * stride;
        for (let i = 0; i < GX; i++) {
          const vTL = this.field[r0 + i];
          const vTR = this.field[r0 + i + 1];
          const vBR = this.field[r1 + i + 1];
          const vBL = this.field[r1 + i];

          const mask =
            (vTL >= iso ? 8 : 0)
            | (vTR >= iso ? 4 : 0)
            | (vBR >= iso ? 2 : 0)
            | (vBL >= iso ? 1 : 0);
          const edges = MS_SEGMENTS[mask];
          if (edges.length === 0) continue;

          const x0 = this.gridX[i];
          const x1 = this.gridX[i + 1];

          for (let e = 0; e < edges.length; e += 2) {
            const eA = edges[e];
            const eB = edges[e + 1];
            const ax = edgeX(eA, x0, x1, vTL, vTR, vBR, vBL, iso);
            const ay = edgeY(eA, y0, y1, vTL, vTR, vBR, vBL, iso);
            const bx = edgeX(eB, x0, x1, vTL, vTR, vBR, vBL, iso);
            const by = edgeY(eB, y0, y1, vTL, vTR, vBR, vBL, iso);
            g.moveTo(ax, ay).lineTo(bx, by);
            segCount++;
          }
        }
      }
      if (segCount > 0) {
        g.stroke({
          color: this.levelColours[l],
          alpha: clamp(alphas[l], 0.25, 0.96),
          width: widths[l] + this.beatPulse * 0.35,
          cap: 'round',
        });
      }
    }

    // Delicate energy filaments bridge close-passing metaball centres.
    const linkDist = minDim * 0.34;
    let links = 0;
    for (let a = 0; a < BALLS; a++) {
      for (let b = a + 1; b < BALLS; b++) {
        const d = Math.hypot(this.bx[a] - this.bx[b], this.by[a] - this.by[b]);
        if (d < linkDist) {
          g.moveTo(this.bx[a], this.by[a]).lineTo(this.bx[b], this.by[b]);
          links++;
        }
      }
    }
    if (links > 0) {
      g.stroke({ color: this.levelColours[2], alpha: 0.16 + frame.treble * 0.24, width: 0.85 });
    }
  }
}

function interp(v0: number, v1: number, iso: number): number {
  const denom = v1 - v0;
  if (Math.abs(denom) < 1e-6) return 0.5;
  return clamp((iso - v0) / denom, 0, 1);
}

function edgeX(
  edge: number,
  x0: number,
  x1: number,
  vTL: number,
  vTR: number,
  vBR: number,
  vBL: number,
  iso: number,
): number {
  if (edge === 0) return x0 + (x1 - x0) * interp(vTL, vTR, iso);
  if (edge === 1) return x1;
  if (edge === 2) return x0 + (x1 - x0) * interp(vBL, vBR, iso);
  return x0;
}

function edgeY(
  edge: number,
  y0: number,
  y1: number,
  vTL: number,
  vTR: number,
  vBR: number,
  vBL: number,
  iso: number,
): number {
  if (edge === 0) return y0;
  if (edge === 1) return y0 + (y1 - y0) * interp(vTR, vBR, iso);
  if (edge === 2) return y1;
  return y0 + (y1 - y0) * interp(vTL, vBL, iso);
}
