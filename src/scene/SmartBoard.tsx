import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import { live, useStore } from '../lib/store';
import { buildLayouts } from './layouts';
import { smartBoardTexture } from './textures';

const damp = THREE.MathUtils.damp;
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

// Small coaching batch of 11 students seated near the front & right side facing the tutor and Smart Board.
const STUDENT_SEATS = [2, 3, 4, 5, 8, 9, 10, 11, 15, 16, 22];
const SHIRT_COLORS = ['#7fe3d3', '#d6cdbd', '#8faec9', '#ffb020', '#c99364', '#e6d9c2'].map((c) => new THREE.Color(c));
const SKIN_TONES = ['#e6c29f', '#d4a379', '#b87f56', '#edd0b3'].map((c) => new THREE.Color(c));
const obj = new THREE.Object3D();

export function SmartBoard() {
  const layouts = useMemo(buildLayouts, []);
  const boardTex = useMemo(smartBoardTexture, []);
  const groupRef = useRef<THREE.Group>(null);
  const screenMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const frameMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const teacherGroupRef = useRef<THREE.Group>(null);
  const teacherArmRRef = useRef<THREE.Group>(null);
  const teacherArmLRef = useRef<THREE.Group>(null);
  const teacherHeadRef = useRef<THREE.Group>(null);
  const teachLightRef = useRef<THREE.PointLight>(null);
  const stuTorsoRef = useRef<THREE.InstancedMesh>(null);
  const stuHeadRef = useRef<THREE.InstancedMesh>(null);
  const kRef = useRef(1);
  const glowRef = useRef(0.5);
  const teachRef = useRef(0);

  const geo = useMemo(
    () => ({
      frame: new RoundedBoxGeometry(2.55, 1.5, 0.08, 2, 0.025),
      tray: new RoundedBoxGeometry(1.1, 0.04, 0.1, 2, 0.015),
      personTorso: new RoundedBoxGeometry(0.36, 0.46, 0.2, 3, 0.05),
      personArm: new RoundedBoxGeometry(0.1, 0.4, 0.1, 2, 0.04),
      personLeg: new RoundedBoxGeometry(0.12, 0.56, 0.13, 2, 0.04),
      stuTorso: new RoundedBoxGeometry(0.35, 0.4, 0.2, 3, 0.05),
      stuHead: new THREE.SphereGeometry(0.128, 14, 14),
    }),
    [],
  );

  useEffect(() => {
    const tMesh = stuTorsoRef.current;
    const hMesh = stuHeadRef.current;
    if (!tMesh || !hMesh) return;
    tMesh.frustumCulled = false;
    hMesh.frustumCulled = false;
    STUDENT_SEATS.forEach((seatIdx, idx) => {
      tMesh.setColorAt(idx, SHIRT_COLORS[(seatIdx * 3 + idx) % SHIRT_COLORS.length]);
      hMesh.setColorAt(idx, SKIN_TONES[(seatIdx + idx) % SKIN_TONES.length]);
    });
    if (tMesh.instanceColor) tMesh.instanceColor.needsUpdate = true;
    if (hMesh.instanceColor) hMesh.instanceColor.needsUpdate = true;
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const time = state.clock.elapsedTime;
    const c = live.chapter;
    const reduced = live.reduced;
    const onHome = live.page === 'home';
    const onRoom = live.page === 'room';
    const boardSelected = useStore.getState().smartBoard;

    // Hide gracefully during Weekend Stage so the host & podium own the front area.
    const wk = onHome ? smooth(2.35, 2.85, c) * (1 - smooth(3.35, 3.85, c)) : 0;
    const activeTarget = onRoom ? (boardSelected ? 1 : 0.25) : 1 - wk;
    kRef.current = damp(kRef.current, activeTarget, reduced ? 30 : 5, dt);

    // Highlight warmly in Chapter 2 (Teach here) and when selected in /room.
    const classChapter = onHome ? smooth(1.45, 1.95, c) * (1 - smooth(2.45, 2.85, c)) : 0;
    teachRef.current = damp(teachRef.current, classChapter, reduced ? 30 : 4.5, dt);
    const teach = teachRef.current;

    const glowTarget = onRoom ? (boardSelected ? 1.0 : 0.08) : 0.45 + classChapter * 0.55;
    glowRef.current = damp(glowRef.current, glowTarget, reduced ? 30 : 6, dt);

    const k = kRef.current;
    const g = glowRef.current;

    if (groupRef.current) {
      groupRef.current.visible = k > 0.04;
      const s = 0.85 + k * 0.15;
      groupRef.current.scale.setScalar(s);
      groupRef.current.position.set(2.9 + wk * 1.4, (1 - k) * -0.45, -5.85);
      const pulse = !reduced && (classChapter > 0.2 || (onRoom && boardSelected)) ? Math.sin(time * 2.2) * 0.012 : 0;
      groupRef.current.position.y += pulse;
    }

    if (screenMatRef.current) {
      const b = 0.35 + g * 0.72;
      screenMatRef.current.color.setRGB(b, b, b);
    }
    if (frameMatRef.current) {
      const e = onRoom && boardSelected ? 1.45 : classChapter * 1.25 + 0.15;
      frameMatRef.current.color.setRGB(2.2 * e, 1.35 * e, 0.28 * e);
    }

    // Tutor + small batch of seated students appear during Chapter 2 ("Teach here.")
    if (teachLightRef.current) {
      teachLightRef.current.intensity = teach * 24;
    }
    if (teacherGroupRef.current) {
      teacherGroupRef.current.visible = teach > 0.01;
      if (teach > 0.01) {
        teacherGroupRef.current.position.y = (1 - teach) * -0.45;
        teacherGroupRef.current.scale.setScalar(0.88 + teach * 0.12);
        if (teacherArmRRef.current && teacherArmLRef.current && teacherHeadRef.current) {
          const gesture = reduced ? 0 : Math.sin(time * 2.3);
          // Right arm points/gestures toward the Smart Board while explaining
          teacherArmRRef.current.rotation.x = -0.68 + gesture * 0.2;
          teacherArmRRef.current.rotation.z = -0.55 + Math.cos(time * 1.9) * 0.12;
          teacherArmLRef.current.rotation.x = -0.22 - gesture * 0.1;
          teacherArmLRef.current.rotation.z = 0.14;
          teacherHeadRef.current.rotation.y = reduced ? 0.18 : 0.18 + Math.sin(time * 1.1) * 0.22;
        }
      }
    }

    const tMesh = stuTorsoRef.current;
    const hMesh = stuHeadRef.current;
    if (tMesh && hMesh) {
      const showStudents = teach > 0.01;
      tMesh.visible = showStudents;
      hMesh.visible = showStudents;
      if (showStudents) {
        for (let idx = 0; idx < STUDENT_SEATS.length; idx++) {
          const seatIdx = STUDENT_SEATS[idx];
          const t = layouts.grid[seatIdx];
          const appear = THREE.MathUtils.clamp((teach - idx * 0.03) / 0.65, 0, 1);
          const kk = Math.max(appear, 0.0001);
          // Slight turn toward the tutor & Smart Board on the front-right
          const yawToBoard = Math.atan2(2.2 - t.x, t.z + 5.75) * -0.45;
          const bob = reduced ? 0 : Math.sin(time * 1.5 + seatIdx * 1.7) * 0.012;
          const sz = t.z + 0.78;
          const baseY = 0.5 + (1 - appear) * -0.28;

          obj.position.set(t.x, baseY + 0.2 * kk, sz);
          obj.rotation.set(0.08, yawToBoard, 0);
          obj.scale.setScalar(kk);
          obj.updateMatrix();
          tMesh.setMatrixAt(idx, obj.matrix);

          obj.position.set(t.x, baseY + 0.54 * kk + bob, sz - 0.03);
          obj.rotation.set(0.06, yawToBoard, 0);
          obj.scale.setScalar(kk);
          obj.updateMatrix();
          hMesh.setMatrixAt(idx, obj.matrix);
        }
        tMesh.instanceMatrix.needsUpdate = true;
        hMesh.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <>
      {/* Rolling 4K Interactive Smart Board */}
      <group ref={groupRef} position={[2.9, 0, -5.85]} rotation={[0, -0.34, 0]}>
        <mesh position={[-0.95, 0.05, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.08, 0.06, 0.78]} />
          <meshStandardMaterial color="#1b1916" roughness={0.45} metalness={0.65} />
        </mesh>
        <mesh position={[0.95, 0.05, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.08, 0.06, 0.78]} />
          <meshStandardMaterial color="#1b1916" roughness={0.45} metalness={0.65} />
        </mesh>
        <mesh position={[0, 0.16, -0.05]} castShadow>
          <boxGeometry args={[1.95, 0.05, 0.06]} />
          <meshStandardMaterial color="#1b1916" roughness={0.45} metalness={0.65} />
        </mesh>
        <mesh position={[-0.95, 0.92, -0.04]} castShadow>
          <cylinderGeometry args={[0.032, 0.036, 1.72, 10]} />
          <meshStandardMaterial color="#23201c" roughness={0.4} metalness={0.75} />
        </mesh>
        <mesh position={[0.95, 0.92, -0.04]} castShadow>
          <cylinderGeometry args={[0.032, 0.036, 1.72, 10]} />
          <meshStandardMaterial color="#23201c" roughness={0.4} metalness={0.75} />
        </mesh>
        <mesh geometry={geo.frame} position={[0, 1.66, 0]} castShadow>
          <meshStandardMaterial color="#1b1916" roughness={0.4} metalness={0.55} />
        </mesh>
        <mesh position={[0, 2.41, 0.038]}>
          <boxGeometry args={[2.4, 0.025, 0.02]} />
          <meshBasicMaterial ref={frameMatRef} toneMapped={false} />
        </mesh>
        <mesh position={[0, 1.66, 0.044]}>
          <planeGeometry args={[2.36, 1.32]} />
          <meshBasicMaterial ref={screenMatRef} map={boardTex} toneMapped={false} />
        </mesh>
        <mesh geometry={geo.tray} position={[0, 0.9, 0.07]} castShadow>
          <meshStandardMaterial color="#2a241e" roughness={0.5} metalness={0.4} />
        </mesh>
        <mesh position={[-0.22, 0.925, 0.08]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.012, 0.012, 0.24, 8]} />
          <meshStandardMaterial color="#ffb020" roughness={0.4} />
        </mesh>
      </group>

      {/* Classroom spotlight over tutor & Smart Board */}
      <pointLight ref={teachLightRef} position={[2.0, 3.3, -5.2]} color="#ffe1b0" intensity={0} distance={10} />

      {/* Tutor / Teacher standing beside the Smart Board facing the class */}
      <group ref={teacherGroupRef} position={[1.4, 0, -5.7]} rotation={[0, -0.18, 0]} visible={false}>
        <mesh geometry={geo.personLeg} position={[-0.09, 0.28, 0]} castShadow>
          <meshStandardMaterial color="#1d1a17" roughness={0.8} />
        </mesh>
        <mesh geometry={geo.personLeg} position={[0.09, 0.28, 0]} castShadow>
          <meshStandardMaterial color="#1d1a17" roughness={0.8} />
        </mesh>
        <mesh geometry={geo.personTorso} position={[0, 0.78, 0]} castShadow>
          <meshStandardMaterial color="#ff6b4a" roughness={0.55} />
        </mesh>
        <group ref={teacherArmLRef} position={[-0.23, 0.95, 0]}>
          <mesh geometry={geo.personArm} position={[0, -0.17, 0.03]} castShadow>
            <meshStandardMaterial color="#e85b3c" roughness={0.6} />
          </mesh>
        </group>
        <group ref={teacherArmRRef} position={[0.23, 0.95, 0]}>
          <mesh geometry={geo.personArm} position={[0, -0.17, 0.03]} castShadow>
            <meshStandardMaterial color="#e85b3c" roughness={0.6} />
          </mesh>
          {/* Stylus / pointer */}
          <mesh position={[0.02, -0.36, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 0.26, 8]} />
            <meshStandardMaterial color="#ffb020" roughness={0.4} />
          </mesh>
        </group>
        <group ref={teacherHeadRef} position={[0, 1.16, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.14, 16, 16]} />
            <meshStandardMaterial color="#e6c29f" roughness={0.65} />
          </mesh>
          <mesh position={[0, 0.05, -0.02]}>
            <sphereGeometry args={[0.143, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color="#1f1814" roughness={0.85} />
          </mesh>
        </group>
      </group>

      {/* Small batch of seated students */}
      <instancedMesh ref={stuTorsoRef} args={[geo.stuTorso, undefined, STUDENT_SEATS.length]} castShadow visible={false}>
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={stuHeadRef} args={[geo.stuHead, undefined, STUDENT_SEATS.length]} castShadow visible={false}>
        <meshStandardMaterial roughness={0.65} />
      </instancedMesh>
    </>
  );
}
