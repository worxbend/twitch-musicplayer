/* Harmonic Vortex — a 3D acoustic spiral tunnel receding into depth.
 * Concentric audio-sculpted rings stream outward from a central throat while
 * twisted spiral ribs weave the spectrum across depth planes.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { AudioFrame } from './types.ts';
import { WaveScene, type WaveSceneOptions } from './WaveScene.ts';
import { rampByName } from './palette.ts';
import { TAU, clamp } from './util.ts';

const RINGS = 16;
const STEPS = 56;
const RIBS = 8;
const RING_STEP_SECS = 0.09;

export class VortexVisualizer extends WaveScene {
  private readonly colours = new Uint32Array(RINGS);
  private readonly history = new Float32Array(RINGS * STEPS);
  private readonly current = new Float32Array(STEPS);
  private readonly vx = new Float32Array(RINGS * STEPS);
  private readonly vy = new Float32Array(RINGS * STEPS);
  private head = 0;
  private clock = 0;
  private spin = 0;
  private ready = false;
  private maxRadiusX = 200;
  private maxRadiusY = 200;

  constructor(app: PIXI.Application, audio: AudioEngine, options: WaveSceneOptions = {}) {
    super(app, audio, options, {
      bands: STEPS,
      wavePoints: STEPS,
      bloom: 0.52,
      bandHeight: 0.44,
    });
    const ramp = rampByName(options.ramp ?? 'NEON');
    for (let i = 0; i < RINGS; i++) {
      this.colours[i] = ramp.hex(i / (RINGS - 1));
    }
  }

  protected override drawBackground() {
    this.bg.clear();
    if (!this.showBackground) return;
    this.bg.rect(0, 0, this.W, this.H).fill({ color: 0x080c18 });
  }

  protected onResize() {
    this.maxRadiusX = Math.max(12, this.W * 0.45);
    this.maxRadiusY = Math.max(12, this.H * 0.44);
  }

  protected draw(frame: AudioFrame, dt: number) {
    const g = this.gfx;
    const follow = 1 - Math.exp(-dt / 0.055);
    const bass = frame.bass;
    const mid = frame.mid;
    const treble = frame.treble;
    this.spin += dt * (0.28 + mid * 0.95 + this.beatPulse * 0.45);

    for (let i = 0; i < STEPS; i++) {
      const target = clamp(
        (frame.bands[i] ?? 0) * 0.65 + (frame.waveRms[i] ?? 0) * 0.95,
        0,
        1.15,
      );
      this.current[i] += (target - this.current[i]) * follow;
    }

    this.clock += dt;
    if (!this.ready) {
      for (let r = 0; r < RINGS; r++) this.history.set(this.current, r * STEPS);
      this.ready = true;
    } else if (this.clock >= RING_STEP_SECS) {
      this.clock %= RING_STEP_SECS;
      this.head = (this.head + 1) % RINGS;
      this.history.set(this.current, this.head * STEPS);
    }

    const frac = clamp(this.clock / RING_STEP_SECS, 0, 1);
    const pad = 3;

    // Project rings from back (inner throat) to front (outer edge).
    for (let r = 0; r < RINGS; r++) {
      const depth = (r + frac) / RINGS; // 0 = deepest, 1 = nearest
      const perspective = Math.pow(depth, 1.42);
      const age = RINGS - 1 - r;
      const slot = (this.head - age + RINGS) % RINGS;
      const twist = this.spin + (1 - depth) * (1.85 + mid * 1.4);
      const baseRx = this.maxRadiusX * (0.09 + perspective * 0.78);
      const baseRy = this.maxRadiusY * (0.09 + perspective * 0.78);
      const liveMix = 0.35 + depth * 0.45;

      for (let i = 0; i < STEPS; i++) {
        const theta = (i / STEPS) * TAU + twist;
        const histVal = this.history[slot * STEPS + i];
        const liveVal = this.current[i];
        const energy = histVal * (1 - liveMix) + liveVal * liveMix;
        const harmonic = Math.sin(theta * 4 - this.spin * 1.6 + depth * 4) * (0.04 + bass * 0.08);
        const mod = 1 + (energy * 0.22 + harmonic + this.beatPulse * 0.04 * depth);

        const px = clamp(this.cx + Math.cos(theta) * baseRx * mod, pad, this.W - pad);
        const py = clamp(this.cy + Math.sin(theta) * baseRy * mod, pad, this.H - pad);
        const idx = r * STEPS + i;
        this.vx[idx] = px;
        this.vy[idx] = py;
      }
    }

    // Twisted spiral ribs connect depth layers into a coherent tunnel.
    const ribStep = Math.floor(STEPS / RIBS);
    for (let k = 0; k < RIBS; k++) {
      const s = (k * ribStep) % STEPS;
      g.moveTo(this.vx[s], this.vy[s]);
      for (let r = 1; r < RINGS; r++) {
        const idx = r * STEPS + s;
        g.lineTo(this.vx[idx], this.vy[idx]);
      }
      g.stroke({
        color: this.colours[Math.floor((k / RIBS) * (RINGS - 1))],
        alpha: 0.22 + treble * 0.35,
        width: 0.9 + bass * 0.8,
        join: 'round',
      });
    }

    // Concentric audio rings with translucent fill near the core and bright outer edges.
    for (let r = 0; r < RINGS; r++) {
      const depth = r / (RINGS - 1);
      const offset = r * STEPS;
      g.moveTo(this.vx[offset], this.vy[offset]);
      for (let i = 1; i < STEPS; i++) {
        g.lineTo(this.vx[offset + i], this.vy[offset + i]);
      }
      g.closePath();
      if (r === 2) {
        g.fill({ color: this.colours[0], alpha: 0.08 + bass * 0.14 });
      }
      g.stroke({
        color: this.colours[r],
        alpha: clamp(0.18 + depth * 0.62 + bass * 0.14, 0.15, 0.95),
        width: 0.75 + depth * 1.65 + this.beatPulse * 0.35 * depth,
        join: 'round',
      });
    }

    // Pulsing central throat node.
    const throatR = Math.min(this.maxRadiusX, this.maxRadiusY) * (0.045 + bass * 0.055 + this.beatPulse * 0.025);
    g.circle(this.cx, this.cy, throatR)
      .fill({ color: this.colours[0], alpha: 0.28 + bass * 0.38 })
      .stroke({ color: this.colours[RINGS - 1], alpha: 0.55 + treble * 0.35, width: 1.1 });
  }
}
