import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { live } from '../lib/store';

const damp = THREE.MathUtils.damp;
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

// One keyframe per chapter: hero, plug in, teach/classes, weekends, finale.
const POS = [
  [12.8, 13.6, 16.8],
  [0.0, 1.75, 2.0],
  [0.4, 10.6, 9.6],
  [0.0, 6.4, 11.8],
  [0.0, 8.4, 13.2],
].map((p) => new THREE.Vector3(...p));
const TGT = [
  [0.0, -0.3, 0.3],
  [-1.0, 0.62, -1.0],
  [0.3, 0.4, -2.2],
  [0.0, 0.5, -2.6],
  [0.0, 0.4, 0.0],
].map((p) => new THREE.Vector3(...p));

// Portrait mobile framing: keeps each chapter's 3D focus (focus desk cable, Smart Board + tutor, stage) centered in the lower half.
const POS_PORTRAIT = [
  [10.8, 12.6, 15.2],
  [-0.55, 2.75, 2.35],
  [-2.35, 6.2, 3.85],
  [0.0, 7.6, 11.2],
  [0.0, 9.6, 13.8],
].map((p) => new THREE.Vector3(...p));
const TGT_PORTRAIT = [
  [0.0, 0.2, 0.1],
  [-1.05, 0.58, -1.35],
  [1.55, 0.85, -4.3],
  [0.0, 0.55, -2.5],
  [0.0, 0.3, 0.0],
].map((p) => new THREE.Vector3(...p));

// Horizontal scene offset per chapter (fraction of width), desktop only: text sits opposite.
const OFF_X = [-0.2, -0.13, -0.08, 0.13, 0];
// Vertical offset per chapter (fraction of height), portrait only: text card sits on top, scene below.
const OFF_Y = [-0.18, -0.21, -0.23, -0.22, -0.02];

function sample(arr: number[], c: number) {
  const i = Math.min(Math.floor(c), arr.length - 2);
  const f = THREE.MathUtils.clamp(c - i, 0, 1);
  return arr[i] + (arr[i + 1] - arr[i]) * (f * f * (3 - 2 * f));
}

const BOOK_POS = new THREE.Vector3(0.0, 16.8, 15.0);
const BOOK_TGT = new THREE.Vector3(0.0, 0.35, 0.25);

export function CameraRig() {
  const { camera, size } = useThree();
  const posCurve = useMemo(() => new THREE.CatmullRomCurve3(POS, false, 'catmullrom', 0.5), []);
  const tgtCurve = useMemo(() => new THREE.CatmullRomCurve3(TGT, false, 'catmullrom', 0.5), []);
  const posPortraitCurve = useMemo(() => new THREE.CatmullRomCurve3(POS_PORTRAIT, false, 'catmullrom', 0.5), []);
  const tgtPortraitCurve = useMemo(() => new THREE.CatmullRomCurve3(TGT_PORTRAIT, false, 'catmullrom', 0.5), []);
  const state = useRef({ zoom: 1, c: 0, px: 0, py: 0, offX: 0, offY: 0, orbit: 0, book: 0 });
  const p = useMemo(() => new THREE.Vector3(), []);
  const t = useMemo(() => new THREE.Vector3(), []);
  const pPort = useMemo(() => new THREE.Vector3(), []);
  const tPort = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);

  useFrame((s, delta) => {
    const dt = Math.min(delta, 0.05);
    const st = state.current;
    const reduced = live.reduced;
    const aspect = size.width / size.height;
    const portrait = aspect < 1.1;
    const isRoomView = live.page === 'book' || live.page === 'room' || live.page === 'bookings' || live.page === 'events';
    st.c = damp(st.c, live.chapter, reduced ? 30 : portrait ? 6.5 : 3.4, dt);
    st.book = damp(st.book, isRoomView ? 1 : 0, reduced ? 30 : 4.5, dt);
    st.px = damp(st.px, reduced ? 0 : live.pointer.x, 3, dt);
    st.py = damp(st.py, reduced ? 0 : live.pointer.y, 3, dt);

    const u = THREE.MathUtils.clamp(st.c / 4, 0, 1);
    posCurve.getPoint(u, p);
    tgtCurve.getPoint(u, t);
    if (portrait) {
      const portraitMix = THREE.MathUtils.smoothstep(1.1 - aspect, 0, 0.45);
      posPortraitCurve.getPoint(u, pPort);
      tgtPortraitCurve.getPoint(u, tPort);
      p.lerp(pPort, portraitMix);
      t.lerp(tPort, portraitMix);
    }
    if (st.book > 0.001) {
      p.lerp(BOOK_POS, st.book);
      t.lerp(BOOK_TGT, st.book);
    }

    // Widen portrait FOV gently on Home so horizontal framing doesn't clip edges, while keeping /book & /room at 32°.
    const persp = camera as THREE.PerspectiveCamera;
    const targetFov = 32 + (1 - st.book) * (portrait ? THREE.MathUtils.clamp((1.05 - aspect) * 28, 0, 17) : 0);
    if (Math.abs(persp.fov - targetFov) > 0.05) {
      persp.fov = targetFov;
      persp.updateProjectionMatrix();
    }

    // Pull back on narrow screens so the whole room still fits.
    const baseFit = portrait ? 1 + (1.05 / Math.max(aspect, 0.42) - 1) * 0.22 : 1;
    const focusedFit = Math.max(1, 0.82 / Math.max(aspect, 0.38));
    const bookFit = live.mobileRoomFocus ? focusedFit : portrait ? 1 + (1.1 / Math.max(aspect, 0.4) - 1) * 0.65 : 1;
    const fit = THREE.MathUtils.lerp(baseFit, bookFit, st.book);
    st.zoom = damp(st.zoom, live.mobileRoomFocus ? 1 : live.zoom, 4, dt);
    p.sub(t).multiplyScalar(fit * st.zoom).add(t);

    // Gentle orbit: idle sway in the hero, slow continuous drift in the finale (delta-based so it never snaps).
    const time = s.clock.elapsedTime;
    const finale = smooth(3.55, 4, st.c) * (1 - st.book);
    if (finale > 0.01 && !reduced) {
      st.orbit += 0.025 * finale * dt;
    } else {
      st.orbit = Math.atan2(Math.sin(st.orbit), Math.cos(st.orbit));
      st.orbit = damp(st.orbit, 0, 2.5, dt);
    }
    const heroSway = reduced ? 0 : Math.sin(time * 0.3) * (portrait ? 0.04 : 0.07) * (1 - smooth(0, 0.8, st.c)) * (1 - st.book);
    const angle = heroSway + st.orbit + st.px * -0.05 * (1 - smooth(0.5, 1.2, st.c)) * (1 - st.book);
    const dx = p.x - t.x;
    const dz = p.z - t.z;
    p.x = t.x + dx * Math.cos(angle) + dz * Math.sin(angle);
    p.z = t.z - dx * Math.sin(angle) + dz * Math.cos(angle);
    p.y += st.py * -0.35 * (1 - smooth(0.5, 1.2, st.c)) * (1 - st.book);

    // Decline shake, decays on its own.
    if (live.shake > 0.001) {
      live.shake *= Math.exp(-4.5 * dt);
      if (!reduced) {
        p.x += Math.sin(time * 70) * 0.09 * live.shake;
        p.y += Math.cos(time * 63) * 0.06 * live.shake;
      }
    }
    camera.position.copy(p);
    look.copy(t);
    camera.lookAt(look);

    // Shift the scene to make room for the copy.
    const w = size.width;
    const h = size.height;
    const curveTx = portrait ? 0 : (sample(OFF_X, st.c) + live.shiftX) * w;
    const curveTy = portrait ? (sample(OFF_Y, st.c) + live.shiftY) * h : 0;
    const bookTx = live.mobileRoomFocus || portrait ? 0 : (live.shiftX || 0.21) * w;
    const bookTy = live.mobileRoomFocus ? 0 : portrait ? (live.shiftY || 0.25) * h : 0;
    const tx = THREE.MathUtils.lerp(curveTx, bookTx, st.book);
    const ty = THREE.MathUtils.lerp(curveTy, bookTy, st.book);
    st.offX = damp(st.offX, tx, 8, dt);
    st.offY = damp(st.offY, ty, 8, dt);
    (camera as THREE.PerspectiveCamera).setViewOffset(w, h, st.offX, st.offY, w, h);
  });
  return null;
}
