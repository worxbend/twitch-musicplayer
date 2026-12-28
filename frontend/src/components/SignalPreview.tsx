import { For, Switch, Match, createUniqueId } from 'solid-js';
import { rampByName } from '../viz/palette';

/** Compositional studies: SVG only, with no audio clients or WebGL contexts. */
export function SignalPreview(props: { slug: string; ramp?: string }) {
  const id = `signal-${createUniqueId()}`;
  const ink = () => `url(#${id})`;
  const scopeColour = (end: number) => rampByName(props.ramp).css(end);
  const wave = (offset: number, amplitude: number, phase = 0) => Array.from({ length: 121 }, (_, i) => {
    const x = 22 + i * 3.63;
    const envelope = Math.sin(i / 120 * Math.PI);
    const y = offset + Math.sin(i * .085 + phase) * amplitude * envelope + Math.cos(i * .17 + phase) * amplitude * .25 * envelope;
    return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg class="signal-preview" viewBox="0 0 480 240" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2=".4">
          <For each={rampByName(props.ramp).cssStops(10)}>{stop => <stop offset={stop.offset} stop-color={stop.color} />}</For>
        </linearGradient>
        <radialGradient id={`${id}-light`}><stop stop-color="#334e78" stop-opacity=".35" /><stop offset="1" stop-color="#080c18" stop-opacity="0" /></radialGradient>
        <linearGradient id={`${id}-floor`} x2="0" y2="1"><stop stop-color="#a5f3df" stop-opacity=".16" /><stop offset="1" stop-color="#8ed8f8" stop-opacity="0" /></linearGradient>
      </defs>
      <ellipse cx="240" cy="124" rx="226" ry="116" fill={`url(#${id}-light)`} />
      <g stroke="#7692b6" stroke-width=".5" opacity=".2"><path d="M22 200H458M22 120H458M22 40H458" /><path d="M80 24V216M240 24V216M400 24V216" stroke-dasharray="2 7" /></g>
      <Switch>
        <Match when={props.slug === 'bars'}>
          <ellipse cx="240" cy="186" rx="211" ry="29" fill={`url(#${id}-floor)`} />
          <For each={Array.from({ length: 32 }, (_, i) => i)}>{i => {
            const h = 16 + Math.abs(Math.sin(i * .39) * Math.cos(i * .12)) * 100 + 22 * Math.sin(i / 31 * Math.PI);
            const x = 37 + i * 12.8;
            return <g><path d={`M${x} 178v-${h}l8 -4v${h}Z`} fill={ink()} fill-opacity=".75" /><path d={`M${x + 8} ${174 - h}l4 5v${h}l-4 -1Z`} fill={ink()} fill-opacity=".27" /><path d={`M${x} ${168 - h}h8`} stroke={ink()} stroke-width="2" /><path d={`M${x + 3} 187v${h * .18}`} stroke={ink()} stroke-width="6" opacity=".12" /></g>;
          }}</For>
        </Match>
        <Match when={props.slug === 'mirror'}>
          <For each={Array.from({ length: 36 }, (_, i) => i)}>{i => <path d={wave(120, 18 + i * 1.65, i * .16)} stroke={ink()} stroke-width=".85" opacity={.25 + Math.sin(i / 36 * Math.PI) * .6} />}</For>
          <ellipse cx="240" cy="120" rx="185" ry="72" stroke="#a5f3df" stroke-opacity=".18" transform="rotate(-12 240 120)" />
        </Match>
        <Match when={props.slug === 'dots'}>
          <path d="M70 162L136 84 225 112 295 54 359 130 408 77M136 84L184 178 225 112 327 181 359 130" stroke={ink()} opacity=".3" />
          <For each={Array.from({ length: 240 }, (_, i) => i)}>{i => {
            const angle = i * 2.39996;
            const radius = Math.sqrt(i / 240);
            const x = 240 + Math.cos(angle) * radius * 211;
            const y = 120 + Math.sin(angle) * radius * 89;
            return <circle cx={x} cy={y} r={i % 19 === 0 ? 2.8 : i % 5 === 0 ? 1.7 : .9} fill={ink()} opacity={.22 + (i % 7) * .11} />;
          }}</For>
          <For each={[[136, 84], [225, 112], [295, 54], [359, 130]]}>{p => <circle cx={p[0]} cy={p[1]} r="8" stroke="#a5f3df" opacity=".4" />}</For>
        </Match>
        <Match when={props.slug === 'ribbon'}>
          <For each={Array.from({ length: 32 }, (_, i) => i)}>{i => <path d={`M24 ${145 + i * .4}C105 ${155 - i * 2.8} 100 ${28 + i * 2.6} 205 ${89 + i * 1.5}S330 ${205 - i * 5} 456 ${72 + i * 2.6}`} stroke={ink()} stroke-width={i % 8 === 0 ? 2 : .85} opacity={.22 + Math.sin(i / 32 * Math.PI) * .55} />}</For>
          <path d="M24 145C105 155 100 28 205 89S330 205 456 72L456 155C330 50 310 184 205 136S105 66 24 158Z" fill={ink()} fill-opacity=".07" />
        </Match>
        <Match when={props.slug === 'line'}>
          <For each={Array.from({ length: 19 }, (_, i) => i)}>{i => {
            const path = Array.from({ length: 100 }, (_, j) => {
              const x = 28 + j * 4.3;
              const mountain = Math.exp(-Math.pow((j - 38 - i * 1.4) / 18, 2)) * (30 + i * 2.6);
              return `${j ? 'L' : 'M'}${x} ${(50 + i * 7.2 - mountain + Math.sin(j * .13 + i * .23) * 8).toFixed(1)}`;
            }).join(' ');
            return <path d={path} stroke={ink()} stroke-width={i % 5 === 0 ? 1.8 : .8} opacity={.35 + i / 35} />;
          }}</For>
        </Match>
        <Match when={props.slug === 'lens'}>
          <For each={Array.from({ length: 13 }, (_, i) => i)}>{i => {
            const x = 48 + i * 31;
            const y = 116 + Math.sin(i * .65) * 21;
            const h = 26 + Math.sin(i / 12 * Math.PI) * 39;
            return <g stroke={ink()} stroke-width=".9"><path d={`M${x} ${y - h}l25 ${h - 9}-25 ${h + 9}-25 -${h - 9}Z`} fill={ink()} fill-opacity=".12" /><path d={`M${x} ${y - h}v${h * 2}M${x - 25} ${y + 9}l50 -18M${x} ${y}l25 -9`} opacity=".65" /><path d={`M${x - 25} ${y + 9}L${x} ${y}l0 ${h}`} fill={ink()} fill-opacity=".13" /></g>;
          }}</For>
        </Match>
        <Match when={props.slug === 'plasma'}>
          <For each={Array.from({ length: 42 }, (_, i) => i)}>{i => {
            const col = i % 7;
            const row = Math.floor(i / 7);
            const cx = 62 + col * 59 + Math.sin(row * 1.4) * 14;
            const cy = 38 + row * 33 + Math.cos(col * 1.1) * 10;
            const r = 18 + (Math.sin(col * 0.9 + row * 1.3) * 0.5 + 0.5) * 24;
            return <circle cx={cx} cy={cy} r={r} fill={ink()} fill-opacity={0.08 + ((i * 7) % 10) * 0.022} />;
          }}</For>
          <For each={[68, 108, 148, 184]}>{y => <path d={wave(y, 18, y * 0.06)} stroke={ink()} stroke-width="1.35" opacity=".7" />}</For>
          <circle cx="240" cy="120" r="24" stroke={ink()} stroke-width="1.4" opacity=".8" />
        </Match>
        <Match when={props.slug === 'vortex'}>
          <For each={Array.from({ length: 12 }, (_, i) => i)}>{i => {
            const r = 14 + i * 14.5;
            const pts = Array.from({ length: 49 }, (_, k) => {
              const a = (k / 48) * Math.PI * 2 + i * 0.24;
              const mod = 1 + Math.sin(a * 4 + i * 0.6) * 0.09;
              return `${k ? 'L' : 'M'}${(240 + Math.cos(a) * r * 1.35 * mod).toFixed(1)} ${(120 + Math.sin(a) * r * 0.65 * mod).toFixed(1)}`;
            }).join(' ');
            return <path d={pts} stroke={ink()} stroke-width={0.7 + i * 0.11} opacity={0.22 + i * 0.06} />;
          }}</For>
        </Match>
        <Match when={props.slug === 'metaballs'}>
          <For each={[[155, 118, 46], [228, 105, 54], [295, 132, 48], [348, 108, 34], [190, 148, 32]]}>{b => (
            <g>
              <circle cx={b[0]} cy={b[1]} r={b[2]} fill={ink()} fill-opacity=".16" stroke={ink()} stroke-width="1.3" opacity=".82" />
              <circle cx={b[0]} cy={b[1]} r={b[2] * 0.56} fill={ink()} fill-opacity=".22" stroke={ink()} stroke-width="1" opacity=".65" />
            </g>
          )}</For>
          <path d="M128 118C164 62 218 52 262 84S342 74 374 114C386 154 328 182 276 168S184 188 142 156Z" stroke={ink()} stroke-width="1.6" opacity=".72" />
        </Match>
        <Match when={props.slug === 'lightning'}>
          <path d="M46 132L96 104 128 136 174 82 218 142 262 76 312 138 358 92 402 126 438 106" stroke={ink()} stroke-width="6" opacity=".18" stroke-linejoin="round" />
          <path d="M46 132L96 104 128 136 174 82 218 142 262 76 312 138 358 92 402 126 438 106" stroke={ink()} stroke-width="1.9" stroke-linejoin="round" />
          <path d="M174 82L196 52 214 60M262 76L284 44 302 55M312 138L332 176 350 168" stroke={ink()} stroke-width="1.1" opacity=".7" />
          <For each={[[46, 132], [174, 82], [262, 76], [438, 106]]}>{p => <circle cx={p[0]} cy={p[1]} r="5" fill={ink()} opacity=".75" />}</For>
        </Match>
        <Match when={props.slug === 'ripples'}>
          <For each={[26, 46, 68, 92, 118, 146]}>{r => {
            const pts = Array.from({ length: 65 }, (_, k) => {
              const a = (k / 64) * Math.PI * 2;
              const petal = 1 + Math.cos(a * 6 + r * 0.04) * 0.08;
              return `${k ? 'L' : 'M'}${(240 + Math.cos(a) * r * 1.38 * petal).toFixed(1)} ${(120 + Math.sin(a) * r * 0.66 * petal).toFixed(1)}`;
            }).join(' ');
            return <path d={pts} stroke={ink()} stroke-width="1.25" opacity={0.85 - r * 0.004} />;
          }}</For>
          <circle cx="240" cy="120" r="14" fill={ink()} fill-opacity=".28" stroke={ink()} stroke-width="1.2" />
        </Match>
        <Match when={props.slug === 'mandala'}>
          <For each={Array.from({ length: 8 }, (_, i) => i)}>{i => {
            const a = (i / 8) * Math.PI * 2;
            const c = Math.cos(a), s = Math.sin(a);
            const c1 = Math.cos(a - 0.28), s1 = Math.sin(a - 0.28);
            const c2 = Math.cos(a + 0.28), s2 = Math.sin(a + 0.28);
            return <path d={`M${(240 + c * 18).toFixed(1)} ${(120 + s * 18).toFixed(1)}L${(240 + c1 * 62).toFixed(1)} ${(120 + s1 * 62).toFixed(1)} ${(240 + c * 96).toFixed(1)} ${(120 + s * 96).toFixed(1)} ${(240 + c2 * 62).toFixed(1)} ${(120 + s2 * 62).toFixed(1)}Z`} fill={ink()} fill-opacity=".14" stroke={ink()} stroke-width="1.15" opacity=".82" />;
          }}</For>
          <circle cx="240" cy="120" r="96" stroke={ink()} stroke-width="1" opacity=".4" stroke-dasharray="4 4" />
          <circle cx="240" cy="120" r="16" fill={ink()} fill-opacity=".35" stroke={ink()} stroke-width="1.2" />
        </Match>
        <Match when={props.slug === 'warp'}>
          <For each={Array.from({ length: 48 }, (_, i) => i)}>{i => {
            const a = i * 2.39996;
            const r0 = 18 + (i % 7) * 14;
            const r1 = r0 + 26 + (i % 5) * 12;
            return <line x1={240 + Math.cos(a) * r0 * 1.4} y1={120 + Math.sin(a) * r0 * 0.72} x2={240 + Math.cos(a) * r1 * 1.4} y2={120 + Math.sin(a) * r1 * 0.72} stroke={ink()} stroke-width={1 + (i % 3) * 0.5} opacity={0.35 + (i % 5) * 0.13} stroke-linecap="round" />;
          }}</For>
          <ellipse cx="240" cy="120" rx="58" ry="34" stroke={ink()} stroke-width="1.2" opacity=".65" />
          <ellipse cx="240" cy="120" rx="112" ry="64" stroke={ink()} stroke-width="1" opacity=".42" />
        </Match>
        <Match when={props.slug === 'aurora'}>
          <For each={Array.from({ length: 30 }, (_, i) => i)}>{i => {
            const x = 36 + i * 14;
            const base = 172 + Math.sin(i * 0.35) * 20;
            const h = 58 + Math.sin(i * 0.55) * 32 + Math.cos(i * 0.25) * 20;
            return <line x1={x} y1={base} x2={x} y2={base - h} stroke={ink()} stroke-width="3.2" opacity={0.22 + Math.sin(i / 29 * Math.PI) * 0.52} stroke-linecap="round" />;
          }}</For>
          <path d={wave(172, 18, 0.4)} stroke={ink()} stroke-width="2" opacity=".88" />
          <path d={wave(145, 22, 1.8)} stroke={ink()} stroke-width="1.3" opacity=".55" />
        </Match>
        <Match when={props.slug === 'synthgrid'}>
          <For each={[0, 1, 2, 3, 4, 5]}>{s => {
            const y = 44 + s * 14;
            const dy = (y - 96) / 56;
            const w = Math.sqrt(Math.max(0, 1 - dy * dy)) * 56;
            return <rect x={240 - w} y={y} width={w * 2} height={9 - s * 0.7} fill={ink()} opacity={0.85 - s * 0.08} />;
          }}</For>
          <path d="M24 134L66 96 108 118 148 84 188 134 292 134 332 88 372 118 416 94 456 134" fill={ink()} fill-opacity=".16" stroke={ink()} stroke-width="1.4" />
          <For each={[142, 154, 170, 190, 214]}>{y => <line x1="24" y1={y} x2="456" y2={y} stroke={ink()} stroke-width="1" opacity=".5" />}</For>
          <For each={[-3, -2, -1, 0, 1, 2, 3]}>{k => <line x1={240 + k * 34} y1="134" x2={240 + k * 82} y2="220" stroke={ink()} stroke-width="1" opacity=".45" />}</For>
        </Match>
        <Match when={props.slug === 'flow'}>
          <For each={Array.from({ length: 18 }, (_, i) => i)}>{i => {
            const y0 = 38 + (i % 6) * 32;
            const x0 = 30 + Math.floor(i / 6) * 130;
            const d = `M${x0} ${y0}C${x0 + 48} ${y0 - 24} ${x0 + 78} ${y0 + 28} ${x0 + 130} ${y0 + Math.sin(i) * 18}`;
            return <g><path d={d} stroke={ink()} stroke-width="1.5" opacity={0.35 + (i % 5) * 0.13} stroke-linecap="round" /><circle cx={x0 + 130} cy={y0 + Math.sin(i) * 18} r="2.2" fill={ink()} opacity=".85" /></g>;
          }}</For>
        </Match>
        <Match when={props.slug === 'spectrum'}>
          <rect x="26" y="35" width="428" height="165" rx="12" stroke="#6a8ba4" stroke-opacity=".35" />
          <For each={[60, 90, 120, 150, 180]}>{y => <path d={`M38 ${y}H442`} stroke="#a5f3df" stroke-opacity=".1" />}</For>
          <path d={wave(117, 38, 2)} stroke={scopeColour(0)} stroke-width="7" opacity=".08" /><path d={wave(117, 38, 2)} stroke={scopeColour(0)} stroke-width="1.7" />
          <path d={wave(139, 21, 2.8)} stroke={scopeColour(1)} stroke-width="1" opacity=".6" />
          <rect x="338" y="48" width="102" height="76" rx="6" fill="#080c18" stroke="#354d60" />
          <path d={Array.from({ length: 180 }, (_, i) => `${i ? 'L' : 'M'}${389 + Math.sin(i / 179 * Math.PI * 6) * 35} ${86 + Math.sin(i / 179 * Math.PI * 4 + .6) * 27}`).join(' ')} stroke={scopeColour(0)} stroke-width="1" />
          <path d="M43 185h25m8 0h9m14 0h9" stroke={scopeColour(1)} stroke-width="2" />
        </Match>
        <Match when={true}>
          <For each={Array.from({ length: 45 }, (_, i) => i)}>{i => <path d={`M${(i * 73) % 480} ${(i * 31) % 220}l-5 13`} stroke="#8ed8f8" stroke-opacity={.08 + (i % 3) * .05} />}</For>
          <ellipse cx="240" cy="120" rx="159" ry="62" transform="rotate(-22 240 120)" stroke="#a5f3df" stroke-opacity=".4" />
          <circle cx="240" cy="120" r="77" fill="#0c1323" stroke="#4f6b85" />
          <For each={[32, 39, 46, 53, 60, 67, 72]}>{r => <circle cx="240" cy="120" r={r} stroke="#8ed8f8" stroke-opacity=".14" />}</For>
          <circle cx="240" cy="120" r="24" fill={ink()} fill-opacity=".5" /><circle cx="240" cy="120" r="5" fill="#080c18" />
          <circle cx="369" cy="68" r="5" fill="#ff9a88" /><path d="M325 45l-12 78-38 27" stroke="#c5d3e4" stroke-width="3" stroke-linecap="round" />
        </Match>
      </Switch>
    </svg>
  );
}
