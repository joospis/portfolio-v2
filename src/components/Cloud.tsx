import { onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import './Cloud.css';

/**
 * Realistic cloud, after Beau Jackson's CSS-Tricks article
 * "Drawing Realistic Clouds with SVG and CSS": soft blurred shapes roughened
 * by an SVG filter (fractal noise feeding a displacement map).
 *
 * The article applies that filter live to box-shadows, which browsers re-run
 * whenever the cloud moves (Firefox does it on the CPU, so moving clouds
 * crawl). Here the same recipe is built as a standalone SVG and drawn ONCE
 * per seed into a bitmap, cached and shared by every cloud with that seed;
 * after that a cloud is just an <img>, cheap to move and free to spawn.
 *
 * Puffs: a row of medium ones forms a flattish base, and a few larger ones
 * build the domed top. Their sizes and positions come from `seed`, so each
 * seed gives both a different outline and different noise.
 *
 * Three layers give depth: a bright silhouette, grey-blue shading on the
 * underside, and a sunlit highlight on top.
 *
 * Everything is drawn in a 500 × 275 reference box and scaled to `width` /
 * `height`, so a seed looks the same at any size.
 */

const REF_W = 500;
const REF_H = 275;
const BASE_FREQUENCY = 0.012;
/** Room around the box for blur and displacement, in reference px. */
const PAD = 175;
/**
 * Bitmap pixels per reference px, so the cached box is 500 px wide. Clouds
 * are soft, so scaling that up for bigger clouds still looks right.
 */
const RESOLUTION = 1;

type Puff = { x: number; y: number; d: number; top: boolean };

type Layer = {
  /** Which puffs this layer draws. */
  puffs: 'all' | 'base' | 'top';
  /** Shift and resize of each puff, in reference px. */
  dy: number;
  grow: number;
  /** Blur radius, as for a CSS box-shadow. */
  blur: number;
  color: string;
  octaves: number;
  /** Displacement strength, in reference px. */
  scale: number;
};

const LAYERS: Layer[] = [
  // Silhouette: every puff, bright, most ragged edge.
  { puffs: 'all', dy: 0, grow: 20, blur: 28, color: 'rgba(255, 255, 255, 0.7)', octaves: 4, scale: 170 },
  // Underside shading: base puffs, lowered and shrunk to stay inside the silhouette.
  { puffs: 'base', dy: 20, grow: -25, blur: 40, color: 'rgba(150, 162, 178, 0.27)', octaves: 2, scale: 150 },
  // Sunlit tops of the big puffs.
  { puffs: 'top', dy: -20, grow: -45, blur: 35, color: 'rgba(255, 255, 255, 0.5)', octaves: 2, scale: 100 },
];

/** Small seeded PRNG (mulberry32), so a seed always gives the same cloud. */
function random(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Puff layout in the 500 × 275 reference box. */
function puffs(seed: number): Puff[] {
  const r = random(seed);
  const between = (lo: number, hi: number) => lo + r() * (hi - lo);
  const out: Puff[] = [];

  // Base: overlapping medium puffs on one line, for a flattish bottom.
  const baseCount = 4 + Math.floor(r() * 2);
  for (let i = 0; i < baseCount; i++) {
    const t = i / (baseCount - 1);
    out.push({ x: 90 + t * 320 + between(-15, 15), y: 190 + between(-10, 8), d: between(110, 150), top: false });
  }

  // Top: a few big puffs, the largest off-centre, smaller toward the ends.
  const topCount = 2 + Math.floor(r() * 2);
  const peak = between(0.3, 0.7);
  for (let i = 0; i < topCount; i++) {
    const t = topCount === 1 ? 0.5 : i / (topCount - 1);
    const x = 170 + t * 160 + between(-20, 20);
    const nearPeak = 1 - Math.min(1, Math.abs(t - peak) * 1.6);
    out.push({ x, y: 140 - nearPeak * 30 + between(-10, 10), d: 140 + nearPeak * 90 + between(-15, 15), top: true });
  }

  return out;
}

/** The whole cloud as an SVG document, in reference units. */
function cloudSvg(seed: number, pixelWidth: number, pixelHeight: number) {
  const layout = puffs(seed);
  const vw = REF_W + PAD * 2;
  const vh = REF_H + PAD * 2;

  const layers = LAYERS.map((layer, i) => {
    const circles = layout
      .filter((p) => layer.puffs === 'all' || (layer.puffs === 'top') === p.top)
      .map((p) => `<circle cx='${p.x}' cy='${p.y + layer.dy}' r='${Math.max(0, (p.d + layer.grow) / 2)}'/>`)
      .join('');
    return (
      `<filter id='f${i}' filterUnits='userSpaceOnUse' x='${-PAD}' y='${-PAD}' width='${vw}' height='${vh}' color-interpolation-filters='sRGB'>` +
      // A box-shadow's blur radius is twice the Gaussian's standard deviation.
      `<feGaussianBlur stdDeviation='${layer.blur / 2}' result='soft'/>` +
      `<feTurbulence type='fractalNoise' baseFrequency='${BASE_FREQUENCY}' numOctaves='${layer.octaves}' seed='${seed}' result='noise'/>` +
      `<feDisplacementMap in='soft' in2='noise' scale='${layer.scale}'/>` +
      `</filter>` +
      `<g filter='url(#f${i})' fill='${layer.color}'>${circles}</g>`
    );
  }).join('');

  return (
    `<svg xmlns='http://www.w3.org/2000/svg' width='${pixelWidth}' height='${pixelHeight}' ` +
    `viewBox='${-PAD} ${-PAD} ${vw} ${vh}' preserveAspectRatio='none'>${layers}</svg>`
  );
}

/**
 * Renders run one at a time, a frame apart, so a batch of new seeds never
 * stalls the page in one long task.
 */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task);
  queue = run.catch(() => {}).then(() => new Promise((done) => requestAnimationFrame(done)));
  return run;
}

async function render(seed: number): Promise<string> {
  const width = Math.round((REF_W + PAD * 2) * RESOLUTION);
  const height = Math.round((REF_H + PAD * 2) * RESOLUTION);
  const svgUrl = URL.createObjectURL(new Blob([cloudSvg(seed, width, height)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = svgUrl;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(img, 0, 0, width, height);
    const png = await new Promise<Blob | null>((done) => canvas.toBlob(done));
    if (!png) throw new Error('Cloud render failed');
    return URL.createObjectURL(png);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

const cache = new Map<number, Promise<string>>();

/** Bitmap URL for a seed, rendered on first request and then reused. */
export function cloudImage(seed: number): Promise<string> {
  let url = cache.get(seed);
  if (!url) {
    url = enqueue(() => render(seed));
    cache.set(seed, url);
  }
  return url;
}

export type CloudProps = {
  /** Width of the cloud's box in px. Default 500. */
  width?: number;
  /** Height of the cloud's box in px. Default 55% of width. */
  height?: number;
  /** Shape seed: each value gives a different outline and texture. Default 0. */
  seed?: number;
  /** Mirror horizontally, for variety from the same seed. */
  flip?: boolean;
  class?: string;
  style?: JSX.CSSProperties;
};

/**
 * The cloud's box is `width` × `height`; its soft edges spill past the box
 * on every side, like the original box-shadow version. The seed is read once,
 * when the cloud mounts.
 */
export default function Cloud(props: CloudProps) {
  let img!: HTMLImageElement;
  const w = () => props.width ?? REF_W;
  const h = () => props.height ?? w() * (REF_H / REF_W);
  const padX = () => (PAD / REF_W) * w();
  const padY = () => (PAD / REF_H) * h();

  onSettled(() => {
    let alive = true;
    cloudImage(props.seed ?? 0).then((url) => {
      if (alive) img.src = url;
    });
    return () => {
      alive = false;
    };
  });

  return (
    <div
      class={['cloud', props.class]}
      style={{ width: `${w()}px`, height: `${h()}px`, ...props.style }}
      aria-hidden="true"
    >
      <img
        ref={img}
        class={['cloud__image', { 'cloud__image--flip': props.flip }]}
        alt=""
        onLoad={(e) => e.currentTarget.classList.add('cloud__image--ready')}
        style={{
          left: `${-padX()}px`,
          top: `${-padY()}px`,
          width: `${w() + padX() * 2}px`,
          height: `${h() + padY() * 2}px`,
        }}
      />
    </div>
  );
}
