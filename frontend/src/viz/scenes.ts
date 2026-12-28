/* scenes.ts — the catalogue of visualizer pages.
 *
 * One entry per scene. Adding a visualizer means adding a row here: the router,
 * the scene index page and the documentation all read from this list, so there
 * is no separate place to forget to update.
 */
import type * as PIXI from 'pixi.js';
import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { Visualizer } from './types.ts';

import { OscilloscopeVisualizer } from './OscilloscopeVisualizer.ts';
import { BarSpectrumVisualizer } from './BarSpectrumVisualizer.ts';
import { MirrorWaveVisualizer } from './MirrorWaveVisualizer.ts';
import { DotMatrixVisualizer } from './DotMatrixVisualizer.ts';
import { RibbonVisualizer } from './RibbonVisualizer.ts';
import { LineWaveVisualizer } from './LineWaveVisualizer.ts';
import { LensWaveVisualizer } from './LensWaveVisualizer.ts';
import { PlasmaVisualizer } from './PlasmaVisualizer.ts';
import { VortexVisualizer } from './VortexVisualizer.ts';
import { MetaballVisualizer } from './MetaballVisualizer.ts';
import { LightningVisualizer } from './LightningVisualizer.ts';
import { RipplesVisualizer } from './RipplesVisualizer.ts';
import { KaleidoscopeVisualizer } from './KaleidoscopeVisualizer.ts';
import { StarfieldWarpVisualizer } from './StarfieldWarpVisualizer.ts';
import { AuroraVisualizer } from './AuroraVisualizer.ts';
import { SynthGridVisualizer } from './SynthGridVisualizer.ts';
import { FlowFieldVisualizer } from './FlowFieldVisualizer.ts';

export interface SceneBuildOptions {
  showBackground: boolean;
  transparent: boolean;
  /** Colour ramp name from palette.ts, usually taken from the ?ramp= query. */
  ramp?: string;
  /** Opaque player canvas is fitted to its available performance area. */
  fitToViewport?: boolean;
}

export interface SceneDef {
  /** URL segment: /<slug> for the opaque page, /<slug>-overlay for transparent. */
  slug: string;
  /** Short name shown on the scene index. */
  label: string;
  /** One line describing the look, for the index page and the docs. */
  description: string;
  /** Emoji used on the index card. */
  icon: string;
  /** Class added to <html> for the opaque variant, to set the page background. */
  pageClass?: string;
  create(app: PIXI.Application, audio: AudioEngine, options: SceneBuildOptions): Visualizer;
}

export const SCENES: SceneDef[] = [
  {
    slug: 'spectrum',
    label: 'Oscilloscope',
    description: 'A dual-channel phosphor instrument with a live phase portrait.',
    icon: '〰️',
    pageClass: 'spectrum-page',
    create: (app, audio, o) =>
      new OscilloscopeVisualizer(app, audio, o),
  },
  {
    slug: 'bars',
    label: 'Equaliser',
    description: 'Segmented spectral towers, suspended peaks and a dim afterimage.',
    icon: '📊',
    pageClass: 'scene-page',
    create: (app, audio, o) => new BarSpectrumVisualizer(app, audio, o),
  },
  {
    slug: 'mirror',
    label: 'Mirror Wave',
    description: 'An interferometer of mirrored threads woven from the waveform.',
    icon: '🌊',
    pageClass: 'scene-page',
    create: (app, audio, o) => new MirrorWaveVisualizer(app, audio, o),
  },
  {
    slug: 'dots',
    label: 'Dot Matrix',
    description: 'A luminous constellation field, lit by logarithmic frequency bands.',
    icon: '⣿',
    pageClass: 'scene-page',
    create: (app, audio, o) => new DotMatrixVisualizer(app, audio, o),
  },
  {
    slug: 'ribbon',
    label: 'Ribbon',
    description: 'Translucent aurora silk with layered, audio-shaped surfaces.',
    icon: '🎗️',
    pageClass: 'scene-page',
    create: (app, audio, o) => new RibbonVisualizer(app, audio, o),
  },
  {
    slug: 'line',
    label: 'Trace',
    description: 'A topographic signal landscape built from stacked waveform contours.',
    icon: '📈',
    pageClass: 'scene-page',
    create: (app, audio, o) => new LineWaveVisualizer(app, audio, o),
  },
  {
    slug: 'lens',
    label: 'Facets',
    description: 'A dimensional prism array with frequency-driven facets and fine edges.',
    icon: '💠',
    pageClass: 'scene-page',
    create: (app, audio, o) => new LensWaveVisualizer(app, audio, o),
  },
  {
    slug: 'plasma',
    label: 'Sound Plasma',
    description: 'A multi-harmonic interference plasma field warped by bass and live waveform energy.',
    icon: '🟣',
    pageClass: 'scene-page',
    create: (app, audio, o) => new PlasmaVisualizer(app, audio, o),
  },
  {
    slug: 'vortex',
    label: 'Harmonic Vortex',
    description: 'A rotating 3D acoustic spiral tunnel streaming spectral depth rings outward.',
    icon: '🌀',
    pageClass: 'scene-page',
    create: (app, audio, o) => new VortexVisualizer(app, audio, o),
  },
  {
    slug: 'metaballs',
    label: 'Liquid Plasma',
    description: 'Organic ferrofluid energy pools that swell, merge, and split with the music.',
    icon: '🫧',
    pageClass: 'scene-page',
    create: (app, audio, o) => new MetaballVisualizer(app, audio, o),
  },
  {
    slug: 'lightning',
    label: 'Tesla Arcs',
    description: 'High-voltage plasma discharges shaped by the live waveform between orbiting poles.',
    icon: '⚡',
    pageClass: 'scene-page',
    create: (app, audio, o) => new LightningVisualizer(app, audio, o),
  },
  {
    slug: 'ripples',
    label: 'Sonic Ripples',
    description: 'Cymatic standing-wave petals and expanding shockwave rings triggered by transients.',
    icon: '◎',
    pageClass: 'scene-page',
    create: (app, audio, o) => new RipplesVisualizer(app, audio, o),
  },
  {
    slug: 'mandala',
    label: 'Mandala Pulse',
    description: 'Eight-fold kaleidoscopic sacred geometry blooming symmetrically to every phrase.',
    icon: '✴️',
    pageClass: 'scene-page',
    create: (app, audio, o) => new KaleidoscopeVisualizer(app, audio, o),
  },
  {
    slug: 'warp',
    label: 'Starfield Warp',
    description: 'Hyperspace starlight streaks and frequency-reactive warp rings accelerating on bass.',
    icon: '✨',
    pageClass: 'scene-page',
    create: (app, audio, o) => new StarfieldWarpVisualizer(app, audio, o),
  },
  {
    slug: 'aurora',
    label: 'Borealis',
    description: 'Shimmering vertical curtains of northern light lifted by logarithmic frequency bands.',
    icon: '🌌',
    pageClass: 'scene-page',
    create: (app, audio, o) => new AuroraVisualizer(app, audio, o),
  },
  {
    slug: 'synthgrid',
    label: 'Horizon Grid',
    description: 'A scrolling 3D perspective floor beneath twin audio mountain ridges and a sliced sun.',
    icon: '🌅',
    pageClass: 'scene-page',
    create: (app, audio, o) => new SynthGridVisualizer(app, audio, o),
  },
  {
    slug: 'flow',
    label: 'Flow Field',
    description: 'Bioluminescent particle currents tracing smooth silk ribbons along a reactive curl field.',
    icon: '🍃',
    pageClass: 'scene-page',
    create: (app, audio, o) => new FlowFieldVisualizer(app, audio, o),
  },
];
