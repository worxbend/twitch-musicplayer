/* Horizon Grid — retro-futuristic perspective floor, sliced sun and audio ridges.
 * Below the horizon, a 3D wireframe floor scrolls smoothly toward the viewer;
 * above it, a horizontally sliced sun pulses to bass behind twin spectral peaks.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { clamp } from './util.ts';

const BAND_COUNT = 48;
const RIDGE_POINTS = 56;
const SUN_SLICES = 10;
const GRID_DEPTH_LINES = 11;
const GRID_RAILS = 14;

export class SynthGridVisualizer extends WaveScene {
  private readonly sunColours = new Uint32Array(SUN_SLICES);
  private readonly gridColour: number;
  private readonly ridgeColour: number;
  private readonly horizonColour: number;
  private readonly smooth = new Float32Array(RIDGE_POINTS);
  private readonly rx = new Float32Array(RIDGE_POINTS);
  private readonly ry = new Float32Array(RIDGE_POINTS);
  private scroll = 0;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: BAND_COUNT,
      wavePoints: RIDGE_POINTS,
      bloom: 0.54,
      bandHeight: 0.44,
    });
    const ramp = rampByName(options.ramp ?? 'EMBER');
    for (let i = 0; i < SUN_SLICES; i++) {
      this.sunColours[i] = ramp.hex(i / (SUN_SLICES - 1));
    }
    this.gridColour = ramp.hex(0.88);
    this.ridgeColour = ramp.hex(0.42);
    this.horizonColour = ramp.hex(0.18);
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected onResize() {
    const padX = Math.max(8, this.W * 0.04);
    const span = Math.max(1, this.W - padX * 2);
    for (let i = 0; i < RIDGE_POINTS; i++) {
      this.rx[i] = padX + (span * i) / (RIDGE_POINTS - 1);
    }
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const follow = 1 - Math.exp(-dt / 0.065);
    const bass = frame.bass;
    const mid = frame.mid;
    const treble = frame.treble;
    const energy = clamp(frame.rms * 1.45 + bass * 0.55 + this.beatPulse * 0.3, 0.05, 1.4);

    this.scroll = (this.scroll + dt * (0.55 + energy * 1.15)) % 1;

    const padX = Math.max(8, this.W * 0.04);
    const padY = Math.max(6, this.H * 0.04);
    const left = padX;
    const right = this.W - padX;
    const bottom = this.H - padY;
    const horizonY = this.H * 0.54;
    const floorH = Math.max(12, bottom - horizonY);

    // 1) Sliced audio sun centred above the horizon.
    const maxSunR = Math.min((horizonY - padY) * 0.72, (right - left) * 0.24);
    const sunR = Math.max(10, maxSunR * (0.76 + bass * 0.20 + this.beatPulse * 0.06));
    const sunCy = horizonY - sunR * 0.36;

    for (let s = 0; s < SUN_SLICES; s++) {
      const u0 = s / SUN_SLICES;
      const u1 = (s + 1) / SUN_SLICES;
      // Classic outrun scanline gaps widen toward the lower half of the sun.
      const gap = (0.04 + u0 * u0 * 0.34) * (1 - mid * 0.22);
      const yTop = clamp(sunCy - sunR + u0 * sunR * 2, padY, horizonY);
      const yBot = clamp(sunCy - sunR + (u1 - gap * (u1 - u0)) * sunR * 2, padY, horizonY);
      if (yBot <= yTop + 0.5) continue;

      const yMid = (yTop + yBot) * 0.5;
      const dy = (yMid - sunCy) / sunR;
      if (Math.abs(dy) >= 0.995) continue;
      const halfChord = Math.sqrt(Math.max(0, 1 - dy * dy)) * sunR;
      const x0 = clamp(this.cx - halfChord, left, right);
      const x1 = clamp(this.cx + halfChord, left, right);
      g.rect(x0, yTop, Math.max(1, x1 - x0), yBot - yTop)
        .fill({ color: this.sunColours[s], alpha: clamp(0.45 + energy * 0.38, 0.35, 0.92) });
    }

    // Subtle concentric corona ring around the sun.
    const haloSteps = 40;
    for (let i = 0; i <= haloSteps; i++) {
      const a = Math.PI + (i / haloSteps) * Math.PI; // upper arc above horizon
      const r = sunR * (1.12 + (frame.waveRms[i % RIDGE_POINTS] ?? 0) * 0.14);
      const x = clamp(this.cx + Math.cos(a) * r, left, right);
      const y = clamp(sunCy + Math.sin(a) * r, padY, horizonY);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke({ color: this.sunColours[0], alpha: 0.24 + treble * 0.35, width: 1.0 });

    // 2) Twin audio-sculpted mountain silhouettes framing the sun along the horizon.
    const maxPeakH = Math.max(12, (horizonY - padY) * 0.68);
    for (let i = 0; i < RIDGE_POINTS; i++) {
      const u = i / (RIDGE_POINTS - 1);
      // Mirror spectrum around the centre so mountains cradle the sun symmetrically.
      const distFromCenter = Math.abs(u - 0.5) * 2; // 0 at centre, 1 at edges
      const bIdx = Math.min(BAND_COUNT - 1, Math.floor(distFromCenter * (BAND_COUNT - 1)));
      const band = frame.bands[bIdx] ?? 0;
      const wave = frame.waveRms[i] ?? 0;
      const target = clamp(band * 0.78 + wave * 0.65, 0, 1.2);
      this.smooth[i] += (target - this.smooth[i]) * follow;

      // Valley in the middle for the sun, soaring peaks on the flanks.
      const valley = Math.pow(distFromCenter, 0.85) * Math.sin(u * Math.PI);
      const crag = 0.72 + 0.28 * Math.sin(i * 1.47 + distFromCenter * 5.2);
      const h = maxPeakH * (0.08 + this.smooth[i] * 0.92) * valley * crag;
      this.ry[i] = clamp(horizonY - h, padY, horizonY);
    }

    // Translucent mountain fill + bright ridge wireframe.
    g.moveTo(this.rx[0], horizonY);
    for (let i = 0; i < RIDGE_POINTS; i++) g.lineTo(this.rx[i], this.ry[i]);
    g.lineTo(this.rx[RIDGE_POINTS - 1], horizonY).closePath()
      .fill({ color: this.ridgeColour, alpha: 0.14 + energy * 0.14 });

    g.moveTo(this.rx[0], this.ry[0]);
    for (let i = 1; i < RIDGE_POINTS; i++) g.lineTo(this.rx[i], this.ry[i]);
    g.stroke({
      color: this.ridgeColour,
      alpha: clamp(0.55 + energy * 0.4, 0.45, 0.96),
      width: 1.45 + mid * 0.9,
      join: 'round',
    });

    // 3) Infinite 3D scrolling perspective grid below the horizon.
    // Horizontal depth bars spaced quadratically for true perspective foreshortening.
    for (let d = 0; d < GRID_DEPTH_LINES; d++) {
      const z = (d + this.scroll) / GRID_DEPTH_LINES;
      const persp = z * z;
      const y = horizonY + persp * floorH;
      const halfSpan = (right - left) * 0.5 * (0.42 + persp * 0.58);
      const x0 = clamp(this.cx - halfSpan, left, right);
      const x1 = clamp(this.cx + halfSpan, left, right);
      g.moveTo(x0, y).lineTo(x1, y);
    }
    g.stroke({
      color: this.gridColour,
      alpha: clamp(0.28 + energy * 0.44, 0.22, 0.85),
      width: 1.0 + bass * 0.85 + this.beatPulse * 0.35,
    });

    // Longitudinal rails fanning from the horizon toward the bottom corners.
    const halfW = (right - left) * 0.5;
    for (let i = 0; i <= GRID_RAILS; i++) {
      const u = (i / GRID_RAILS) * 2 - 1; // -1 .. +1
      const topX = clamp(this.cx + u * halfW * 0.42, left, right);
      const botX = clamp(this.cx + u * halfW, left, right);
      g.moveTo(topX, horizonY).lineTo(botX, bottom);
    }
    g.stroke({
      color: this.gridColour,
      alpha: clamp(0.22 + energy * 0.36, 0.18, 0.72),
      width: 0.9 + treble * 0.6,
    });

    // Glowing horizon baseline carrying a subtle live waveform shimmer.
    for (let i = 0; i < RIDGE_POINTS; i++) {
      const w = (frame.waveRms[i] ?? 0) * floorH * 0.06;
      const y = clamp(horizonY + Math.sin(i * 0.5 + this.time * 4) * w, padY, bottom);
      if (i === 0) g.moveTo(this.rx[i], y); else g.lineTo(this.rx[i], y);
    }
    g.stroke({
      color: this.horizonColour,
      alpha: clamp(0.55 + bass * 0.4, 0.45, 0.96),
      width: 1.7 + this.beatPulse * 0.7,
    });
  }
}
