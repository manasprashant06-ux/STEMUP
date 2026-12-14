import { useEffect } from 'react';
import { live, useStore } from './store';

interface PageCfg {
  /** Used by the room to decide how calm to be (see Room.tsx). */
  page: string;
  /** Which camera shot (0 hero, 1 desk close-up, 2 top-down, 3 low front view, 4 finale). */
  chapter: number;
  shiftX?: number;
  shiftY?: number;
  zoom?: number;
  lit?: boolean | null;
}

/** Points the shared 3D room at what this page needs, and puts it back on the way out. */
export function usePage(cfg: PageCfg) {
  const { page, chapter, shiftX = 0, shiftY = 0, zoom = 1, lit = null } = cfg;
  useEffect(() => {
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event('resize')); // drop the home page's chapter keys
    live.page = page;
    live.chapter = chapter;
    live.shiftX = shiftX;
    live.shiftY = shiftY;
    live.zoom = zoom;
    live.lit = lit;
    return () => {
      live.page = 'home';
      live.shiftX = 0;
      live.shiftY = 0;
      live.zoom = 1;
      live.lit = null;
      live.mobileRoomFocus = false;
      live.fx.phase = 'idle';
      useStore.getState().clear();
    };
  }, [page, chapter, shiftX, shiftY, zoom, lit]);
}
