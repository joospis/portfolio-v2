import { createSignal, For, onSettled } from 'solid-js';
import Cloud from './Cloud';
import './DriftingClouds.css';

/**
 * Randomly generated clouds drifting left to right across their container.
 *
 * Each cloud gets a random size, shape seed, height and speed. Size stands
 * in for distance: small clouds are fainter, slower and sit behind big ones.
 * When a cloud leaves the screen it is replaced by a fresh random one, so the
 * sky rarely repeats. Shapes come from a small pool of seeds, each rendered
 * once and cached (see Cloud), then varied by size and mirroring, so
 * spawning a cloud costs nothing after the first few.
 *
 * Scrolling has parallax: clouds lag behind the page, near ones a little
 * (75% of the page's rate) and far ones a lot (20%). Where supported it is a
 * CSS scroll-driven animation, which runs in step with scrolling off the main
 * thread; elsewhere a scroll listener feeds a CSS variable.
 */

/** Shape seeds to draw from: each is rendered once, then reused. */
const SEEDS = [3, 7, 12, 23, 31, 42, 58, 77];

type Drifter = {
  id: number;
  seed: number;
  flip: boolean;
  width: number;
  /** Vertical position, in vh from the top of the container. */
  top: number;
  /** 0 = far away, 1 = close. */
  depth: number;
  /** Seconds to cross the screen. */
  duration: number;
  /** Negative delay starts the cloud part-way across. */
  delay: number;
};

export type DriftingCloudsProps = {
  /** Clouds on screen at once. Default: one per 220px of container width, at least 5. */
  count?: number;
  /** Smallest and largest cloud width in px. Default 550 and 1300. */
  minWidth?: number;
  maxWidth?: number;
  /** Drift speed in px per second for the nearest clouds. Default 22. */
  speed?: number;
};

export default function DriftingClouds(props: DriftingCloudsProps) {
  const [clouds, setClouds] = createSignal<Drifter[]>([]);
  let container!: HTMLDivElement;
  let nextId = 0;

  const spawn = (midway: boolean): Drifter => {
    const min = props.minWidth ?? 550;
    const max = props.maxWidth ?? 1300;
    const depth = Math.random();
    const width = min + depth * (max - min);
    // Far clouds drift slower, for a parallax feel.
    const speed = (props.speed ?? 22) * (0.35 + 0.65 * depth);
    // Distance from fully off the left edge to fully off the right edge; the
    // cloud's ragged edges spill ~40% past its box on each side.
    const travel = container.clientWidth + width * 1.8;
    const duration = travel / speed;
    return {
      id: nextId++,
      seed: SEEDS[Math.floor(Math.random() * SEEDS.length)],
      flip: Math.random() < 0.5,
      width,
      top: -10 + Math.random() * 70,
      depth,
      duration,
      delay: midway ? -Math.random() * duration : 0,
    };
  };

  const replace = (id: number) => {
    setClouds((list) => list.map((c) => (c.id === id ? spawn(false) : c)));
  };

  onSettled(() => {
    // Parallax. Scroll-driven version: CSS only needs the scroll length.
    // Fallback: publish the scroll position every frame.
    const scrollDriven = CSS.supports('animation-timeline: scroll()');
    let frame = 0;
    const update = () => {
      frame = 0;
      const root = document.documentElement;
      if (scrollDriven) {
        container.style.setProperty('--scroll-max', `${root.scrollHeight - root.clientHeight}px`);
      } else {
        container.style.setProperty('--scroll-y', `${window.scrollY}px`);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    const resize = new ResizeObserver(schedule);
    resize.observe(document.body);
    if (!scrollDriven) window.addEventListener('scroll', schedule, { passive: true });

    const count = props.count ?? Math.max(8, Math.ceil(container.clientWidth / 220));
    // Start the first batch already spread across the sky.
    setClouds(Array.from({ length: count }, () => spawn(true)));

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener('scroll', schedule);
    };
  });

  return (
    <div class="drifting-clouds" ref={container} aria-hidden="true">
      <For each={clouds()}>
        {(cloud) => (
          // Two layers, one animation each: the outer one carries the
          // scroll parallax, the inner one the timed drift. Kept apart, the
          // motion is smoother. (Firefox still flickers slightly on scroll,
          // a little more than with one layer: see issue #1.)
          <div
            class="drifting-clouds__cloud"
            style={{
              top: `${cloud.top}vh`,
              // Every cloud is pushed down by part of the scroll distance:
              // 25% for the nearest (they move at 75% of the page's rate,
              // so they separate from the title) up to 80% for the farthest.
              '--lag': 0.25 + 0.55 * (1 - cloud.depth),
              opacity: 0.55 + Math.max(0.45 * -cloud.depth, 0.25),
              'z-index': Math.round(cloud.depth * 100),
            }}
          >
            <div
              class="drifting-clouds__drift"
              style={{
                '--cloud-width': `${cloud.width}px`,
                '--drift-duration': `${cloud.duration}s`,
                '--drift-delay': `${cloud.delay}s`,
              }}
              onAnimationEnd={(e) => {
                if (e.animationName === 'cloud-drift') replace(cloud.id);
              }}
            >
              <Cloud width={cloud.width} seed={cloud.seed} flip={cloud.flip} />
            </div>
          </div>
        )}
      </For>
    </div>
  );
}
