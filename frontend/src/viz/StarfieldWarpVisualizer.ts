/* Starfield Warp — 3D hyperspace star streaks and frequency-reactive warp rings.
 * Stars stream outward from a central vanishing point, stretching into luminous
 * light-speed trails proportional to bass energy and their sector's spectrum band.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { TAU, clamp } from './util.ts';

const STARS = 168;
const BUCKETS = 8;
const BAND_COUNT = 48;
const RING_VERTS = 64;

export class StarfieldWarpVisualizer extends WaveScene {
  private readonly colours = new Uint32Array(BUCKETS);
  private readonly sx = new Float32Array(STARS);
  private readonly sy = new Float32Array(STARS);
  private readonly sz = new Float32Array(STARS);
  private readonly sBand = new Uint8Array(STARS);
  private readonly sBucket = new Uint8Array(STARS);
  private scale = 300;
  private roll = 0;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: BAND_COUNT,
      wavePoints: RING_VERTS,
      bloom: 0.56,
      bandHeight: 0.44,
    });
    const ramp = rampByName(options.ramp ?? 'NEON');
    for (let i = 0; i < BUCKETS; i++) {
      this.colours[i] = ramp.hex(i / (BUCKETS - 1));
    }

    // Deterministic golden-angle starfield so every run and reduced-motion still is clean.
    for (let i = 0; i < STARS; i++) {
      const angle = i * 2.399963229728653;
      const r = 0.12 + ((i * 0.61803398875 + 0.13) % 0.88);
      this.sx[i] = Math.cos(angle) * r;
      this.sy[i] = Math.sin(angle) * r;
      this.sz[i] = 0.08 + ((i * 0.3719 + 0.05) % 0.92);
      this.sBand[i] = i % BAND_COUNT;
      this.sBucket[i] = Math.floor((this.sBand[i] / BAND_COUNT) * BUCKETS);
    }
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected onResize() {
    this.scale = Math.max(40, Math.min(this.W, this.H) * 0.44);
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const bass = frame.bass;
    const mid = frame.mid;
    const treble = frame.treble;
    const energy = clamp(frame.rms * 1.45 + bass * 0.6 + this.beatPulse * 0.35, 0.06, 1.5);
    const speed = 0.32 + energy * 0.85;
    this.roll += dt * (0.08 + mid * 0.25);

    const cosR = Math.cos(this.roll);
    const sinR = Math.sin(this.roll);
    const pad = 4;
    const halfW = Math.max(10, Math.min(this.cx, this.W - this.cx) - pad);
    const halfH = Math.max(10, Math.min(this.cy, this.H - this.cy) - pad);

    // Advance stars in depth z in (0.06 .. 1.0].
    for (let i = 0; i < STARS; i++) {
      const band = frame.bands[this.sBand[i]] ?? 0;
      let z = this.sz[i] - dt * speed * (0.7 + band * 0.85);
      if (z <= 0.06) z += 0.94;
      this.sz[i] = z;
    }

    // Draw batched warp streaks by colour bucket, strictly bounded inside the canvas.
    for (let b = 0; b < BUCKETS; b++) {
      let drawn = 0;
      for (let i = 0; i < STARS; i++) {
        if (this.sBucket[i] !== b) continue;
        const z = this.sz[i];
        const band = frame.bands[this.sBand[i]] ?? 0;
        const tailLen = 0.045 + speed * 0.075 + band * 0.095;
        const zPrev = Math.min(1.05, z + tailLen);

        const rx = this.sx[i] * cosR - this.sy[i] * sinR;
        const ry = this.sx[i] * sinR + this.sy[i] * cosR;

        // Project onto normalized viewport coordinates, then clip ray to box.
        const rawX0 = (rx / zPrev) * this.scale;
        const rawY0 = (ry / zPrev) * this.scale;
        const rawX1 = (rx / z) * this.scale;
        const rawY1 = (ry / z) * this.scale;

        // Skip stars whose entire tail already left the viewport.
        if (Math.abs(rawX0) > halfW || Math.abs(rawY0) > halfH) continue;

        // Clamp tip along the same radial ray so lines stay crisp and inside bounds.
        let tipScale = 1;
        if (Math.abs(rawX1) > halfW) tipScale = Math.min(tipScale, halfW / Math.abs(rawX1));
        if (Math.abs(rawY1) > halfH) tipScale = Math.min(tipScale, halfH / Math.abs(rawY1));

        const x0 = this.cx + rawX0;
        const y0 = this.cy + rawY0;
        const x1 = this.cx + rawX1 * tipScale;
        const y1 = this.cy + rawY1 * tipScale;

        g.moveTo(x0, y0).lineTo(x1, y1);
        drawn++;
      }
      if (drawn > 0) {
        g.stroke({
          color: this.colours[b],
          alpha: clamp(0.38 + energy * 0.45, 0.3, 0.94),
          width: 1.0 + (b / (BUCKETS - 1)) * 0.9 + bass * 0.65,
          cap: 'round',
        });
      }
    }

    // Bright star heads near the foreground.
    let heads = 0;
    for (let i = 0; i < STARS; i++) {
      const z = this.sz[i];
      if (z > 0.55) continue;
      const rx = this.sx[i] * cosR - this.sy[i] * sinR;
      const ry = this.sx[i] * sinR + this.sy[i] * cosR;
      const px = (rx / z) * this.scale;
      const py = (ry / z) * this.scale;
      if (Math.abs(px) > halfW - 3 || Math.abs(py) > halfH - 3) continue;
      const r = 1.0 + (1 - z) * (1.6 + (frame.bands[this.sBand[i]] ?? 0) * 1.4);
      g.circle(this.cx + px, this.cy + py, r);
      heads++;
    }
    if (heads > 0) {
      g.fill({ color: this.colours[BUCKETS - 1], alpha: 0.62 + treble * 0.35 });
    }

    // Three audio-deformed hyperspace warp rings around the vanishing throat.
    for (let ring = 0; ring < 3; ring++) {
      const frac = 0.16 + ring * 0.24;
      const rx = Math.min(halfW - 4, this.scale * frac * (0.95 + bass * 0.24));
      const ry = Math.min(halfH - 4, this.scale * frac * (0.95 + bass * 0.24));
      const col = this.colours[Math.min(BUCKETS - 1, ring * 3 + 1)];

      for (let i = 0; i <= RING_VERTS; i++) {
        const idx = i % RING_VERTS;
        const a = (idx / RING_VERTS) * TAU + this.roll * (ring % 2 === 0 ? 1 : -1.2);
        const b = frame.bands[Math.floor((idx / RING_VERTS) * BAND_COUNT) % BAND_COUNT] ?? 0;
        const w = frame.waveRms[idx] ?? 0;
        const mod = 1 + b * 0.16 + w * 0.12 + this.beatPulse * 0.04;
        const x = clamp(this.cx + Math.cos(a) * rx * mod, pad, this.W - pad);
        const y = clamp(this.cy + Math.sin(a) * ry * mod, pad, this.H - pad);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke({
        color: col,
        alpha: clamp(0.28 + energy * 0.42 - ring * 0.05, 0.18, 0.88),
        width: 1.0 + (2 - ring) * 0.45 + bass * 0.6,
        join: 'round',
      });
    }
  }
}
