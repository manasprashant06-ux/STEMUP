import { create } from 'zustand';

interface State {
  selected: number[];
  hovered: number | null;
  durKey: string;
  smartBoard: boolean;
  webgl: boolean;
  ready: boolean;
  toggle: (i: number) => void;
  clear: () => void;
  setHovered: (i: number | null) => void;
  setDur: (k: string) => void;
  setSmartBoard: (v: boolean) => void;
  setWebgl: (v: boolean) => void;
  setReady: (v: boolean) => void;
}

export const useStore = create<State>((set, get) => ({
  selected: [],
  hovered: null,
  durKey: '2h',
  smartBoard: true,
  webgl: true,
  ready: false,
  toggle: (i) => {
    const s = get().selected;
    set({ selected: s.includes(i) ? s.filter((x) => x !== i) : [...s, i].slice(-48) });
  },
  clear: () => set({ selected: [] }),
  setHovered: (i) => set({ hovered: i }),
  setDur: (k) => set({ durKey: k }),
  setSmartBoard: (v) => set({ smartBoard: v }),
  setWebgl: (v) => set({ webgl: v }),
  setReady: (v) => set({ ready: v }),
}));

/** Non-reactive values read every frame by the 3D scene. */
export const live = {
  chapter: 0, // float: 0 = hero, 1 = plug in, 2 = whole room, 3 = weekends, 4 = finale
  pointer: { x: 0, y: 0 },
  page: 'home' as string,
  /** Force the room lit or dark regardless of scroll chapter (null = follow the chapter). */
  lit: null as null | boolean,
  /** Extra scene shift (fractions of width / height) so the page's panel never covers the room. */
  shiftX: 0,
  shiftY: 0,
  /** Full-screen mobile/iPad seat picker mode: centers the entire 3D classroom with no card covering it. */
  mobileRoomFocus: false,
  /** Camera distance multiplier (1 = default). */
  zoom: 1,
  /** Drives the 3D booking effects: loading wave, held pulse, coins, confetti, decline shake. */
  fx: { phase: 'idle' as 'idle' | 'loading' | 'hold' | 'paying' | 'paid' | 'failed', t0: 0 },
  shake: 0,
  reduced: typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
};
