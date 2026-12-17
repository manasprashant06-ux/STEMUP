import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import { live, useStore } from '../lib/store';
import { COLS, FOCUS_SEAT, N, TAKEN, buildLayouts } from './layouts';
import { glowTexture, screenTexture, woodTexture } from './textures';
import { WeekendStage } from './WeekendStage';
import { SmartBoard } from './SmartBoard';

const damp = THREE.MathUtils.damp;
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

// Palette (HDR values >1 feed the bloom)
const TEAK = new THREE.Color('#b0713f');
const TEAK_HOVER = new THREE.Color('#d99a5e');
const AMBER = new THREE.Color('#ffb020');
const MINT = new THREE.Color('#3fd9b8');
const RED = new THREE.Color('#e5412d');
const TAKEN_TOP = new THREE.Color('#2b2621');
const CHAIR = new THREE.Color('#d6cdbd');
const CHAIR_TAKEN = new THREE.Color('#403a33');

const o = new THREE.Object3D();
const col = new THREE.Color();

interface Part {
  mesh: THREE.InstancedMesh | null;
}

export function Room() {
  const layouts = useMemo(buildLayouts, []);
  const wood = useMemo(() => woodTexture(7), []);
  const floorWood = useMemo(() => {
    const t = woodTexture(21, 160);
    t.repeat.set(5, 3);
    return t;
  }, []);
  const screenTex = useMemo(screenTexture, []);
  const glowTex = useMemo(glowTexture, []);

  const geo = useMemo(
    () => ({
      top: new RoundedBoxGeometry(1.05, 0.05, 0.62, 3, 0.012),
      leg: new THREE.BoxGeometry(0.04, 0.7, 0.5),
      strip: new THREE.BoxGeometry(0.98, 0.01, 0.012),
      seat: new RoundedBoxGeometry(0.46, 0.07, 0.46, 3, 0.03),
      back: new RoundedBoxGeometry(0.44, 0.5, 0.06, 3, 0.025),
      stem: new THREE.CylinderGeometry(0.035, 0.035, 0.42, 10),
      base: new THREE.CylinderGeometry(0.23, 0.23, 0.035, 18),
      lapBase: new RoundedBoxGeometry(0.34, 0.014, 0.24, 2, 0.006),
      lapScreen: new RoundedBoxGeometry(0.34, 0.22, 0.012, 2, 0.006),
      ring: new THREE.RingGeometry(0.55, 0.62, 48),
    }),
    [],
  );

  const refs = useRef({
    top: null as THREE.InstancedMesh | null,
    legs: null as THREE.InstancedMesh | null,
    strip: null as THREE.InstancedMesh | null,
    seat: null as THREE.InstancedMesh | null,
    back: null as THREE.InstancedMesh | null,
    stem: null as THREE.InstancedMesh | null,
    base: null as THREE.InstancedMesh | null,
    lapBase: null as THREE.InstancedMesh | null,
    lapScreen: null as THREE.InstancedMesh | null,
    ring: null as THREE.Mesh | null,
    cable: null as THREE.Mesh | null,
    wall: null as THREE.Mesh | null,
  });

  const weekendRef = useRef(0);
  // Per-seat animated state
  const S = useMemo(() => {
    const f = (v = 0) => new Float32Array(N).fill(v);
    return {
      px: f(), pz: f(), rot: f(), deskS: f(1), lapS: f(1),
      lift: f(), vLift: f(), sel: f(), hov: f(), lit: f(), intro: f(), vIntro: f(),
      born: performance.now(),
      ripple: { x: 0, z: 0, t: -10 },
    };
  }, []);

  // Start seats at their grid positions so the intro drops them in place.
  useMemo(() => {
    layouts.grid.forEach((t, i) => {
      S.px[i] = t.x;
      S.pz[i] = t.z;
    });
  }, [layouts, S]);

  const cableMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: { uTime: { value: 0 }, uShow: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `varying vec2 vUv; uniform float uTime; uniform float uShow;
          void main(){
            float d = fract(vUv.x * 14.0 - uTime * 1.6);
            float pulse = smoothstep(0.0, 0.08, d) * (1.0 - smoothstep(0.08, 0.55, d));
            vec3 c = vec3(1.0, 0.62, 0.12) * (0.35 + pulse * 3.2);
            gl_FragColor = vec4(c, uShow);
          }`,
      }),
    [],
  );

  const cableGeo = useMemo(() => {
    const t = layouts.grid[FOCUS_SEAT];
    const pts = [
      new THREE.Vector3(t.x + 0.12, 0.76, t.z + 0.1),
      new THREE.Vector3(t.x + 0.45, 0.74, t.z + 0.34),
      new THREE.Vector3(t.x + 0.62, 0.3, t.z + 0.42),
      new THREE.Vector3(t.x + 0.7, 0.03, t.z + 0.3),
      new THREE.Vector3(t.x + 0.74, 0.03, t.z - 1.6),
      new THREE.Vector3(t.x + 0.4, 0.03, -4.6),
      new THREE.Vector3(t.x + 0.4, 0.03, -6.15),
    ];
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.3), 160, 0.018, 6, false);
  }, [layouts]);

  // Hover cursor + ripple on select
  const lastSel = useRef<number[]>([]);
  useEffect(() => {
    const unsub = useStore.subscribe((st) => {
      const added = st.selected.find((i) => !lastSel.current.includes(i));
      if (added !== undefined) {
        S.ripple.x = S.px[added];
        S.ripple.z = S.pz[added];
        S.ripple.t = performance.now() / 1000;
      }
      lastSel.current = st.selected;
      document.body.style.cursor = st.hovered !== null && !TAKEN.has(st.hovered) ? 'pointer' : '';
    });
    return () => {
      unsub();
      document.body.style.cursor = '';
    };
  }, [S]);

  useEffect(() => {
    // Instance bounds go stale when seats morph; keep them always raycastable and drawn.
    const r = refs.current;
    [r.top, r.legs, r.strip, r.seat, r.back, r.stem, r.base, r.lapBase, r.lapScreen].forEach((m) => {
      if (!m) return;
      m.frustumCulled = false;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
      m.boundingBox = new THREE.Box3(new THREE.Vector3(-30, -5, -30), new THREE.Vector3(30, 10, 30));
    });
    // Seed instance colour buffers so shaders compile with colour support.
    [r.top, r.strip, r.seat, r.back, r.lapScreen].forEach((m) => {
      if (!m) return;
      for (let i = 0; i < N; i++) m.setColorAt(i, col.set('#ffffff'));
    });
  }, []);

  useFrame((state, delta) => {
    const r = refs.current;
    if (!r.top || !r.legs || !r.strip || !r.seat || !r.back || !r.stem || !r.base || !r.lapBase || !r.lapScreen) return;
    const dt = Math.min(delta, 0.05);
    const time = state.clock.elapsedTime;
    const c = live.chapter;
    const reduced = live.reduced;
    const st = useStore.getState();
    const sel = st.selected;
    const hover = st.hovered;

    const T = layouts.grid;
    const onBook = !['home', 'login', 'tour'].includes(live.page);
    const hideTaken = ['home', 'login', 'tour'].includes(live.page);
    const litTarget = live.lit !== null ? (live.lit ? 1 : 0) : onBook ? 0 : (c > 1.6 && c < 2.55) || c > 3.6 ? 1 : 0;
    const weekendTarget = live.page === 'home' ? smooth(2.35, 2.85, c) * (1 - smooth(3.35, 3.85, c)) : 0;
    weekendRef.current = damp(weekendRef.current, weekendTarget, reduced ? 30 : 4.5, dt);
    const wk = weekendRef.current;
    const finaleDim = live.page === 'home' ? smooth(3.45, 3.9, c) : 0;
    const fx = live.fx;
    const fxAge = (performance.now() - fx.t0) / 1000;
    const focus = smooth(0.35, 1, c) * (1 - smooth(1.0, 1.65, c));
    const age = (performance.now() - S.born) / 1000;

    for (let i = 0; i < N; i++) {
      const t = T[i];
      const row = Math.floor(i / COLS);
      // Booking and login pages settle the desks fast, so there is no long jumble on arrival.
      const lam = reduced ? 40 : (2.1 + (((i * 37) % 48) / 48) * 2.4) * (onBook || live.page === 'login' ? 2.6 : 1);
      const col0 = i % COLS;
      // Booking effects. loading: a scan wave sweeps the room. hold: chosen desks breathe.
      // paying: a light runs across chosen desks. paid: chosen desks hop in a wave. failed: red flash + shake.
      const mine = sel.includes(i);
      const wave = fx.phase === 'loading' && !reduced ? Math.max(0, Math.sin(time * 5.5 - row * 0.9 - col0 * 0.35)) : 0;
      const breathe = fx.phase === 'hold' && mine ? 0.65 + 0.35 * Math.sin(time * 3.2) : 1;
      const run = fx.phase === 'paying' && mine ? Math.max(0, Math.sin(time * 7 - i * 0.7)) : 0;
      const hopPaid = fx.phase === 'paid' && mine && !reduced ? Math.max(0, Math.sin(Math.min(fxAge * 7 - row * 0.5 - col0 * 0.25, Math.PI))) * 0.35 : 0;
      const failK = fx.phase === 'failed' && mine ? Math.max(0, 1 - fxAge / 1.4) : 0;

      const dx = t.x - S.px[i];
      const dz = t.z - S.pz[i];
      const dist = Math.hypot(dx, dz);
      S.px[i] = damp(S.px[i], t.x, lam, dt);
      S.pz[i] = damp(S.pz[i], t.z, lam, dt);
      // shortest-way rotation
      let dr = t.rot - S.rot[i];
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      S.rot[i] += dr * (1 - Math.exp(-lam * dt));
      S.deskS[i] = damp(S.deskS[i], t.deskS, lam * 1.1, dt);
      S.lapS[i] = damp(S.lapS[i], t.lapS, lam * 1.1, dt);

      const isSel = sel.includes(i) ? 1 : 0;
      const isHov = hover === i && !TAKEN.has(i) ? 1 : 0;
      S.sel[i] = damp(S.sel[i], isSel, 14, dt);
      S.hov[i] = damp(S.hov[i], isHov, 20, dt);
      const litT = Math.max(litTarget * smooth(0, 1, 1), 0);
      // wave: front rows light first (rate depends on row)
      S.lit[i] = damp(S.lit[i], litT, litTarget ? 2.2 - row * 0.18 : 4, dt);

      // intro: spring from 0 to 1 after a staggered delay
      const delay = reduced ? 0 : 0.35 + row * 0.07 + (i % COLS) * 0.035;
      const introTarget = age > delay ? 1 : 0;
      {
        const k = 130;
        const cdamp = 13;
        const a = k * (introTarget - S.intro[i]) - cdamp * S.vIntro[i];
        S.vIntro[i] += a * dt;
        S.intro[i] += S.vIntro[i] * dt;
        if (reduced) S.intro[i] = introTarget;
      }
      const intro = Math.max(S.intro[i], 0);

      // lift spring (hover / select / travelling hop)
      const hop = Math.min(0.9, dist * 0.14);
      const liftTarget = S.sel[i] * 0.2 + S.hov[i] * 0.1 + hop + wave * 0.07 + hopPaid + run * 0.06;
      {
        const a = 190 * (liftTarget - S.lift[i]) - 15 * S.vLift[i];
        S.vLift[i] += a * dt;
        S.lift[i] += S.vLift[i] * dt;
      }
      const yoff = S.lift[i] + (1 - Math.min(intro, 1)) * 4;

      // world position (plus the decline shake)
      const wx = S.px[i] + (reduced ? 0 : Math.sin(fxAge * 55) * 0.05 * failK);
      const wz = S.pz[i];
      const rot = S.rot[i];
      const cr = Math.cos(rot);
      const sr = Math.sin(rot);

      const put = (
        mesh: THREE.InstancedMesh,
        idx: number,
        lx: number,
        ly: number,
        lz: number,
        rx: number,
        k: number,
        y: number,
        sx = 1,
        sy = 1,
        sz = 1,
      ) => {
        const kk = Math.max(k, 0.0001);
        o.position.set(wx + lx * kk * cr + lz * kk * sr, ly * kk + y, wz - lx * kk * sr + lz * kk * cr);
        o.rotation.set(rx, rot, 0, 'YXZ');
        o.scale.set(sx * kk, sy * kk, sz * kk);
        o.updateMatrix();
        mesh.setMatrixAt(idx, o.matrix);
      };

      const rowHide = i < 6 ? 1 - wk : 1;
      const dk = S.deskS[i] * Math.min(intro, 1.15) * rowHide;
      const lk = S.lapS[i] * Math.min(intro, 1.15) * rowHide * (1 - wk * 0.92);
      const ck = Math.min(intro, 1.15) * rowHide;
      const pull = S.sel[i] * 0.3;

      put(r.top, i, 0, 0.72, 0, 0, dk, yoff);
      put(r.legs, i * 2, -0.47, 0.35, 0, 0, dk, yoff);
      put(r.legs, i * 2 + 1, 0.47, 0.35, 0, 0, dk, yoff);
      put(r.strip, i, 0, 0.752, 0.28, 0, dk, yoff);
      put(r.lapBase, i, 0, 0.752, 0.08, 0, lk, yoff);
      put(r.lapScreen, i, 0, 0.862, -0.045, -0.22, lk, yoff);
      put(r.seat, i, 0, 0.46, 0.8 + pull, 0, ck, S.lift[i] * 0.2 + (1 - Math.min(intro, 1)) * 4);
      put(r.back, i, 0, 0.74, 1.03 + pull, 0.1, ck, S.lift[i] * 0.2 + (1 - Math.min(intro, 1)) * 4);
      put(r.stem, i, 0, 0.24, 0.8 + pull, 0, ck, (1 - Math.min(intro, 1)) * 4);
      put(r.base, i, 0, 0.03, 0.8 + pull, 0, ck, (1 - Math.min(intro, 1)) * 4);

      // colours
      const taken = hideTaken ? false : TAKEN.has(i);
      if (taken) col.copy(TAKEN_TOP);
      else col.copy(TEAK).lerp(TEAK_HOVER, S.hov[i]).lerp(AMBER, S.sel[i] * 0.85);
      if (mine && fx.phase === 'paid') col.lerp(MINT, Math.min(1, fxAge * 3));
      if (failK > 0) col.lerp(RED, failK);
      r.top.setColorAt(i, col);

      const bookGlow = onBook && !taken ? 0.2 : 0;
      const g = Math.max(S.sel[i] * breathe, S.hov[i] * 0.55, taken ? 0 : S.lit[i] * 0.85, bookGlow, i === FOCUS_SEAT && !onBook ? focus * 0.9 : 0, taken ? 0 : wave * 0.9, run);
      if (mine && fx.phase === 'paid') r.strip.setColorAt(i, col.setRGB(0.5 * g, 3.0 * g, 2.4 * g));
      else if (failK > 0) r.strip.setColorAt(i, col.setRGB(3.6 * g, 0.35 * g, 0.25 * g));
      else r.strip.setColorAt(i, col.setRGB(3.4 * g, 2.0 * g, 0.4 * g));

      const litScreen = taken ? 0 : S.lit[i] * (0.8 - 0.62 * finaleDim);
      const bookScreen = onBook && !taken ? 0.24 : 0.05;
      const sg = Math.max(S.sel[i] * breathe, litScreen, i === FOCUS_SEAT && !onBook ? focus : 0, taken ? 0 : wave * 0.8, run, taken ? 0.03 : bookScreen);
      r.lapScreen.setColorAt(i, col.setRGB(2.6 * sg, 2.1 * sg, 1.3 * sg));

      col.copy(taken ? CHAIR_TAKEN : CHAIR);
      r.seat.setColorAt(i, col);
      r.back.setColorAt(i, col);
    }

    [r.top, r.legs, r.strip, r.seat, r.back, r.stem, r.base, r.lapBase, r.lapScreen].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });

    // Ripple on select
    if (r.ring) {
      const age2 = performance.now() / 1000 - S.ripple.t;
      const p = THREE.MathUtils.clamp(age2 / 0.7, 0, 1);
      r.ring.visible = p < 1;
      r.ring.position.set(S.ripple.x, 0.02, S.ripple.z);
      r.ring.scale.setScalar(0.6 + p * 3.2);
      (r.ring.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.9;
    }

    // Ethernet pulse
    cableMat.uniforms.uTime.value = time;
    cableMat.uniforms.uShow.value = focus * (!onBook ? 1 : 0);
    if (r.cable) r.cable.visible = focus > 0.01;
  });

  const pick = (e: { instanceId?: number; stopPropagation: () => void }, fn: (i: number) => void) => {
    if (e.instanceId === undefined) return;
    if (e.instanceId < 6 && weekendRef.current > 0.5) return;
    e.stopPropagation();
    fn(e.instanceId);
  };

  return (
    <group>
      {/* Floor slab */}
      <mesh position={[0, -0.2, 0]} receiveShadow>
        <boxGeometry args={[12.4, 0.4, 14]} />
        <meshStandardMaterial map={floorWood} color="#3a2a1e" roughness={0.85} />
      </mesh>
      {/* Aisle runner */}
      <mesh position={[0, 0.014, 0.2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.1, 12.6]} />
        <meshStandardMaterial color="#6b2c2a" roughness={0.95} />
      </mesh>
      {/* Glow pool */}
      <mesh position={[0, -0.48, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[34, 34]} />
        <meshBasicMaterial map={glowTex} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {/* Back wall + display */}
      <mesh position={[0, 1.7, -7.1]} castShadow receiveShadow ref={(m) => (refs.current.wall = m)}>
        <boxGeometry args={[12.4, 3.4, 0.3]} />
        <meshStandardMaterial map={wood} color="#4a2f1e" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.95, -6.94]}>
        <planeGeometry args={[5.6, 2.8]} />
        <meshBasicMaterial map={screenTex} toneMapped={false} color={[1.25, 1.25, 1.25]} />
      </mesh>

      {/* Ethernet run to the wall for the plug-in chapter */}
      <mesh ref={(m) => (refs.current.cable = m)} geometry={cableGeo} material={cableMat} visible={false} />

      {/* Select ripple */}
      <mesh ref={(m) => (refs.current.ring = m)} geometry={geo.ring} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <meshBasicMaterial color={[3.2, 1.9, 0.4]} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>

      {/* Desks (pickable) */}
      <instancedMesh
        ref={(m) => (refs.current.top = m)}
        args={[geo.top, undefined, N]}
        castShadow
        receiveShadow
        onPointerMove={(e) => pick(e, (i) => useStore.getState().hovered !== i && useStore.getState().setHovered(i))}
        onPointerOut={() => useStore.getState().setHovered(null)}
        onClick={(e) =>
          pick(e, (i) => {
            if (!TAKEN.has(i)) useStore.getState().toggle(i);
          })
        }
      >
        <meshStandardMaterial map={wood} roughness={0.5} metalness={0.05} />
      </instancedMesh>
      <instancedMesh ref={(m) => (refs.current.legs = m)} args={[geo.leg, undefined, N * 2]} castShadow>
        <meshStandardMaterial color="#1b1916" roughness={0.5} metalness={0.5} />
      </instancedMesh>
      <instancedMesh ref={(m) => (refs.current.strip = m)} args={[geo.strip, undefined, N]}>
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Chairs (also pickable so back rows are easy to tap) */}
      <instancedMesh
        ref={(m) => (refs.current.seat = m)}
        args={[geo.seat, undefined, N]}
        castShadow
        onPointerMove={(e) => pick(e, (i) => useStore.getState().hovered !== i && useStore.getState().setHovered(i))}
        onPointerOut={() => useStore.getState().setHovered(null)}
        onClick={(e) =>
          pick(e, (i) => {
            if (!TAKEN.has(i)) useStore.getState().toggle(i);
          })
        }
      >
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
      <instancedMesh
        ref={(m) => (refs.current.back = m)}
        args={[geo.back, undefined, N]}
        castShadow
        onPointerMove={(e) => pick(e, (i) => useStore.getState().hovered !== i && useStore.getState().setHovered(i))}
        onPointerOut={() => useStore.getState().setHovered(null)}
        onClick={(e) =>
          pick(e, (i) => {
            if (!TAKEN.has(i)) useStore.getState().toggle(i);
          })
        }
      >
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={(m) => (refs.current.stem = m)} args={[geo.stem, undefined, N]}>
        <meshStandardMaterial color="#1b1916" roughness={0.4} metalness={0.6} />
      </instancedMesh>
      <instancedMesh ref={(m) => (refs.current.base = m)} args={[geo.base, undefined, N]}>
        <meshStandardMaterial color="#1b1916" roughness={0.4} metalness={0.6} />
      </instancedMesh>

      {/* Laptops */}
      <instancedMesh ref={(m) => (refs.current.lapBase = m)} args={[geo.lapBase, undefined, N]} castShadow>
        <meshStandardMaterial color="#8d8a85" roughness={0.35} metalness={0.8} />
      </instancedMesh>
      <instancedMesh ref={(m) => (refs.current.lapScreen = m)} args={[geo.lapScreen, undefined, N]}>
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Weekend presentation stage, mic, host & audience */}
      <WeekendStage />

      {/* Rolling 4K Interactive Smart Board (₹50/hr optional add-on) */}
      <SmartBoard />
    </group>
  );
}
