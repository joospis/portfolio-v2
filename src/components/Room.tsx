import { onSettled } from 'solid-js';
import './Room.css';

export type RoomProps = {
  /** Wallpaper tile, served from public/, e.g. "/wallpapers/blue.webp". */
  wallpaper: string;
};

/**
 * One room of the house: for now just its wallpaper, tiled.
 *
 * The room is opaque and sits above the sky, so the drifting clouds stop at
 * its edge. Its top fades in from white, and the fade shrinks away as the
 * room scrolls up, leaving only wallpaper once its top reaches the top of
 * the screen. Where supported that is a CSS scroll-driven animation;
 * elsewhere a scroll listener sets --fade.
 */
export default function Room(props: RoomProps) {
  let room!: HTMLElement;

  onSettled(() => {
    if (CSS.supports('animation-timeline: view()')) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      // 1 with the room's top at the bottom of the screen, 0 at the top.
      const fade = room.getBoundingClientRect().top / window.innerHeight;
      room.style.setProperty('--fade', `${Math.min(1, Math.max(0, fade))}`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  });

  return (
    <section
      class="room"
      ref={room}
      style={{ '--wallpaper': `url("${props.wallpaper}")` }}
    />
  );
}
