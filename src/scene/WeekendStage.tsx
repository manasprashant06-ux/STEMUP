import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import { live } from '../lib/store';
import { COLS, buildLayouts } from './layouts';

const damp = THREE.MathUtils.damp;
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

// Seats in rows 1..6 (indices 6..41) occupied by audience members watching the talk.
const AUDIENCE_SEATS = [
  6, 7, 8, 9, 10, 11,
  12, 13, 14, 15, 16, 17,
  18, 19, 20, 22, 23,
  24, 25, 27, 28, 29,
  30, 32, 33, 35,
  37, 38, 40,
];

const SHIRT_COLORS = ['#7fe3d3', '#ffb020', '#ff7a59', '#d6cdbd', '#8faec9', '#c99364'].map((c) => new THREE.Color(c));
const SKIN_TONES = ['#e6c29f', '#d4a379', '#b87f56', '#edd0b3'].map((c) => new THREE.Color(c));

const obj = new THREE.Object3D();

export function WeekendStage() {
  const layouts = useMemo(buildLayouts, []);
  const groupRef = useRef<THREE.Group>(null);
  const stageRef = useRef<THREE.Group>(null);
  const hostBodyRef = useRef<THREE.Group>(null);
  const hostArmRRef = useRef<THREE.Group>(null);
  const hostArmLRef = useRef<THREE.Group>(null);
  const hostHeadRef = useRef<THREE.Group>(null);
  const spotRef = useRef<THREE.PointLight>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const torsoInstRef = useRef<THREE.InstancedMesh>(null);
  const headInstRef = useRef<THREE.InstancedMesh>(null);
  const wRef = useRef(0);

  const geo = useMemo(
    () => ({
      deck: new RoundedBoxGeometry(5.4, 0.36, 2.15, 2, 0.03),
      step: new RoundedBoxGeometry(2.0, 0.18, 0.46, 2, 0.025),
      hostTorso: new RoundedBoxGeometry(0.38, 0.5, 0.22, 3, 0.05),
      hostArm: new RoundedBoxGeometry(0.11, 0.42, 0.11, 2, 0.04),
      hostLeg: new RoundedBoxGeometry(0.13, 0.58, 0.14, 2, 0.04),
      audTorso: new RoundedBoxGeometry(0.36, 0.42, 0.2, 3, 0.05),
      audHead: new THREE.SphereGeometry(0.13, 14, 14),
    }),
    [],
  );

  useEffect(() => {
    const tMesh = torsoInstRef.current;
    const hMesh = headInstRef.current;
    if (!tMesh || !hMesh) return;
    tMesh.frustumCulled = false;
    hMesh.frustumCulled = false;
    AUDIENCE_SEATS.forEach((seatIdx, idx) => {
      tMesh.setColorAt(idx, SHIRT_COLORS[(seatIdx * 5 + idx) % SHIRT_COLORS.length]);
      hMesh.setColorAt(idx, SKIN_TONES[(seatIdx + idx) % SKIN_TONES.length]);
    });
    if (tMesh.instanceColor) tMesh.instanceColor.needsUpdate = true;
    if (hMesh.instanceColor) hMesh.instanceColor.needsUpdate = true;
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const time = state.clock.elapsedTime;
    const reduced = live.reduced;
    const c = live.chapter;
    const target = live.page === 'home' ? smooth(2.35, 2.85, c) * (1 - smooth(3.35, 3.85, c)) : 0;
    wRef.current = damp(wRef.current, target, reduced ? 30 : 4.5, dt);
    const w = wRef.current;

    if (groupRef.current) {
      groupRef.current.visible = w > 0.005;
    }
    if (w <= 0.005) return;

    if (stageRef.current) {
      stageRef.current.position.y = (1 - w) * -0.52;
      const s = 0.92 + w * 0.08;
      stageRef.current.scale.set(s, w, s);
    }

    if (spotRef.current) {
      spotRef.current.intensity = w * 34;
    }
    if (beamRef.current) {
      (beamRef.current.material as THREE.MeshBasicMaterial).opacity = w * 0.065;
    }

    // Host subtle speaking gestures
    if (hostBodyRef.current && hostArmRRef.current && hostArmLRef.current && hostHeadRef.current) {
      const sway = reduced ? 0 : Math.sin(time * 1.4) * 0.04;
      const gesture = reduced ? 0 : Math.sin(time * 2.7);
      hostBodyRef.current.rotation.y = sway;
      hostArmRRef.current.rotation.x = -0.55 + gesture * 0.25;
      hostArmRRef.current.rotation.z = -0.18 + Math.cos(time * 2.1) * 0.08;
      hostArmLRef.current.rotation.x = -0.25 - gesture * 0.12;
      hostArmLRef.current.rotation.z = 0.14;
      hostHeadRef.current.rotation.y = reduced ? 0 : Math.sin(time * 0.9) * 0.16;
      hostHeadRef.current.rotation.x = reduced ? 0 : Math.sin(time * 3.2) * 0.04;
    }

    // Audience seated in existing chairs facing the stage
    const tMesh = torsoInstRef.current;
    const hMesh = headInstRef.current;
    if (tMesh && hMesh) {
      for (let idx = 0; idx < AUDIENCE_SEATS.length; idx++) {
        const seatIdx = AUDIENCE_SEATS[idx];
        const t = layouts.grid[seatIdx];
        const row = Math.floor(seatIdx / COLS);
        const appear = THREE.MathUtils.clamp((w - (row - 1) * 0.06) / 0.65, 0, 1);
        const kk = Math.max(appear, 0.0001);
        const yawToStage = Math.atan2(-t.x, t.z + 5.15) * 0.65;
        const bob = reduced ? 0 : Math.sin(time * 1.7 + seatIdx * 1.3) * 0.014;
        const lookShift = reduced ? 0 : Math.sin(time * 0.8 + seatIdx * 0.9) * 0.06;

        const sx = t.x;
        const sz = t.z + 0.78;
        const baseY = 0.5 + (1 - appear) * -0.3;

        obj.position.set(sx, baseY + 0.21 * kk, sz);
        obj.rotation.set(0.05, yawToStage, 0);
        obj.scale.setScalar(kk);
        obj.updateMatrix();
        tMesh.setMatrixAt(idx, obj.matrix);

        obj.position.set(sx, baseY + 0.56 * kk + bob, sz - 0.02);
        obj.rotation.set(0.04, yawToStage + lookShift, 0);
        obj.scale.setScalar(kk);
        obj.updateMatrix();
        hMesh.setMatrixAt(idx, obj.matrix);
      }
      tMesh.instanceMatrix.needsUpdate = true;
      hMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      {/* Warm overhead stage spotlight + subtle light cone */}
      <pointLight ref={spotRef} position={[0, 3.2, -4.6]} color="#ffdca8" intensity={0} distance={11} />
      <mesh ref={beamRef} position={[0, 1.95, -5.05]}>
        <coneGeometry args={[1.65, 3.1, 24, 1, true]} />
        <meshBasicMaterial color="#ffd799" transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>

      {/* Raised stage, podium, mic stand & speaking host */}
      <group ref={stageRef} position={[0, 0, -5.25]}>
        {/* Main stage deck */}
        <mesh geometry={geo.deck} position={[0, 0.18, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#4d311e" roughness={0.68} />
        </mesh>
        {/* Front step */}
        <mesh geometry={geo.step} position={[0, 0.09, 1.28]} castShadow receiveShadow>
          <meshStandardMaterial color="#3c2516" roughness={0.75} />
        </mesh>
        {/* Burgundy stage rug */}
        <mesh position={[0, 0.368, 0.05]} receiveShadow>
          <boxGeometry args={[3.4, 0.016, 1.35]} />
          <meshStandardMaterial color="#6b2c2a" roughness={0.95} />
        </mesh>
        {/* Warm amber front trim strip */}
        <mesh position={[0, 0.355, 1.07]}>
          <boxGeometry args={[5.42, 0.032, 0.036]} />
          <meshBasicMaterial color={[2.6, 1.55, 0.32]} toneMapped={false} />
        </mesh>

        {/* Podium / lectern */}
        <group position={[-0.58, 0.36, 0.42]}>
          <mesh position={[0, 0.02, 0]} castShadow>
            <boxGeometry args={[0.46, 0.04, 0.36]} />
            <meshStandardMaterial color="#1b1916" roughness={0.5} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.48, 0]} castShadow>
            <boxGeometry args={[0.11, 0.9, 0.11]} />
            <meshStandardMaterial color="#1b1916" roughness={0.45} metalness={0.55} />
          </mesh>
          <mesh position={[0, 0.94, 0.02]} rotation={[0.24, 0, 0]} castShadow>
            <boxGeometry args={[0.52, 0.04, 0.38]} />
            <meshStandardMaterial color="#b0713f" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.97, 0.03]} rotation={[0.24, 0, 0]}>
            <boxGeometry args={[0.28, 0.014, 0.2]} />
            <meshBasicMaterial color={[1.35, 1.25, 1.05]} toneMapped={false} />
          </mesh>
        </group>

        {/* Microphone stand & mic */}
        <group position={[0.22, 0.36, 0.48]}>
          <mesh position={[0, 0.018, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.18, 0.036, 16]} />
            <meshStandardMaterial color="#1b1916" roughness={0.4} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0.54, 0]} castShadow>
            <cylinderGeometry args={[0.016, 0.02, 1.04, 10]} />
            <meshStandardMaterial color="#23201c" roughness={0.35} metalness={0.8} />
          </mesh>
          {/* Boom arm angled toward host */}
          <group position={[0, 1.04, -0.02]} rotation={[0.48, 0, 0]}>
            <mesh position={[0, 0.08, -0.14]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.011, 0.011, 0.32, 8]} />
              <meshStandardMaterial color="#23201c" roughness={0.35} metalness={0.8} />
            </mesh>
            {/* Mic head */}
            <mesh position={[0, 0.08, -0.31]}>
              <sphereGeometry args={[0.042, 12, 12]} />
              <meshStandardMaterial color="#c9c2b6" roughness={0.3} metalness={0.85} />
            </mesh>
            <mesh position={[0, 0.08, -0.26]}>
              <cylinderGeometry args={[0.016, 0.022, 0.07, 10]} />
              <meshStandardMaterial color="#1b1916" roughness={0.4} metalness={0.7} />
            </mesh>
          </group>
        </group>

        {/* Host / Speaker standing on stage facing audience (+Z) */}
        <group ref={hostBodyRef} position={[-0.08, 0.36, 0.04]}>
          {/* Legs */}
          <mesh geometry={geo.hostLeg} position={[-0.095, 0.29, 0]} castShadow>
            <meshStandardMaterial color="#1d1a17" roughness={0.8} />
          </mesh>
          <mesh geometry={geo.hostLeg} position={[0.095, 0.29, 0]} castShadow>
            <meshStandardMaterial color="#1d1a17" roughness={0.8} />
          </mesh>
          {/* Torso */}
          <mesh geometry={geo.hostTorso} position={[0, 0.82, 0]} castShadow>
            <meshStandardMaterial color="#ffb020" roughness={0.55} />
          </mesh>
          {/* Left arm */}
          <group ref={hostArmLRef} position={[-0.25, 1.0, 0]}>
            <mesh geometry={geo.hostArm} position={[0, -0.18, 0.04]} castShadow>
              <meshStandardMaterial color="#e59a18" roughness={0.6} />
            </mesh>
          </group>
          {/* Right arm (gesturing while presenting) */}
          <group ref={hostArmRRef} position={[0.25, 1.0, 0]}>
            <mesh geometry={geo.hostArm} position={[0, -0.18, 0.04]} castShadow>
              <meshStandardMaterial color="#e59a18" roughness={0.6} />
            </mesh>
          </group>
          {/* Head */}
          <group ref={hostHeadRef} position={[0, 1.22, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.145, 16, 16]} />
              <meshStandardMaterial color="#e6c29f" roughness={0.65} />
            </mesh>
            <mesh position={[0, 0.055, -0.02]}>
              <sphereGeometry args={[0.148, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
              <meshStandardMaterial color="#1f1814" roughness={0.85} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Seated Audience in the room's chairs */}
      <instancedMesh ref={torsoInstRef} args={[geo.audTorso, undefined, AUDIENCE_SEATS.length]} castShadow>
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={headInstRef} args={[geo.audHead, undefined, AUDIENCE_SEATS.length]} castShadow>
        <meshStandardMaterial roughness={0.65} />
      </instancedMesh>
    </group>
  );
}
