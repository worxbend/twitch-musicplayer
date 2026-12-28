/* Flow Field — bioluminescent particle currents gliding along a curl vector field.
 * Particles trace smooth, curved silk trails steered by an audio-modulated
 * trigonometric flow field; bass accelerates the current and beats send a radial gust.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { TAU, clamp } from './util.ts';

const PARTICLES = 128;
const TRAIL = 8;
const BUCKETS = 8;
const BAND_COUNT = 32;

export class FlowFieldVisualizer extends WaveScene {
  private readonly colours = new Uint32Array(BUCKETS);
  private readonly px = new Float32Array(PARTICLES);
  private readonly py = new Float32Array(PARTICLES);
  private readonly pBand = new Uint8Array(PARTICLES);
  private readonly pBucket = new Uint8Array(PARTICLES);
  private readonly trailX = new Float32Array(PARTICLES * TRAIL);
  private readonly trailY = new Float32Array(PARTICLES * TRAIL);
  private readonly trailLen = new Uint8Array(PARTICLES);
  private head = 0;
  private fieldTime = 0;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: BAND_COUNT,
      wavePoints: 64,
      bloom: 0.55,
      bandHeight: 0.44,
    });
    const ramp = rampByName(options.ramp ?? 'SPECTRUM');
    for (let i = 0; i < BUCKETS; i++) {
      this.colours[i] = ramp.hex(i / (BUCKETS - 1));
    }
    for (let i = 0; i < PARTICLES; i++) {
      this.pBand[i] = i % BAND_COUNT;
      this.pBucket[i] = Math.floor((this.pBand[i] / BAND_COUNT) * BUCKETS);
    }
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected onResize() {
    this.seedParticles();
  }

  /** Seeds deterministic positions and pre-warms short trails so frame 1 is rich. */
  private seedParticles() {
    const padX = Math.max(8, this.W * 0.04);
    const padY = Math.max(8, this.H * 0.05);
    const spanX = Math.max(16, this.W - padX * 2);
    const spanY = Math.max(16, this.H - padY * 2);

    this.head = TRAIL - 1;
    for (let i = 0; i < PARTICLES; i++) {
      const u = (i * 0.61803398875 + 0.07) % 1;
      const v = (i * 0.371913 + 0.19) % 1;
      let x = padX + u * spanX;
      let y = padY + v * spanY;
      this.px[i] = x;
      this.py[i] = y;
      const base = i * TRAIL;
      // Fill from head (TRAIL - 1) backward to oldest (0) so reading forward is monotonic.
      for (let s = TRAIL - 1; s >= 0; s--) {
        this.trailX[base + s] = x;
        this.trailY[base + s] = y;
        const a = this.fieldAngle(x, y, 0);
        x = clamp(x - Math.cos(a) * Math.min(spanX, spanY) * 0.014, padX, this.W - padX);
        y = clamp(y - Math.sin(a) * Math.min(spanX, spanY) * 0.014, padY, this.H - padY);
      }
      this.trailLen[i] = TRAIL;
    }
  }

  private fieldAngle(x: number, y: number, warp: number): number {
    const nx = (x / Math.max(1, this.W)) * 2 - 1;
    const ny = (y / Math.max(1, this.H)) * 2 - 1;
    const t = this.fieldTime;
    const curl =
      Math.sin(nx * 2.9 + t * 0.75) * Math.cos(ny * 2.5 - t * 0.55)
      + Math.sin((nx * 1.8 - ny * 2.2) + t * 0.9 + warp) * 0.65
      + Math.cos(Math.hypot(nx, ny) * 3.4 - t * 1.1) * 0.45;
    return curl * Math.PI;
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const bass = frame.bass;
    const mid = frame.mid;
    const treble = frame.treble;
    const energy = clamp(frame.rms * 1.45 + bass * 0.55 + this.beatPulse * 0.3, 0.06, 1.45);

    this.fieldTime += dt * (0.45 + mid * 0.95 + this.beatPulse * 0.35);

    const padX = Math.max(8, this.W * 0.04);
    const padY = Math.max(8, this.H * 0.05);
    const minX = padX;
    const maxX = Math.max(minX + 4, this.W - padX);
    const minY = padY;
    const maxY = Math.max(minY + 4, this.H - padY);
    const baseSpeed = Math.min(this.W, this.H) * (0.14 + energy * 0.34);

    // Advance ring-buffer head once per frame.
    this.head = (this.head + 1) % TRAIL;

    for (let i = 0; i < PARTICLES; i++) {
      const band = frame.bands[this.pBand[i]] ?? 0;
      const wave = frame.waveRms[i % frame.waveRms.length] ?? 0;
      const x0 = this.px[i];
      const y0 = this.py[i];
      const angle = this.fieldAngle(x0, y0, band * 1.5 + wave * 1.2);
      const speed = baseSpeed * (0.55 + band * 1.05 + this.beatPulse * 0.25);

      // Beat gust gently nudges particles outward from the centre.
      const dxC = x0 - this.cx;
      const dyC = y0 - this.cy;
      const distC = Math.max(1, Math.hypot(dxC, dyC));
      const gust = this.beatPulse * Math.min(this.W, this.H) * 0.08 * dt;

      let nx = x0 + (Math.cos(angle) * speed * dt) + (dxC / distC) * gust;
      let ny = y0 + (Math.sin(angle) * speed * dt) + (dyC / distC) * gust;

      let wrapped = false;
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) {
        // Re-enter deterministically inside the active interior to avoid long cross-screen lines.
        const seedA = (i * 2.39996 + this.fieldTime * 0.7) % TAU;
        const r = Math.min(maxX - minX, maxY - minY) * (0.08 + ((i * 0.317) % 0.34));
        nx = clamp(this.cx + Math.cos(seedA) * r, minX, maxX);
        ny = clamp(this.cy + Math.sin(seedA) * r, minY, maxY);
        wrapped = true;
      }

      this.px[i] = nx;
      this.py[i] = ny;
      const base = i * TRAIL;
      if (wrapped) {
        for (let s = 0; s < TRAIL; s++) {
          this.trailX[base + s] = nx;
          this.trailY[base + s] = ny;
        }
        this.trailLen[i] = 1;
      } else {
        this.trailX[base + this.head] = nx;
        this.trailY[base + this.head] = ny;
        if (this.trailLen[i] < TRAIL) this.trailLen[i]++;
      }
    }

    // Batch curved particle ribbons by colour bucket.
    for (let b = 0; b < BUCKETS; b++) {
      let drawn = 0;
      for (let i = 0; i < PARTICLES; i++) {
        if (this.pBucket[i] !== b) continue;
        const len = this.trailLen[i];
        if (len < 2) continue;
        const base = i * TRAIL;
        const firstSlot = (this.head - len + 1 + TRAIL) % TRAIL;
        g.moveTo(this.trailX[base + firstSlot], this.trailY[base + firstSlot]);
        for (let s = 1; s < len; s++) {
          const slot = (firstSlot + s) % TRAIL;
          g.lineTo(this.trailX[base + slot], this.trailY[base + slot]);
        }
        drawn++;
      }
      if (drawn > 0) {
        g.stroke({
          color: this.colours[b],
          alpha: clamp(0.32 + energy * 0.45, 0.25, 0.90),
          width: 1.05 + (b / (BUCKETS - 1)) * 0.95 + bass * 0.7,
          join: 'round',
          cap: 'round',
        });
      }
    }

    // Glowing firefly particle heads scaled by each particle's frequency band.
    for (let b = 0; b < BUCKETS; b++) {
      let drawn = 0;
      for (let i = 0; i < PARTICLES; i++) {
        if (this.pBucket[i] !== b) continue;
        const band = frame.bands[this.pBand[i]] ?? 0;
        const r = 1.4 + band * 2.8 + this.beatPulse * 0.6;
        const x = clamp(this.px[i], minX + r, maxX - r);
        const y = clamp(this.py[i], minY + r, maxY - r);
        g.circle(x, y, r);
        drawn++;
      }
      if (drawn > 0) {
        g.fill({ color: this.colours[b], alpha: clamp(0.48 + treble * 0.38, 0.4, 0.96) });
      }
    }
  }
}
