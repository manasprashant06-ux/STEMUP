import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { live, useStore } from '../lib/store';
import { buildLayouts } from './layouts';

const COINS = 72;
const CONFETTI = 220;
const o = new THREE.Object3D();
const c = new THREE.Color();
const PALETTE = ['#ffb020', '#7fe3d3', '#ff5a3c', '#f4ead9', '#ffd36e'];

/** Coins spiral onto your chosen desks while paying; confetti bursts from them once paid. */
export function Fx() {
  const grid = useMemo(() => buildLayouts().grid, []);
  const coin = useRef<THREE.InstancedMesh>(null);
  const conf = useRef<THREE.InstancedMesh>(null);
  const coinGeo = useMemo(() => new THREE.CylinderGeometry(0.11, 0.11, 0.025, 20), []);
  const confGeo = useMemo(() => new THREE.PlaneGeometry(0.15, 0.24), []);
  const seed = useMemo(() => {
    const r = (n: number) => Array.from({ length: n }, () => Math.random());
    return { a: r(COINS), b: r(COINS), v: r(CONFETTI * 4), col: r(CONFETTI) };
  }, []);
  const lastPhase = useRef('idle');
  const burst = useRef(0);

  useFrame((state) => {
    const m = coin.current;
    const f = conf.current;
    if (!m || !f) return;
    const sel = useStore.getState().selected;
    const phase = live.fx.phase;
    const t = state.clock.elapsedTime;
    const reduced = live.reduced;

    if (phase !== lastPhase.current) {
      lastPhase.current = phase;
      if (phase === 'paid') {
        burst.current = performance.now();
        for (let k = 0; k < CONFETTI; k++) f.setColorAt(k, c.set(PALETTE[k % PALETTE.length]).multiplyScalar(1.6));
        if (f.instanceColor) f.instanceColor.needsUpdate = true;
      }
    }

    // Coins
    const showCoins = phase === 'paying' && sel.length > 0 && !reduced;
    m.visible = showCoins;
    if (showCoins) {
      for (let k = 0; k < COINS; k++) {
        const tgt = grid[sel[k % sel.length]];
        const p = (t * 0.5 + seed.a[k]) % 1;
        const e = p * p * (3 - 2 * p);
        const ang = seed.b[k] * Math.PI * 2 + t * 1.6 + p * 5;
        const rad = (1 - e) * (3.2 + seed.a[k] * 2.5);
        const x = tgt.x + Math.cos(ang) * rad;
        const z = tgt.z + Math.sin(ang) * rad;
        const y = 0.95 + (1 - e) * (4 + seed.b[k] * 2);
        o.position.set(x, y, z);
        o.rotation.set(t * 6 + k, t * 3, 0);
        o.scale.setScalar(p > 0.94 ? (1 - p) / 0.06 : 1);
        o.updateMatrix();
        m.setMatrixAt(k, o.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    }

    // Confetti
    const age = (performance.now() - burst.current) / 1000;
    const showConf = phase === 'paid' && age < 3.2 && sel.length > 0 && !reduced;
    f.visible = showConf;
    if (showConf) {
      for (let k = 0; k < CONFETTI; k++) {
        const tgt = grid[sel[k % sel.length]];
        const vx = (seed.v[k * 4] - 0.5) * 4.2;
        const vz = (seed.v[k * 4 + 1] - 0.5) * 4.2;
        const vy = 3.2 + seed.v[k * 4 + 2] * 3.6;
        const x = tgt.x + vx * age * (1 - age * 0.12);
        const z = tgt.z + vz * age * (1 - age * 0.12);
        const y = 1 + vy * age - 4.6 * age * age;
        o.position.set(x, Math.max(y, 0.03), z);
        o.rotation.set(age * 9 * seed.v[k * 4 + 3] + k, age * 7 + k * 0.3, 0);
        o.scale.setScalar(Math.max(0, 1 - Math.max(0, age - 2.4) / 0.8));
        o.updateMatrix();
        f.setMatrixAt(k, o.matrix);
      }
      f.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      <instancedMesh ref={coin} args={[coinGeo, undefined, COINS]} frustumCulled={false} visible={false}>
        <meshStandardMaterial color="#ffb020" emissive="#ff9a10" emissiveIntensity={2.4} metalness={0.6} roughness={0.3} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={conf} args={[confGeo, undefined, CONFETTI]} frustumCulled={false} visible={false}>
        <meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
      </instancedMesh>
    </>
  );
}
