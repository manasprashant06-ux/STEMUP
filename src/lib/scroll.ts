import Lenis from 'lenis';
import { live } from './store';

/**
 * Smooth scroll + chapter progress.
 * Each [data-chapter="n"] element is a keyframe; `live.chapter` is the float position
 * between the keyframes, measured from the centre of each chapter element.
 */
export function startScroll(): () => void {
  // Let phones and touch-first devices use native scrolling. It respects the
  // browser's momentum and avoids trapping a swipe inside nested page panels.
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const lenis = live.reduced || coarsePointer
    ? null
    : new Lenis({
        lerp: 0.11,
        wheelMultiplier: 0.95,
        allowNestedScroll: true,
        prevent: (node) =>
          live.page !== 'home' || Boolean(node.closest('.card, .scrim-full, .occ-list, [data-lenis-prevent]')),
      });
  let raf = 0;
  let keys: Array<{ n: number; y: number }> = [];

  const measure = () => {
    const vh = window.innerHeight;
    keys = Array.from(document.querySelectorAll<HTMLElement>('[data-chapter]'))
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { n: Number(el.dataset.chapter), y: r.top + window.scrollY + r.height / 2 - vh / 2 };
      })
      .sort((a, b) => a.y - b.y);
  };

  let shown = '';
  const update = () => {
    const y = window.scrollY;
    const ch = String(Math.round(live.chapter));
    if (ch !== shown) {
      shown = ch;
      document.documentElement.dataset.ch = ch;
    }
    if (keys.length === 0) return;
    if (y <= keys[0].y) live.chapter = keys[0].n;
    else if (y >= keys[keys.length - 1].y) live.chapter = keys[keys.length - 1].n;
    else {
      for (let i = 0; i < keys.length - 1; i++) {
        const a = keys[i];
        const b = keys[i + 1];
        if (y >= a.y && y <= b.y) {
          live.chapter = a.n + ((y - a.y) / (b.y - a.y)) * (b.n - a.n);
          break;
        }
      }
    }
  };

  const loop = (t: number) => {
    lenis?.raf(t);
    update();
    raf = requestAnimationFrame(loop);
  };

  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(document.body);
  window.addEventListener('resize', measure);
  window.addEventListener('load', measure);
  raf = requestAnimationFrame(loop);

  const onMove = (e: PointerEvent) => {
    live.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    live.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', onMove, { passive: true });

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener('resize', measure);
    window.removeEventListener('load', measure);
    window.removeEventListener('pointermove', onMove);
    lenis?.destroy();
  };
}
