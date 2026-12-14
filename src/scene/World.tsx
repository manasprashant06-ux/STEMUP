import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, Lightformer, Sparkles } from '@react-three/drei';
import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { CameraRig } from './CameraRig';
import { Room } from './Room';
import { live, useStore } from '../lib/store';
import { Fx } from './Fx';

export default function World() {
  return (
    <Canvas
      className="world"
      shadows
      dpr={[1, 1.75]}
      camera={{ fov: 32, near: 0.1, far: 90, position: [12.8, 13.6, 16.8] }}
      gl={{ antialias: false, powerPreference: 'high-performance', alpha: false }}
      onCreated={({ gl }) => {
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
        // Hide the boot screen once the first frames are on screen.
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => useStore.getState().setReady(true), 500)));
      }}
    >
      <color attach="background" args={['#0d0b09']} />
      <fog attach="fog" args={['#0d0b09', 22, 48]} />

      <hemisphereLight args={['#ffe3bd', '#1a120a', 0.55]} />
      <directionalLight
        position={[6, 13, 7]}
        intensity={2.6}
        color="#ffd7a0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
      <pointLight position={[-7, 4, -5]} intensity={40} color="#4fd1c0" distance={22} />
      <pointLight position={[7, 3, -6]} intensity={55} color="#ff7a3c" distance={22} />

      <Suspense fallback={null}>
        <Environment resolution={128} frames={1}>
          <Lightformer form="rect" intensity={2.2} color="#ffd9a8" position={[0, 8, 4]} scale={[14, 6, 1]} rotation-x={Math.PI / 2} />
          <Lightformer form="rect" intensity={1.2} color="#7fe3d3" position={[-8, 3, 0]} scale={[8, 4, 1]} rotation-y={Math.PI / 2} />
        </Environment>
        <Room />
        <Fx />
        <Sparkles count={70} scale={[16, 7, 16]} position={[0, 3.5, 0]} size={2.4} speed={live.reduced ? 0 : 0.25} color="#ffb020" opacity={0.7} />
      </Suspense>

      <CameraRig />

      <EffectComposer multisampling={4} enableNormalPass={false}>
        <Bloom mipmapBlur intensity={0.95} luminanceThreshold={1} luminanceSmoothing={0.2} radius={0.7} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Vignette eskil={false} offset={0.22} darkness={0.75} />
        <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.22} />
      </EffectComposer>
    </Canvas>
  );
}
