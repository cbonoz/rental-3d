import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { SceneSpec, Vec3 } from "../../shared/schema";
import { useViewer } from "../store";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* ------------------------------------------------------------------ */
/* Fire (fire pit / fireplace)                                         */
/* ------------------------------------------------------------------ */

function FireFX({ position, active }: { position: Vec3; active: boolean }) {
  const group = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const flames = useRef<(THREE.Mesh | null)[]>([]);
  const boost = useRef(active ? 1 : 0);
  const meta = useMemo(
    () => [
      { p: [-0.11, 0.24, 0.0], s: [0.16, 0.32, 0.16], c: "#ff8b2c" },
      { p: [0.11, 0.26, 0.04], s: [0.14, 0.26, 0.14], c: "#ff7a1f" },
      { p: [0.0, 0.32, 0.1], s: [0.2, 0.42, 0.2], c: "#ffb347" },
      { p: [0.02, 0.2, -0.09], s: [0.13, 0.2, 0.13], c: "#ffd166" },
      { p: [-0.02, 0.28, 0.0], s: [0.11, 0.3, 0.11], c: "#ffe08a" },
    ],
    []
  );
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    boost.current += ((active ? 1 : 0) - boost.current) * (1 - Math.exp(-Math.min(dt, 0.05) * 5));
    const level = boost.current;
    const b = 0.18 + level * 1.08;
    if (group.current) group.current.visible = level > 0.015;
    flames.current.forEach((m, i) => {
      if (!m) return;
      const m0 = meta[i];
      const k = 0.82 + 0.28 * Math.sin(t * (7 + i * 2.3) + i * 1.7) + 0.1 * Math.sin(t * (13 + i) + i);
      m.scale.set(m0.s[0] * b * (0.9 + 0.12 * Math.sin(t * 6 + i)), m0.s[1] * b * k, m0.s[2] * b);
      m.position.x = m0.p[0] + Math.sin(t * 4 + i * 2.1) * 0.035;
      m.position.z = m0.p[2] + Math.cos(t * 3.4 + i) * 0.03;
      (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, level * 1.25) * 0.88;
    });
    if (light.current) {
      light.current.intensity = level * 4.3 * (0.86 + 0.14 * Math.sin(t * 11));
    }
  });
  return (
    <group ref={group} position={position}>
      {meta.map((m, i) => (
        <mesh
          key={i}
          ref={(el) => {
            flames.current[i] = el;
          }}
          position={m.p as Vec3}
          scale={m.s as Vec3}
        >
          <sphereGeometry args={[1, 12, 12]} />
          <meshBasicMaterial color={m.c} transparent opacity={0.88} depthWrite={false} />
        </mesh>
      ))}
      <pointLight ref={light} color="#ff9a4a" intensity={1} distance={7} decay={1.7} position={[0, 0.55, 0]} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Steam puffs                                                         */
/* ------------------------------------------------------------------ */

function SteamFX({ position, active }: { position: Vec3; active: boolean }) {
  const puffs = useRef<(THREE.Mesh | null)[]>([]);
  const clock = useRef(0);
  const phases = useMemo(() => Array.from({ length: 7 }, (_, i) => (i / 7) * 1.0), []);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05);
    clock.current += d * (active ? 1 : 0.35);
    const t = clock.current;
    puffs.current.forEach((m, i) => {
      if (!m) return;
      const life = 2.4;
      const p = ((t + phases[i] * life) % life) / life;
      m.position.set(
        Math.sin(p * 5 + i * 1.9) * 0.09 * (0.4 + p),
        0.34 + p * 1.05,
        Math.cos(p * 4 + i * 1.3) * 0.07 * (0.4 + p)
      );
      const s = 0.05 + p * 0.13;
      m.scale.set(s, s, s);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = active ? Math.sin(Math.PI * p) * 0.34 : 0;
    });
  });
  return (
    <group position={position}>
      {phases.map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            puffs.current[i] = el;
          }}
        >
          <sphereGeometry args={[1, 10, 10]} />
          <meshBasicMaterial color="#f4f8fa" transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Shower rain                                                         */
/* ------------------------------------------------------------------ */

function WaterFX({ position, active }: { position: Vec3; active: boolean }) {
  const group = useRef<THREE.Group>(null);
  const drops = useRef<(THREE.Mesh | null)[]>([]);
  const clock = useRef(0);
  const data = useMemo(() => {
    const arr: { x: number; z: number; phase: number; speed: number }[] = [];
    for (let i = 0; i < 30; i++) {
      const a = i * 2.399963;
      const r = 0.05 + ((i * 37) % 100) / 100 * 0.24;
      arr.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        phase: ((i * 53) % 100) / 100,
        speed: 2.2 + ((i * 17) % 100) / 100 * 0.9,
      });
    }
    return arr;
  }, []);
  const dropLen = 1.86;
  useFrame((_, dt) => {
    if (group.current) group.current.visible = active;
    if (!active) return;
    clock.current += Math.min(dt, 0.05);
    drops.current.forEach((m, i) => {
      if (!m) return;
      const d = data[i];
      const p = (clock.current * d.speed + d.phase * dropLen) % dropLen;
      m.position.set(d.x * (0.6 + p * 0.25), -p + 0.05, d.z * (0.6 + p * 0.25));
    });
  });
  return (
    <group ref={group} position={position} visible={active}>
      {data.map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            drops.current[i] = el;
          }}
        >
          <cylinderGeometry args={[0.008, 0.008, 0.16, 5]} />
          <meshBasicMaterial color="#bfe6f4" transparent opacity={0.7} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Wi-Fi rings                                                         */
/* ------------------------------------------------------------------ */

function RingsFX({ position, active }: { position: Vec3; active: boolean }) {
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  const clock = useRef(0);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05);
    clock.current += d * (active ? 1 : 0.25);
    rings.current.forEach((m, i) => {
      if (!m) return;
      const p = (clock.current * 0.5 + i / 3) % 1;
      const s = 0.6 + p * 3.0;
      m.scale.set(s, s, s);
      m.position.y = 0.05 + p * 0.9;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = active ? (1 - p) * 0.85 : 0;
    });
  });
  return (
    <group position={position}>
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          ref={(el) => {
            rings.current[i] = el;
          }}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <torusGeometry args={[0.22, 0.018, 8, 40]} />
          <meshBasicMaterial color="#8fe3ea" transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Air flow from the AC unit                                           */
/* ------------------------------------------------------------------ */

function AirFX({ position, active, direction }: { position: Vec3; active: boolean; direction: Vec3 }) {
  const group = useRef<THREE.Group>(null);
  const particles = useRef<(THREE.Mesh | null)[]>([]);
  const clock = useRef(0);
  const data = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        phase: i / 12,
        side: (i % 3) - 1,
        lane: (i % 2 ? 1 : -1) * 0.06,
      })),
    []
  );
  useFrame((_, dt) => {
    if (group.current) group.current.visible = active;
    if (!active) return;
    clock.current += Math.min(dt, 0.05);
    const [dx, , dz] = direction;
    const sx = -dz;
    const sz = dx;
    particles.current.forEach((m, i) => {
      if (!m) return;
      const d = data[i];
      const p = (clock.current * 0.55 + d.phase) % 1;
      const dist = 0.18 + p * 1.9;
      const wave = Math.sin(p * 9 + i) * 0.13 + d.side * 0.14;
      m.position.set(
        dx * dist + sx * wave,
        -0.05 - p * 0.95 + Math.sin(p * 7 + i * 2) * 0.05 + d.lane,
        dz * dist + sz * wave
      );
      const s = 0.035 + (1 - p) * 0.02;
      m.scale.set(s, s, s);
      (m.material as THREE.MeshBasicMaterial).opacity = Math.sin(Math.PI * p) * 0.75;
    });
  });
  return (
    <group ref={group} position={position} visible={active}>
      {data.map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            particles.current[i] = el;
          }}
        >
          <sphereGeometry args={[1, 8, 8]} />
          <meshBasicMaterial color="#d6f0ff" transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Warm glow                                                           */
/* ------------------------------------------------------------------ */

function GlowFX({ position, active }: { position: Vec3; active: boolean }) {
  const light = useRef<THREE.PointLight>(null);
  const halo = useRef<THREE.Mesh>(null);
  const boost = useRef(0);
  useFrame((state, dt) => {
    boost.current += ((active ? 1 : 0) - boost.current) * (1 - Math.exp(-Math.min(dt, 0.05) * 5));
    const t = state.clock.elapsedTime;
    if (light.current) light.current.intensity = boost.current * (1.7 + 0.2 * Math.sin(t * 3));
    if (halo.current) {
      const s = 0.7 + boost.current * 0.5;
      halo.current.scale.set(s, s, s);
      (halo.current.material as THREE.MeshBasicMaterial).opacity = boost.current * 0.16;
    }
  });
  return (
    <group position={position}>
      <pointLight ref={light} color="#ffd9a0" intensity={0} distance={4} decay={1.9} />
      <mesh ref={halo}>
        <sphereGeometry args={[0.18, 16, 16]} />
        <meshBasicMaterial color="#ffe2a8" transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Sparkles around the sculptural walls                                */
/* ------------------------------------------------------------------ */

function ShimmerFX({ position, active }: { position: Vec3; active: boolean }) {
  const group = useRef<THREE.Group>(null);
  const sparks = useRef<(THREE.Mesh | null)[]>([]);
  const data = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => {
        const a = i * 2.399963;
        const r = 0.25 + ((i * 29) % 100) / 100 * 0.55;
        return {
          x: Math.cos(a) * r,
          y: ((i * 41) % 100) / 100 * 0.9 - 0.1,
          z: Math.sin(a) * r * 0.5,
          speed: 2.2 + ((i * 13) % 100) / 100 * 2.5,
          phase: i * 1.37,
        };
      }),
    []
  );
  useFrame((state, dt) => {
    const boost = active ? 1 : 0;
    if (group.current) {
      const cur = group.current.scale.x;
      group.current.scale.setScalar(cur + (boost - cur) * (1 - Math.exp(-Math.min(dt, 0.05) * 5)));
      group.current.visible = cur > 0.02;
    }
    if (!active) return;
    const t = state.clock.elapsedTime;
    sparks.current.forEach((m, i) => {
      if (!m) return;
      const d = data[i];
      const tw = Math.max(0, Math.sin(t * d.speed + d.phase));
      const s = 0.035 + tw * 0.05;
      m.scale.setScalar(s);
      m.rotation.y = t * 1.5 + i;
      (m.material as THREE.MeshBasicMaterial).opacity = 0.35 + tw * 0.65;
    });
  });
  return (
    <group ref={group} position={position} scale={0.001}>
      {data.map((d, i) => (
        <mesh
          key={i}
          ref={(el) => {
            sparks.current[i] = el;
          }}
          position={[d.x, d.y, d.z]}
        >
          <octahedronGeometry args={[1, 0]} />
          <meshBasicMaterial color="#fff1bf" transparent opacity={0.9} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Leaves drifting through the backyard                                */
/* ------------------------------------------------------------------ */

function LeavesFX({ position, active }: { position: Vec3; active: boolean }) {
  const group = useRef<THREE.Group>(null);
  const leaves = useRef<(THREE.Mesh | null)[]>([]);
  const clock = useRef(0);
  const data = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        r: 0.35 + (((i * 37) % 100) / 100) * 0.95,
        a: i * 2.399963,
        speed: 0.16 + (((i * 23) % 100) / 100) * 0.14,
        spin: 1.2 + (((i * 11) % 100) / 100) * 2.2,
        phase: ((i * 41) % 100) / 100,
        color: ["#7fa65a", "#d9a441", "#b7653a", "#93b06a"][i % 4],
      })),
    []
  );
  useFrame((_, dt) => {
    if (group.current) group.current.visible = active;
    if (!active) return;
    clock.current += Math.min(dt, 0.05);
    const t = clock.current;
    leaves.current.forEach((m, i) => {
      if (!m) return;
      const d = data[i];
      const p = (t * d.speed + d.phase) % 1;
      const ang = d.a + t * 0.35;
      m.position.set(
        Math.cos(ang) * d.r * (0.5 + 0.5 * p) + Math.sin(t * 1.3 + i) * 0.22,
        0.55 - p * 1.65,
        Math.sin(ang) * d.r * (0.5 + 0.5 * p) + Math.cos(t * 1.1 + i) * 0.18
      );
      m.rotation.set(t * d.spin + i, t * d.spin * 0.7, Math.sin(t * 2 + i) * 0.8);
      (m.material as THREE.MeshBasicMaterial).opacity = Math.sin(Math.PI * p) * 0.9;
    });
  });
  return (
    <group ref={group} position={position} visible={active}>
      {data.map((d, i) => (
        <mesh
          key={i}
          ref={(el) => {
            leaves.current[i] = el;
          }}
        >
          <planeGeometry args={[0.09, 0.055]} />
          <meshBasicMaterial color={d.color} side={THREE.DoubleSide} transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Parking spot ping (expanding rings on the ground)                   */
/* ------------------------------------------------------------------ */

function PingFX({ position, active }: { position: Vec3; active: boolean }) {
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  const clock = useRef(0);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05);
    clock.current += d * (active ? 1 : 0.3);
    rings.current.forEach((m, i) => {
      if (!m) return;
      const p = (clock.current * 0.6 + i / 2) % 1;
      const s = 0.8 + p * 3.2;
      m.scale.set(s, s, s);
      (m.material as THREE.MeshBasicMaterial).opacity = active ? (1 - p) * 0.7 : 0;
    });
  });
  return (
    <group position={[position[0], 0.07, position[2]]}>
      {[0, 1].map((i) => (
        <mesh
          key={i}
          ref={(el) => {
            rings.current[i] = el;
          }}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[0.62, 0.72, 44]} />
          <meshBasicMaterial color="#ffe3a3" transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Ambient fireflies around the yard                                   */
/* ------------------------------------------------------------------ */

function Fireflies({ spec }: { spec: SceneSpec }) {
  const outdoor = spec.rooms.find((r) => !r.enclosed);
  const count = outdoor ? 20 : 0;
  const points = useRef<THREE.Points>(null);
  const dotTex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,246,200,1)");
    g.addColorStop(0.35, "rgba(255,230,140,0.85)");
    g.addColorStop(1, "rgba(255,220,120,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    if (outdoor) {
      for (let i = 0; i < count; i++) {
        const a = i * 2.399963;
        const rx = outdoor.x + (0.15 + ((i * 37) % 80) / 100 * 0.7) * outdoor.w;
        const rz = outdoor.z + (0.15 + ((i * 53) % 80) / 100 * 0.7) * outdoor.d;
        arr[i * 3] = rx + Math.cos(a) * 0.4;
        arr[i * 3 + 1] = 0.7 + ((i * 23) % 100) / 100 * 1.4;
        arr[i * 3 + 2] = rz + Math.sin(a) * 0.4;
      }
    }
    return arr;
  }, [count, outdoor]);
  useFrame((state) => {
    if (!points.current || count === 0) return;
    const t = state.clock.elapsedTime;
    points.current.rotation.y = Math.sin(t * 0.12) * 0.04;
    points.current.position.y = Math.sin(t * 0.5) * 0.08;
    (points.current.material as THREE.PointsMaterial).opacity = 0.55 + 0.25 * Math.sin(t * 1.7);
  });
  if (!outdoor) return null;
  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={dotTex}
        color="#fff0b8"
        size={0.13}
        sizeAttenuation
        transparent
        opacity={0.8}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ------------------------------------------------------------------ */
/* Dispatcher                                                          */
/* ------------------------------------------------------------------ */

export function Effects({ spec }: { spec: SceneSpec }) {
  const activeEffect = useViewer((s) => s.activeEffect);
  const objects = useViewer((s) => s.objects);
  const roomOf = (id: string) => spec.rooms.find((r) => r.id === id);

  return (
    <group>
      {spec.hotspots.map((h) => {
        const active = activeEffect?.hotspotId === h.id && activeEffect.type === h.effect.type;
        const pos = h.effect.position ?? h.position;
        switch (h.effect.type) {
          case "fire":
            // Fire pit and indoor fireplace/stove share state with clicking the object itself.
            return (
              <FireFX
                key={h.id}
                position={pos}
                active={
                  h.id === "fire-pit"
                    ? (objects.firepit ?? true)
                    : h.id === "fireplace"
                      ? Boolean(objects.fireplace)
                      : active
                }
              />
            );
          case "steam":
            return (
              <SteamFX
                key={h.id}
                position={pos}
                active={h.id === "kitchen" ? Boolean(objects.coffee) : active}
              />
            );
          case "water":
            return (
              <WaterFX
                key={h.id}
                position={pos}
                active={h.id === "bathroom" ? Boolean(objects.shower) : active}
              />
            );
          case "rings":
            return <RingsFX key={h.id} position={pos} active={active} />;
          case "glow":
            // Lamps produce their own light/glow in Props.tsx from lamp:<propId> state.
            return null;
          case "shimmer":
            return <ShimmerFX key={h.id} position={pos} active={active} />;
          case "leaves":
            return <LeavesFX key={h.id} position={pos} active={active} />;
          case "ping":
            return <PingFX key={h.id} position={pos} active={active} />;
          case "air": {
            const room = roomOf(h.roomId);
            let dx = 0, dz = 1;
            if (room) {
              const cx = room.x + room.w / 2, cz = room.z + room.d / 2;
              const vx = cx - pos[0], vz = cz - pos[2];
              const len = Math.hypot(vx, vz) || 1;
              dx = vx / len;
              dz = vz / len;
            }
            return (
              <AirFX
                key={h.id}
                position={pos}
                active={h.id === "climate" ? Boolean(objects.ac) : active}
                direction={[dx, 0, dz]}
              />
            );
          }
          default:
            return null;
        }
      })}
      <Fireflies spec={spec} />
    </group>
  );
}

void clamp;
