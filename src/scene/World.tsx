import { Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, Sparkles } from '@react-three/drei';
import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { CameraRig } from './CameraRig';
import { Room } from './Room';
import { live, useStore } from '../lib/store';
import { Fx } from './Fx';

const isCompactGpu =
  typeof window !== 'undefined' && window.matchMedia('(max-width: 1024px), (pointer: coarse)').matches;

function RoomLights() {
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const dirRef = useRef<THREE.DirectionalLight>(null);
  const fillRef = useRef<THREE.PointLight>(null);
  const boostRef = useRef(0);

  useFrame(({ gl }, delta) => {
    const dt = Math.min(delta, 0.05);
    const bookingActive = ['book', 'room', 'events', 'bookings'].includes(live.page) ? 1 : 0;
    boostRef.current = THREE.MathUtils.damp(boostRef.current, bookingActive, live.reduced ? 30 : 4.5, dt);
    const k = boostRef.current;
    if (hemiRef.current) hemiRef.current.intensity = 0.58 + k * (isCompactGpu ? 1.05 : 0.78);
    if (dirRef.current) dirRef.current.intensity = 2.6 + k * (isCompactGpu ? 1.2 : 0.95);
    if (fillRef.current) fillRef.current.intensity = k * (isCompactGpu ? 58 : 42);
    if (isCompactGpu) gl.toneMappingExposure = 1.06 + k * 0.16;
  });

  return (
    <>
      <hemisphereLight ref={hemiRef} args={['#ffe8c8', '#2a1e13', 0.55]} />
      <directionalLight
        ref={dirRef}
        position={[6, 13, 7]}
        intensity={2.6}
        color="#ffd7a0"
        castShadow
        shadow-mapSize={isCompactGpu ? [1024, 1024] : [2048, 2048]}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-bias={isCompactGpu ? -0.0012 : -0.0004}
        shadow-normalBias={isCompactGpu ? 0.05 : 0.03}
      />
      <pointLight ref={fillRef} position={[0, 8.5, 0.5]} intensity={0} color="#ffe4bf" distance={28} />
      <pointLight position={[-7, 4, -5]} intensity={40} color="#4fd1c0" distance={22} />
      <pointLight position={[7, 3, -6]} intensity={55} color="#ff7a3c" distance={22} />
    </>
  );
}

export default function World() {
  return (
    <Canvas
      className="world"
      shadows
      dpr={isCompactGpu ? [1, 1.35] : [1, 1.75]}
      camera={{ fov: 32, near: 0.1, far: 90, position: [12.8, 13.6, 16.8] }}
      gl={{ antialias: isCompactGpu, powerPreference: 'high-performance', alpha: false }}
      onCreated={({ gl }) => {
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
        if (isCompactGpu) {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
        }
        // Hide the boot screen once the first frames are on screen.
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => useStore.getState().setReady(true), 500)));
      }}
    >
      <color attach="background" args={['#0d0b09']} />
      <fog attach="fog" args={['#0d0b09', 22, 48]} />

      <RoomLights />

      <Suspense fallback={null}>
        <Environment resolution={128} frames={1}>
          <Lightformer form="rect" intensity={2.2} color="#ffd9a8" position={[0, 8, 4]} scale={[14, 6, 1]} rotation-x={Math.PI / 2} />
          <Lightformer form="rect" intensity={1.2} color="#7fe3d3" position={[-8, 3, 0]} scale={[8, 4, 1]} rotation-y={Math.PI / 2} />
        </Environment>
        <Room />
        <Fx />
        <Sparkles
          count={isCompactGpu ? 24 : 70}
          scale={[16, 7, 16]}
          position={[0, 3.5, 0]}
          size={2.4}
          speed={live.reduced ? 0 : 0.25}
          color="#ffb020"
          opacity={0.7}
        />
      </Suspense>

      <CameraRig />

      {/* Mobile/tablet WebGL2 GPUs flicker under multisampled EffectComposer; keep full post FX on desktop only. */}
      {!isCompactGpu && (
        <EffectComposer multisampling={4} enableNormalPass={false}>
          <Bloom mipmapBlur intensity={0.95} luminanceThreshold={1} luminanceSmoothing={0.2} radius={0.7} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette eskil={false} offset={0.22} darkness={0.75} />
          <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.22} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
