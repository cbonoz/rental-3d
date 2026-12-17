import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import type { Palette, SceneSpec } from "../../shared/schema.ts";
import { House } from "./House.tsx";
import { Hotspots } from "./Hotspots.tsx";
import { Effects } from "./Effects.tsx";
import { CameraRig } from "./CameraRig.tsx";
import { grassTexture } from "../textures.ts";

function Ground({ palette }: { palette: Palette }) {
  const tex = useMemo(() => grassTexture(palette.grass, 46, 46), [palette.grass]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.14, 0]} receiveShadow>
      <circleGeometry args={[95, 72]} />
      <meshStandardMaterial map={tex} roughness={1} />
    </mesh>
  );
}

function SkyDome({ palette }: { palette: Palette }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color(palette.skyTop) },
          bottom: { value: new THREE.Color(palette.skyBottom) },
        },
        vertexShader: `
          varying vec3 vPos;
          void main() {
            vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 top;
          uniform vec3 bottom;
          varying vec3 vPos;
          void main() {
            float h = clamp(normalize(vPos).y * 1.6 + 0.25, 0.0, 1.0);
            vec3 col = mix(bottom, top, pow(h, 0.75));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    [palette.skyTop, palette.skyBottom]
  );
  return (
    <mesh material={mat} renderOrder={-10}>
      <sphereGeometry args={[150, 24, 16]} />
    </mesh>
  );
}

function Clouds() {
  const group = useRef<THREE.Group>(null);
  const clouds = useMemo(
    () => [
      { p: [-34, 23, -44], s: 1.0 },
      { p: [24, 27, -52], s: 1.3 },
      { p: [46, 21, -24], s: 0.85 },
      { p: [-52, 25, -16], s: 1.1 },
    ],
    []
  );
  useFrame((state) => {
    if (group.current) group.current.position.x = Math.sin(state.clock.elapsedTime * 0.02) * 2.5;
  });
  return (
    <group ref={group}>
      {clouds.map((c, ci) => (
        <group key={ci} position={c.p as [number, number, number]} scale={[c.s, c.s, c.s]}>
          {[
            [-2.2, 0, 0, 2.0],
            [0, 0.5, 0.3, 2.6],
            [2.4, 0.1, 0, 1.9],
            [0.9, -0.4, 0.8, 1.8],
            [-1.0, -0.3, -0.5, 1.7],
          ].map(([x, y, z, r], i) => (
            <mesh key={i} position={[x, y, z]}>
              <sphereGeometry args={[r, 14, 10]} />
              <meshStandardMaterial color="#ffffff" roughness={1} transparent opacity={0.86} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

export function ViewerScene({ spec }: { spec: SceneSpec }) {
  return (
    <div className="canvas-wrap">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        gl={{ alpha: false, antialias: true, powerPreference: "high-performance" }}
        camera={{ fov: 50, near: 0.08, far: 260, position: spec.cameras.intro.position }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.02;
        }}
      >
        <fog attach="fog" args={[spec.palette.skyBottom, 55, 150]} />
        <SkyDome palette={spec.palette} />
        <hemisphereLight args={[spec.palette.skyTop, "#c9c3b5", 1.0]} />
        <ambientLight intensity={0.22} />
        <directionalLight
          position={[14, 24, 13]}
          intensity={2.3}
          color="#fff6e6"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0004}
          shadow-normalBias={0.035}
        >
          <orthographicCamera attach="shadow-camera" args={[-17, 17, 17, -17, 1, 80]} />
        </directionalLight>
        <directionalLight position={[-12, 10, -10]} intensity={0.35} color="#cfe0f0" />
        <Ground palette={spec.palette} />
        <Clouds />
        <Suspense fallback={null}>
          <House spec={spec} />
        </Suspense>
        <Effects spec={spec} />
        <Hotspots spec={spec} />
        <CameraRig spec={spec} />
      </Canvas>
    </div>
  );
}
