import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { RoundedBox, useTexture } from "@react-three/drei";
import type { Palette, Prop } from "../../shared/schema";
import { useInteract, useObjectOn } from "../interactions";
import {
  blanketTexture,
  booksTexture,
  rugTexture,
} from "../textures";

type V3 = [number, number, number];

/* ------------------------------------------------------------------ */
/* Tiny primitive helpers                                              */
/* ------------------------------------------------------------------ */

function B({
  p,
  s,
  c,
  r,
  rough = 0.85,
  metal = 0,
  cast = true,
  op,
  emissive,
  ei = 0,
}: {
  p: V3;
  s: V3;
  c: string;
  r?: V3;
  rough?: number;
  metal?: number;
  cast?: boolean;
  op?: number;
  emissive?: string;
  ei?: number;
}) {
  return (
    <mesh position={p} rotation={r} castShadow={cast} receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial
        color={c}
        roughness={rough}
        metalness={metal}
        transparent={op !== undefined}
        opacity={op ?? 1}
        emissive={emissive ?? "#000000"}
        emissiveIntensity={ei}
      />
    </mesh>
  );
}

function RB({
  p,
  s,
  c,
  r,
  radius = 0.05,
  rough = 0.85,
  metal = 0,
  cast = true,
}: {
  p: V3;
  s: V3;
  c: string;
  r?: V3;
  radius?: number;
  rough?: number;
  metal?: number;
  cast?: boolean;
}) {
  return (
    <RoundedBox
      args={s}
      radius={radius}
      smoothness={3}
      position={p}
      rotation={r}
      castShadow={cast}
      receiveShadow
    >
      <meshStandardMaterial color={c} roughness={rough} metalness={metal} />
    </RoundedBox>
  );
}

function Cyl({
  p,
  rt,
  rb,
  h,
  c,
  seg = 18,
  r,
  rough = 0.8,
  metal = 0,
  op,
  emissive,
  ei = 0,
  cast = true,
}: {
  p: V3;
  rt: number;
  rb?: number;
  h: number;
  c: string;
  seg?: number;
  r?: V3;
  rough?: number;
  metal?: number;
  op?: number;
  emissive?: string;
  ei?: number;
  cast?: boolean;
}) {
  return (
    <mesh position={p} rotation={r} castShadow={cast} receiveShadow>
      <cylinderGeometry args={[rt, rb ?? rt, h, seg]} />
      <meshStandardMaterial
        color={c}
        roughness={rough}
        metalness={metal}
        transparent={op !== undefined}
        opacity={op ?? 1}
        emissive={emissive ?? "#000000"}
        emissiveIntensity={ei}
      />
    </mesh>
  );
}

function Ball({
  p,
  rad,
  c,
  scale,
  rough = 0.8,
  seg = 16,
}: {
  p: V3;
  rad: number;
  c: string;
  scale?: V3;
  rough?: number;
  seg?: number;
}) {
  return (
    <mesh position={p} scale={scale} castShadow receiveShadow>
      <sphereGeometry args={[rad, seg, seg]} />
      <meshStandardMaterial color={c} roughness={rough} />
    </mesh>
  );
}

const GLASS = { color: "#cfe5ec", transparent: true, opacity: 0.24, roughness: 0.06, metalness: 0.1, depthWrite: false } as const;

function GlassPane({ p, s, r, op }: { p: V3; s: V3; r?: V3; op?: number }) {
  return (
    <mesh position={p} rotation={r}>
      <boxGeometry args={s} />
      <meshStandardMaterial
        color={GLASS.color}
        transparent
        opacity={op ?? GLASS.opacity}
        roughness={GLASS.roughness}
        metalness={GLASS.metalness}
        depthWrite={false}
      />
    </mesh>
  );
}

function shadowOn(meshes: boolean) {
  return meshes;
}

/* ------------------------------------------------------------------ */
/* Prop dispatcher                                                     */
/* ------------------------------------------------------------------ */

export function PropView({ prop, palette }: { prop: Prop; palette: Palette }) {
  const y = prop.y ?? 0;
  const rot = prop.rot ?? 0;
  let body: React.ReactNode;
  switch (prop.kind) {
    case "sofa":
      body = <Sofa palette={palette} />;
      break;
    case "armchair":
      body = <Armchair palette={palette} />;
      break;
    case "coffeeTable":
      body = <CoffeeTable palette={palette} />;
      break;
    case "rug":
      body = <Rug prop={prop} palette={palette} />;
      break;
    case "floorLamp":
      body = <FloorLamp propId={prop.id} />;
      break;
    case "tableLamp":
      body = <TableLamp propId={prop.id} />;
      break;
    case "plant":
      body = <Plant seed={prop.seed ?? 1} />;
      break;
    case "bookshelf":
      body = <Bookshelf w={prop.w ?? 1.1} />;
      break;
    case "desk":
      body = <Desk w={prop.w ?? 1.1} />;
      break;
    case "deskChair":
      body = <DeskChair palette={palette} />;
      break;
    case "laptop":
      body = <Laptop />;
      break;
    case "kitchenRun":
      body = <KitchenRun w={prop.w ?? 2.4} palette={palette} />;
      break;
    case "fridge":
      body = <Fridge />;
      break;
    case "coffeeMaker":
      body = <CoffeeMaker />;
      break;
    case "diningTable":
      body = <DiningTable palette={palette} variant={prop.variant} />;
      break;
    case "diningChair":
      body = <DiningChair palette={palette} />;
      break;
    case "bed":
      body = <Bed palette={palette} variant={prop.variant} />;
      break;
    case "nightstand":
      body = <Nightstand />;
      break;
    case "wardrobe":
      body = <Wardrobe w={prop.w ?? 1.2} palette={palette} />;
      break;
    case "shower":
      body = <Shower />;
      break;
    case "vanity":
      body = <Vanity palette={palette} />;
      break;
    case "toilet":
      body = <Toilet />;
      break;
    case "washer":
      body = <LaundryMachine prop={prop} variant="washer" />;
      break;
    case "dryer":
      body = <LaundryMachine prop={prop} variant="dryer" />;
      break;
    case "shelf":
      body = <Shelf w={prop.w ?? 1.4} palette={palette} />;
      break;
    case "firePit":
      body = <FirePit />;
      break;
    case "outdoorChair":
      body = <OutdoorChair palette={palette} />;
      break;
    case "tree":
      body = <Tree seed={prop.seed ?? 1} variant={prop.variant ?? "pine"} />;
      break;
    case "car":
      body = <Car />;
      break;
    case "stone":
      body = (
        <mesh position={[0, 0.03, 0]} scale={[1, 1, 0.72]} castShadow receiveShadow>
          <cylinderGeometry args={[0.34, 0.37, 0.06, 14]} />
          <meshStandardMaterial color="#b8b2a6" roughness={1} />
        </mesh>
      );
      break;
    case "photoFrame":
      body = <PhotoFrame prop={prop} />;
      break;
    case "acUnit":
      body = <ACUnit />;
      break;
    case "keypad":
      body = <Keypad />;
      break;
    case "pool":
      body = <Pool prop={prop} />;
      break;
    case "hotTub":
      body = <HotTub />;
      break;
    case "fireplace":
      body = <Fireplace />;
      break;
    case "woodStove":
      body = <WoodStove />;
      break;
    case "tv":
      body = <TV prop={prop} />;
      break;
    case "grill":
      body = <Grill />;
      break;
    case "telescope":
      body = <Telescope />;
      break;
    default:
      body = null;
  }
  if (!body) return null;
  return (
    <group position={[prop.x, y, prop.z]} rotation={[0, rot, 0]}>
      {body}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Living room                                                         */
/* ------------------------------------------------------------------ */

function Sofa({ palette }: { palette: Palette }) {
  const frame = "#cfc6b6";
  const cushion = "#e7e0d3";
  return (
    <group>
      <RB p={[0, 0.3, 0]} s={[2.1, 0.24, 0.84]} c={frame} radius={0.06} />
      <RB p={[-0.5, 0.46, 0.05]} s={[0.97, 0.18, 0.72]} c={cushion} radius={0.06} />
      <RB p={[0.5, 0.46, 0.05]} s={[0.97, 0.18, 0.72]} c={cushion} radius={0.06} />
      <RB p={[0, 0.7, -0.33]} s={[2.1, 0.72, 0.2]} c={frame} radius={0.06} />
      <RB p={[-0.5, 0.76, -0.19]} s={[0.94, 0.42, 0.16]} c={cushion} radius={0.06} r={[-0.14, 0, 0]} />
      <RB p={[0.5, 0.76, -0.19]} s={[0.94, 0.42, 0.16]} c={cushion} radius={0.06} r={[-0.14, 0, 0]} />
      <RB p={[-0.96, 0.52, 0]} s={[0.2, 0.56, 0.86]} c={frame} radius={0.06} />
      <RB p={[0.96, 0.52, 0]} s={[0.2, 0.56, 0.86]} c={frame} radius={0.06} />
      <RB p={[-0.62, 0.64, -0.02]} s={[0.36, 0.36, 0.13]} c={palette.accent} radius={0.06} r={[0.16, 0.28, 0.08]} />
      <RB p={[0.64, 0.64, -0.02]} s={[0.36, 0.36, 0.13]} c={palette.accentSoft} radius={0.06} r={[0.16, -0.3, -0.06]} />
      {[-0.95, 0.95].map((x) =>
        [-0.32, 0.32].map((z) => <Cyl key={`${x}${z}`} p={[x, 0.09, z]} rt={0.035} rb={0.025} h={0.18} c="#8a6a48" seg={8} />)
      )}
    </group>
  );
}

function Armchair({ palette }: { palette: Palette }) {
  const frame = "#cfc6b6";
  const cushion = "#e7e0d3";
  return (
    <group>
      <RB p={[0, 0.3, 0]} s={[0.92, 0.24, 0.84]} c={frame} radius={0.06} />
      <RB p={[0, 0.46, 0.05]} s={[0.66, 0.18, 0.72]} c={cushion} radius={0.06} />
      <RB p={[0, 0.7, -0.33]} s={[0.92, 0.72, 0.2]} c={frame} radius={0.06} />
      <RB p={[0, 0.76, -0.19]} s={[0.64, 0.42, 0.16]} c={cushion} radius={0.06} r={[-0.14, 0, 0]} />
      <RB p={[-0.38, 0.52, 0]} s={[0.17, 0.54, 0.86]} c={frame} radius={0.06} />
      <RB p={[0.38, 0.52, 0]} s={[0.17, 0.54, 0.86]} c={frame} radius={0.06} />
      <RB p={[0, 0.62, 0.0]} s={[0.36, 0.34, 0.12]} c={palette.accentSoft} radius={0.06} r={[0.16, 0.12, 0.05]} />
      {[-0.36, 0.36].map((x) =>
        [-0.32, 0.32].map((z) => <Cyl key={`${x}${z}`} p={[x, 0.09, z]} rt={0.03} rb={0.022} h={0.18} c="#8a6a48" seg={8} />)
      )}
    </group>
  );
}

function CoffeeTable({ palette }: { palette: Palette }) {
  const wood = "#a87a52";
  return (
    <group>
      <RB p={[0, 0.4, 0]} s={[1.0, 0.055, 0.56]} c={wood} radius={0.025} />
      <B p={[0, 0.17, 0]} s={[0.86, 0.03, 0.42]} c="#96704c" />
      {[-0.44, 0.44].map((x) =>
        [-0.2, 0.2].map((z) => <B key={`${x}${z}`} p={[x, 0.2, z]} s={[0.045, 0.4, 0.045]} c="#8a6a48" />)
      )}
      <B p={[-0.22, 0.445, 0.02]} s={[0.26, 0.03, 0.19]} c={palette.accent} r={[0, 0.25, 0]} />
      <B p={[-0.21, 0.475, 0.02]} s={[0.23, 0.025, 0.17]} c={palette.accentSoft} r={[0, -0.1, 0]} />
      <Cyl p={[0.24, 0.455, 0.0]} rt={0.045} h={0.075} c="#f1ede4" seg={14} />
    </group>
  );
}

function Rug({ prop, palette }: { prop: Prop; palette: Palette }) {
  const w = prop.w ?? 2.4;
  const d = prop.d ?? 1.8;
  const tex = useMemo(() => rugTexture(palette.accent, palette.accentSoft), [palette.accent, palette.accentSoft]);
  return (
    <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[w, d]} />
      <meshStandardMaterial map={tex} roughness={1} />
    </mesh>
  );
}

function FloorLamp({ propId }: { propId: string }) {
  const key = `lamp:${propId}`;
  const on = useObjectOn(key, true);
  const interact = useInteract(key, true);
  return (
    <group {...interact}>
      <Cyl p={[0, 0.02, 0]} rt={0.18} h={0.04} c="#3a3d3a" metal={0.4} rough={0.5} />
      <Cyl p={[0, 0.8, 0]} rt={0.022} h={1.56} c="#3a3d3a" metal={0.5} rough={0.4} />
      <Cyl
        p={[0, 1.64, 0]}
        rt={0.17}
        rb={0.25}
        h={0.32}
        c={on ? "#fbeed4" : "#c9c1b1"}
        seg={24}
        emissive={on ? "#ffd590" : "#000000"}
        ei={on ? 1.1 : 0}
        rough={0.9}
      />
      <Ball p={[0, 1.6, 0]} rad={0.07} c={on ? "#fff2d4" : "#d5cec0"} />
      {on && (
        <pointLight position={[0, 1.58, 0.06]} color="#ffd9a0" intensity={2.4} distance={6} decay={1.8} />
      )}
      {/* generous invisible hit area for easy clicking */}
      <mesh position={[0, 0.95, 0]}>
        <boxGeometry args={[0.64, 1.95, 0.64]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function TableLamp({ propId }: { propId: string }) {
  const key = `lamp:${propId}`;
  const on = useObjectOn(key, false);
  const interact = useInteract(key, false);
  return (
    <group {...interact}>
      <Cyl p={[0, 0.015, 0]} rt={0.075} h={0.03} c="#6b655c" metal={0.3} />
      <Cyl p={[0, 0.16, 0]} rt={0.018} h={0.28} c="#6b655c" metal={0.4} />
      <Cyl
        p={[0, 0.36, 0]}
        rt={0.1}
        rb={0.16}
        h={0.22}
        c={on ? "#fbeed4" : "#cec7b9"}
        seg={20}
        emissive={on ? "#ffd590" : "#000000"}
        ei={on ? 1.15 : 0}
        rough={0.9}
      />
      {on && (
        <pointLight position={[0, 0.38, 0.04]} color="#ffd9a0" intensity={1.7} distance={4} decay={1.9} />
      )}
      <mesh position={[0, 0.27, 0]}>
        <boxGeometry args={[0.36, 0.6, 0.36]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Plant({ seed }: { seed: number }) {
  const leaves = useMemo(() => {
    const out: { pos: V3; rot: V3; scale: V3; color: string; stem: number }[] = [];
    const colors = ["#4f7a52", "#5f8f5e", "#3f6b52", "#6b9a63"];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + seed * 0.7;
      const tilt = 0.45 + ((i * 13 + seed) % 5) * 0.08;
      const h = 0.55 + ((i * 7 + seed) % 4) * 0.1;
      out.push({
        pos: [Math.cos(a) * 0.16, h + 0.22, Math.sin(a) * 0.16],
        rot: [Math.sin(a) * tilt, a, -Math.cos(a) * tilt],
        scale: [0.1, 0.3, 0.028],
        color: colors[(i + seed) % colors.length],
        stem: h,
      });
    }
    return out;
  }, [seed]);
  return (
    <group>
      <Cyl p={[0, 0.19, 0]} rt={0.21} rb={0.15} h={0.38} c="#d8cabb" seg={20} />
      <Cyl p={[0, 0.385, 0]} rt={0.19} h={0.02} c="#4b3a2c" seg={20} />
      <Cyl p={[0, 0.72, 0]} rt={0.022} rb={0.03} h={0.66} c="#4c6b45" seg={8} />
      {leaves.map((l, i) => (
        <group key={i} position={[l.pos[0] * 0.45, l.stem * 0.6 + 0.36, l.pos[2] * 0.45]} rotation={[l.rot[0] * 0.5, l.rot[1], l.rot[2] * 0.5]}>
          <Ball p={[0, 0.22, 0]} rad={1} c={l.color} scale={[l.scale[0], 0.34, l.scale[2] * 1.6]} />
        </group>
      ))}
    </group>
  );
}

function Bookshelf({ w }: { w: number }) {
  const tex = useMemo(() => booksTexture(), []);
  const wood = "#9a744e";
  const h = 1.82;
  const shelves = [0.04, 0.62, 1.2, 1.78];
  return (
    <group>
      <B p={[-w / 2 + 0.02, h / 2, 0]} s={[0.04, h, 0.32]} c={wood} />
      <B p={[w / 2 - 0.02, h / 2, 0]} s={[0.04, h, 0.32]} c={wood} />
      <B p={[0, h / 2, -0.15]} s={[w, h, 0.02]} c="#8a6844" />
      {shelves.map((y) => (
        <B key={y} p={[0, y, 0]} s={[w, 0.04, 0.32]} c={wood} />
      ))}
      {[0.34, 0.92, 1.5].map((y, i) => (
        <mesh key={y} position={[(i % 2 ? 0.06 : -0.04), y, -0.13]} receiveShadow>
          <planeGeometry args={[w - 0.12, 0.5]} />
          <meshStandardMaterial map={tex} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function Desk({ w }: { w: number }) {
  const wood = "#b0865c";
  return (
    <group>
      <RB p={[0, 0.73, 0]} s={[w, 0.05, 0.56]} c={wood} radius={0.02} />
      {[-w / 2 + 0.06, w / 2 - 0.06].map((x) =>
        [-0.23, 0.23].map((z) => <B key={`${x}${z}`} p={[x, 0.355, z]} s={[0.045, 0.71, 0.045]} c="#6f6a63" />)
      )}
      <B p={[w / 2 - 0.26, 0.64, 0.02]} s={[0.4, 0.13, 0.46]} c="#a47a52" />
      <B p={[w / 2 - 0.26, 0.64, 0.255]} s={[0.36, 0.02, 0.02]} c="#3a3b3c" metal={0.4} />
    </group>
  );
}

function DeskChair({ palette }: { palette: Palette }) {
  const wood = "#a87a52";
  return (
    <group>
      <B p={[0, 0.46, 0]} s={[0.44, 0.05, 0.44]} c={wood} />
      <B p={[0, 0.485, 0]} s={[0.4, 0.03, 0.38]} c={palette.accentSoft} />
      <B p={[0, 0.76, -0.2]} s={[0.42, 0.42, 0.045]} c={wood} r={[-0.1, 0, 0]} />
      {[-0.19, 0.19].map((x) =>
        [-0.19, 0.19].map((z) => <B key={`${x}${z}`} p={[x, 0.23, z]} s={[0.035, 0.46, 0.035]} c="#8a6544" />)
      )}
    </group>
  );
}

function Laptop() {
  return (
    <group>
      <B p={[0, 0.01, 0]} s={[0.34, 0.02, 0.24]} c="#b9bec2" metal={0.6} rough={0.35} />
      <group position={[0, 0.03, -0.11]} rotation={[-0.22, 0, 0]}>
        <B p={[0, 0.115, 0]} s={[0.34, 0.23, 0.014]} c="#b9bec2" metal={0.6} rough={0.35} />
        <B p={[0, 0.115, 0.009]} s={[0.31, 0.2, 0.004]} c="#cfe3ef" emissive="#8fb9d6" ei={0.6} rough={0.4} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Kitchen                                                             */
/* ------------------------------------------------------------------ */

function FaucetStream({ x, z, on }: { x: number; z: number; on: boolean }) {
  const drops = useRef<(THREE.Mesh | null)[]>([]);
  const clock = useRef(0);
  const data = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => ({
        phase: i / 8,
        off: ((i * 37) % 100) / 100 - 0.5,
      })),
    []
  );
  useFrame((_, dt) => {
    if (!on) return;
    clock.current += Math.min(dt, 0.05);
    drops.current.forEach((m, i) => {
      if (!m) return;
      const p = (clock.current * 2.6 + data[i].phase) % 1;
      m.position.set(x + data[i].off * 0.03, 1.165 - p * 0.2, z + Math.sin(p * 4 + i) * 0.012);
      const s = 0.008 + p * 0.006;
      m.scale.set(s, 0.05 + p * 0.05, s);
    });
  });
  if (!on) return null;
  return (
    <group>
      <mesh position={[x, 1.07, z]}>
        <cylinderGeometry args={[0.01, 0.013, 0.2, 8]} />
        <meshBasicMaterial color="#bfe6f4" transparent opacity={0.5} depthWrite={false} />
      </mesh>
      {data.map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            drops.current[i] = el;
          }}
        >
          <cylinderGeometry args={[1, 1, 1, 6]} />
          <meshBasicMaterial color="#e2f5fc" transparent opacity={0.85} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function KitchenRun({ w, palette }: { w: number; palette: Palette }) {
  const cabinet = "#ded7ca";
  const counter = "#efebe2";
  const backsplash = palette.plaster;
  const divisions = Math.max(1, Math.round(w / 0.58));
  const sinkX = -w * 0.28;
  const stoveX = w * 0.22;
  const faucetOn = useObjectOn("faucet", false);
  const faucetInteract = useInteract("faucet", false);
  return (
    <group>
      <B p={[0, 0.43, 0]} s={[w, 0.86, 0.6]} c={cabinet} />
      <B p={[0, 0.05, 0.02]} s={[w, 0.1, 0.54]} c="#b9b3a8" />
      <B p={[0, 0.905, 0.02]} s={[w + 0.04, 0.05, 0.66]} c={counter} rough={0.5} />
      <B p={[0, 1.2, -0.295]} s={[w, 0.54, 0.02]} c={backsplash} rough={0.95} />
      {/* cabinet door seams + handles */}
      {Array.from({ length: divisions - 1 }, (_, i) => {
        const x = -w / 2 + ((i + 1) * w) / divisions;
        return <B key={i} p={[x, 0.46, 0.302]} s={[0.012, 0.74, 0.012]} c="#b4ad9f" cast={false} />;
      })}
      {Array.from({ length: divisions }, (_, i) => {
        const x = -w / 2 + ((i + 0.5) * w) / divisions;
        if (Math.abs(x - sinkX) < 0.24 || Math.abs(x - stoveX) < 0.3) return null;
        return <B key={i} p={[x, 0.72, 0.315]} s={[0.12, 0.025, 0.025]} c="#4a4d4f" metal={0.6} rough={0.4} cast={false} />;
      })}
      {/* sink + faucet (click the faucet to run the water) */}
      <B p={[sinkX, 0.932, 0.03]} s={[0.46, 0.02, 0.36]} c="#9aa3a8" metal={0.7} rough={0.3} cast={false} />
      <B p={[sinkX, 0.94, 0.03]} s={[0.38, 0.012, 0.28]} c="#6f7a80" metal={0.6} rough={0.35} cast={false} />
      <group {...faucetInteract}>
        <Cyl p={[sinkX, 1.06, -0.2]} rt={0.018} h={0.27} c="#8b9499" metal={0.75} rough={0.25} seg={10} />
        <Cyl p={[sinkX, 1.19, -0.11]} rt={0.016} h={0.18} c="#8b9499" metal={0.75} rough={0.25} seg={10} r={[Math.PI / 2, 0, 0]} />
        <B p={[sinkX + 0.085, 1.05, -0.2]} s={[0.03, 0.12, 0.04]} c={faucetOn ? "#7fb6c9" : "#c9ced1"} metal={0.7} rough={0.3} cast={false} r={[0, 0, faucetOn ? -0.6 : 0]} />
        <mesh position={[sinkX, 1.07, -0.15]}>
          <boxGeometry args={[0.3, 0.36, 0.42]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
      <FaucetStream x={sinkX} z={-0.02} on={faucetOn} />
      {/* stove */}
      <B p={[stoveX, 0.935, 0.02]} s={[0.56, 0.02, 0.46]} c="#2b2d2f" rough={0.35} metal={0.2} cast={false} />
      {[-0.13, 0.13].map((dx) =>
        [-0.1, 0.1].map((dz) => (
          <Cyl key={`${dx}${dz}`} p={[stoveX + dx, 0.948, 0.02 + dz]} rt={0.075} h={0.008} c="#53575a" rough={0.4} cast={false} seg={18} />
        ))
      )}
      <B p={[stoveX, 0.5, 0.307]} s={[0.5, 0.5, 0.02]} c="#3c3f42" rough={0.35} metal={0.25} />
      <B p={[stoveX, 0.68, 0.33]} s={[0.42, 0.028, 0.028]} c="#9aa1a6" metal={0.7} rough={0.3} cast={false} />
      {/* open shelf with jars */}
      <B p={[-w * 0.14, 1.64, -0.19]} s={[w * 0.56, 0.035, 0.24]} c="#b0865c" />
      {[-0.55, -0.4, -0.24, 0.04].map((fx, i) => (
        <Cyl
          key={i}
          p={[-w * 0.14 + fx * 0.7, 1.705, -0.19]}
          rt={i % 2 ? 0.05 : 0.065}
          h={i % 2 ? 0.1 : 0.14}
          c={i % 2 ? "#e9e3d8" : palette.accentSoft}
          seg={12}
        />
      ))}
    </group>
  );
}

function Fridge() {
  // Click the door to swing it open and see the shelves inside.
  const open = useObjectOn("fridge", false);
  const interact = useInteract("fridge", false);
  const door = useRef<THREE.Group>(null);
  const angle = useRef(0);
  const light = useRef<THREE.PointLight>(null);
  useFrame((_, dt) => {
    const target = open ? 1.95 : 0;
    angle.current += (target - angle.current) * (1 - Math.exp(-Math.min(dt, 0.05) * 5));
    if (door.current) door.current.rotation.y = angle.current;
    if (light.current) light.current.intensity = (angle.current / 1.95) * 1.6;
  });
  const steel = "#c6cbcd";
  const inner = "#eef2f3";
  const shelves = [0.46, 0.94, 1.4];
  return (
    <group>
      {/* cabinet shell with an open front + real cavity */}
      <B p={[0, 1.8, 0]} s={[0.72, 0.07, 0.7]} c={steel} rough={0.35} metal={0.55} />
      <B p={[0, 0.07, 0]} s={[0.72, 0.14, 0.7]} c={steel} rough={0.35} metal={0.55} />
      <B p={[-0.335, 0.93, 0]} s={[0.05, 1.84, 0.7]} c={steel} rough={0.35} metal={0.55} />
      <B p={[0.335, 0.93, 0]} s={[0.05, 1.84, 0.7]} c={steel} rough={0.35} metal={0.55} />
      <B p={[0, 0.93, -0.325]} s={[0.72, 1.84, 0.05]} c={steel} rough={0.35} metal={0.55} />
      <B p={[0, 0.93, 0.02]} s={[0.62, 1.72, 0.012]} c={inner} rough={0.6} cast={false} />
      {/* shelves + groceries */}
      {shelves.map((y, i) => (
        <group key={y}>
          <B p={[0, y, 0.03]} s={[0.6, 0.022, 0.56]} c="#d7e6ea" op={0.82} rough={0.2} cast={false} />
          {i === 2 && (
            <>
              <B p={[-0.17, y + 0.1, 0.05]} s={[0.16, 0.19, 0.2]} c="#f2efe8" />
              <B p={[-0.17, y + 0.2, 0.05]} s={[0.16, 0.03, 0.2]} c="#6f8fa8" />
            </>
          )}
          {i === 1 && (
            <>
              <Cyl p={[-0.17, y + 0.13, 0.05]} rt={0.05} h={0.24} c="#4f8a55" seg={12} />
              <Cyl p={[0.04, y + 0.11, 0.0]} rt={0.045} h={0.2} c="#e7a13b" seg={12} />
              <B p={[0.18, y + 0.06, 0.08]} s={[0.16, 0.1, 0.12]} c="#b34a3d" />
            </>
          )}
          {i === 0 && (
            <>
              <RB p={[-0.1, y + 0.08, 0.05]} s={[0.34, 0.13, 0.24]} c="#8fb37a" radius={0.04} />
              <RB p={[0.18, y + 0.07, 0.02]} s={[0.16, 0.11, 0.2]} c="#f0c35a" radius={0.03} />
            </>
          )}
        </group>
      ))}
      <pointLight ref={light} position={[0, 1.55, 0.2]} color="#eaf6ff" intensity={0} distance={2.6} decay={2} />
      {/* hinged door */}
      <group ref={door} position={[0.33, 0, 0.35]} {...interact}>
        <group position={[-0.33, 0.93, 0]}>
          <RB p={[0, 0, 0.02]} s={[0.7, 1.84, 0.085]} c={steel} radius={0.035} rough={0.35} metal={0.55} />
          <B p={[0, 0.35, 0.068]} s={[0.68, 0.012, 0.01]} c="#8c9296" cast={false} />
          <B p={[-0.27, 0.6, 0.085]} s={[0.028, 0.34, 0.035]} c="#7d848a" metal={0.7} rough={0.3} />
          <B p={[-0.27, 0.0, 0.085]} s={[0.028, 0.5, 0.035]} c="#7d848a" metal={0.7} rough={0.3} />
          <mesh position={[0, 0, 0.02]}>
            <boxGeometry args={[0.76, 1.9, 0.24]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function CoffeeMaker() {
  // Click to switch the coffee maker on/off (steam is rendered by Effects).
  const on = useObjectOn("coffee", false);
  const interact = useInteract("coffee", false);
  return (
    <group {...interact}>
      <RB p={[0, 0.16, 0]} s={[0.2, 0.32, 0.21]} c="#2f3336" radius={0.03} rough={0.5} />
      <B p={[0, 0.33, 0.01]} s={[0.2, 0.035, 0.23]} c="#3d4245" rough={0.45} />
      <Cyl p={[0, 0.1, 0.11]} rt={0.055} h={0.13} c="#d9e2e6" rough={0.15} metal={0.1} op={0.85} seg={16} />
      <B p={[0, 0.175, 0.11]} s={[0.09, 0.02, 0.05]} c="#202325" rough={0.4} cast={false} />
      <Ball p={[0.065, 0.27, 0.115]} rad={0.012} c={on ? "#ff6a5a" : "#6a4a46"} />
      <mesh position={[0, 0.19, 0.02]}>
        <boxGeometry args={[0.34, 0.48, 0.38]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function DiningTable({ palette, variant }: { palette: Palette; variant?: string }) {
  const outdoor = variant === "outdoor";
  const wood = outdoor ? "#a57a4e" : "#a87a52";
  const base = outdoor ? "#6f5a44" : "#3f3b36";
  return (
    <group>
      <Cyl p={[0, 0.755, 0]} rt={0.56} h={0.05} c={wood} seg={32} rough={0.6} />
      <Cyl p={[0, 0.38, 0]} rt={0.065} rb={0.09} h={0.72} c={base} seg={14} metal={outdoor ? 0 : 0.3} />
      <Cyl p={[0, 0.025, 0]} rt={0.3} h={0.05} c={base} seg={24} metal={outdoor ? 0 : 0.3} />
      {outdoor ? (
        <>
          <Cyl p={[0.08, 0.83, -0.06]} rt={0.05} rb={0.065} h={0.14} c="#d9cbb8" seg={16} />
          <Cyl p={[-0.14, 0.795, 0.08]} rt={0.11} h={0.03} c="#e9e2d6" seg={20} />
        </>
      ) : (
        <>
          <Cyl p={[0.05, 0.83, -0.05]} rt={0.055} rb={0.07} h={0.14} c={palette.accentSoft} seg={16} />
          <Ball p={[0.05, 0.94, -0.05]} rad={0.06} c={palette.accent} />
          <Ball p={[0.1, 0.96, -0.02]} rad={0.045} c={palette.accentSoft} />
        </>
      )}
    </group>
  );
}

function DiningChair({ palette }: { palette: Palette }) {
  const wood = "#a87a52";
  return (
    <group>
      <B p={[0, 0.46, 0]} s={[0.42, 0.045, 0.42]} c={wood} />
      <B p={[0, 0.49, 0.01]} s={[0.37, 0.03, 0.36]} c={palette.accentSoft} />
      {[-0.18, 0.18].map((x) => (
        <B key={x} p={[x, 0.72, -0.2]} s={[0.035, 0.5, 0.035]} c="#8a6544" r={[-0.08, 0, 0]} />
      ))}
      {[0.68, 0.84].map((y) => (
        <B key={y} p={[0, y, -0.21 - (y - 0.68) * 0.08]} s={[0.38, 0.06, 0.025]} c={wood} />
      ))}
      {[-0.18, 0.18].map((x) =>
        [-0.18, 0.18].map((z) => <B key={`${x}${z}`} p={[x, 0.23, z]} s={[0.035, 0.46, 0.035]} c="#8a6544" />)
      )}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Bedroom                                                             */
/* ------------------------------------------------------------------ */

function Bed({ palette, variant }: { palette: Palette; variant?: string }) {
  const W = variant === "king" ? 2.0 : variant === "full" ? 1.45 : variant === "twin" ? 1.05 : 1.65;
  const wood = "#b78c62";
  const blanket = useMemo(() => blanketTexture(palette.accent), [palette.accent]);
  const pillowXs = W >= 1.9 ? [-0.5, 0, 0.5] : W >= 1.5 ? [-0.38, 0.38] : [-0.23, 0.23];
  const pw = W >= 1.9 ? 0.58 : W >= 1.5 ? 0.66 : 0.42;
  const legs = [-W / 2 + 0.07, W / 2 - 0.07];
  return (
    <group>
      <RB p={[0, 0.16, 0]} s={[W + 0.1, 0.26, 2.08]} c={wood} radius={0.03} />
      <RB p={[0, 0.68, -1.06]} s={[W + 0.2, 0.95, 0.08]} c={wood} radius={0.03} />
      <RB p={[0, 0.42, 0]} s={[W, 0.26, 2.0]} c="#f4f1ea" radius={0.06} rough={0.95} />
      <RB p={[0, 0.555, 0.3]} s={[W + 0.04, 0.12, 1.42]} c={palette.accentSoft} radius={0.05} rough={0.95} />
      <mesh position={[0, 0.62, 0.84]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[W - 0.06, 0.42]} />
        <meshStandardMaterial map={blanket} roughness={0.95} />
      </mesh>
      {pillowXs.map((x, i) => (
        <RB
          key={x}
          p={[x, 0.64, -0.66]}
          s={[pw, 0.15, 0.4]}
          c="#ffffff"
          radius={0.07}
          rough={0.95}
          r={[0.14, i % 2 ? 0.04 : -0.04, 0]}
        />
      ))}
      <RB p={[0.0, 0.63, -0.58]} s={[Math.min(0.42, W * 0.26), 0.13, 0.3]} c={palette.accentSoft} radius={0.06} rough={0.95} r={[0.2, 0, 0]} />
      {legs.map((x) =>
        [-0.95, 0.95].map((z) => <B key={`${x}${z}`} p={[x, 0.04, z]} s={[0.08, 0.1, 0.08]} c="#6f553c" />)
      )}
    </group>
  );
}

function Nightstand() {
  const wood = "#b0865c";
  return (
    <group>
      <B p={[0, 0.25, 0]} s={[0.44, 0.4, 0.4]} c={wood} />
      <B p={[0, 0.47, 0]} s={[0.48, 0.03, 0.44]} c="#a07a54" />
      <B p={[0, 0.31, 0.205]} s={[0.36, 0.15, 0.02]} c="#c0976c" />
      <Ball p={[0, 0.31, 0.225]} rad={0.02} c="#3d3a35" />
      {[-0.18, 0.18].map((x) =>
        [-0.16, 0.16].map((z) => <B key={`${x}${z}`} p={[x, 0.03, z]} s={[0.035, 0.06, 0.035]} c="#6f553c" />)
      )}
      <B p={[-0.1, 0.505, 0.05]} s={[0.12, 0.025, 0.16]} c="#4f6b7d" r={[0, 0.2, 0]} />
    </group>
  );
}

function Wardrobe({ w, palette }: { w: number; palette: Palette }) {
  const wood = "#b98e63";
  const h = 2.0;
  return (
    <group>
      <B p={[0, h / 2 + 0.05, 0]} s={[w, h, 0.58]} c={wood} />
      <B p={[0, h + 0.09, 0]} s={[w + 0.05, 0.06, 0.62]} c="#a67c54" />
      <B p={[-w / 4, h / 2 + 0.05, 0.295]} s={[w / 2 - 0.025, h - 0.16, 0.03]} c="#c69b70" />
      <B p={[w / 4, h / 2 + 0.05, 0.295]} s={[w / 2 - 0.025, h - 0.16, 0.03]} c="#c69b70" />
      <B p={[-0.07, 1.08, 0.325]} s={[0.025, 0.3, 0.025]} c="#3d3a35" metal={0.5} />
      <B p={[0.07, 1.08, 0.325]} s={[0.025, 0.3, 0.025]} c="#3d3a35" metal={0.5} />
      {[-w / 2 + 0.08, w / 2 - 0.08].map((x) => (
        <B key={x} p={[x, 0.03, 0.2]} s={[0.06, 0.06, 0.06]} c="#6f553c" />
      ))}
      <B p={[-w / 2 + 0.2, h + 0.25, 0]} s={[0.34, 0.24, 0.42]} c={palette.accentSoft} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Bathroom + utility                                                  */
/* ------------------------------------------------------------------ */

function Shower() {
  const frame = "#3c4043";
  const half = 0.46;
  // Click anywhere on the shower to start/stop the water.
  const interact = useInteract("shower", false);
  return (
    <group {...interact}>
      <B p={[0, 0.035, 0]} s={[0.95, 0.07, 0.95]} c="#e9e9e4" rough={0.5} />
      <B p={[0, 0.072, 0]} s={[0.8, 0.01, 0.8]} c="#d9d9d4" rough={0.4} cast={false} />
      {/* glass panels front + both sides */}
      <GlassPane p={[0, 1.06, half]} s={[0.94, 1.94, 0.02]} />
      <GlassPane p={[-half, 1.06, 0]} s={[0.02, 1.94, 0.94]} />
      <GlassPane p={[half, 1.06, 0]} s={[0.02, 1.94, 0.94]} />
      {/* frame */}
      {[[-half, half], [half, half], [-half, -half], [half, -half]].map(([x, z], i) => (
        <B key={i} p={[x, 1.02, z]} s={[0.035, 2.04, 0.035]} c={frame} metal={0.4} rough={0.4} />
      ))}
      <B p={[0, 2.03, half]} s={[0.95, 0.035, 0.035]} c={frame} metal={0.4} />
      <B p={[-half, 2.03, 0]} s={[0.035, 0.035, 0.95]} c={frame} metal={0.4} />
      <B p={[half, 2.03, 0]} s={[0.035, 0.035, 0.95]} c={frame} metal={0.4} />
      <B p={[half - 0.09, 1.05, half + 0.03]} s={[0.025, 0.34, 0.025]} c="#c9ced1" metal={0.7} rough={0.3} />
      {/* shower head */}
      <Cyl p={[-0.28, 1.42, -half + 0.03]} rt={0.018} h={1.26} c="#9aa2a6" metal={0.75} rough={0.3} seg={10} />
      <Cyl p={[-0.28, 2.05, -half + 0.17]} rt={0.016} h={0.3} c="#9aa2a6" metal={0.75} rough={0.3} seg={10} r={[Math.PI / 2, 0, 0]} />
      <Cyl p={[-0.28, 2.0, -half + 0.34]} rt={0.12} rb={0.1} h={0.025} c="#8b9397" metal={0.7} rough={0.3} seg={22} />
      <Cyl p={[-0.28, 1.15, -half + 0.06]} rt={0.04} h={0.06} c="#c9ced1" metal={0.7} seg={14} r={[Math.PI / 2, 0, 0]} />
      <B p={[0, 0.076, 0]} s={[0.42, 0.004, 0.24]} c="#b9bcbc" cast={false} />
      <mesh position={[0, 1.05, 0]}>
        <boxGeometry args={[0.98, 2.05, 0.98]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Vanity({ palette }: { palette: Palette }) {
  const wood = "#a87c55";
  return (
    <group>
      <B p={[0, 0.42, 0]} s={[0.9, 0.72, 0.48]} c={wood} />
      <B p={[0, 0.805, 0.01]} s={[0.94, 0.05, 0.52]} c="#efebe4" rough={0.4} />
      <B p={[0, 0.12, 0.235]} s={[0.8, 0.03, 0.02]} c="#8a6544" />
      <RB p={[0, 0.845, 0.02]} s={[0.48, 0.07, 0.34]} c="#fbfbf8" radius={0.04} rough={0.35} />
      <Cyl p={[0, 0.94, -0.16]} rt={0.016} h={0.18} c="#8b9499" metal={0.75} rough={0.25} seg={10} />
      <Cyl p={[0, 1.02, -0.09]} rt={0.014} h={0.15} c="#8b9499" metal={0.75} rough={0.25} seg={10} r={[Math.PI / 2, 0, 0]} />
      {/* mirror */}
      <B p={[0, 1.52, -0.235]} s={[0.68, 0.84, 0.035]} c="#3c342c" />
      <B p={[0, 1.52, -0.212]} s={[0.61, 0.77, 0.01]} c="#cfe0e8" metal={0.65} rough={0.08} cast={false} />
      {/* towel + soap */}
      <Cyl p={[0.36, 0.845, 0.1]} rt={0.035} h={0.09} c={palette.accentSoft} seg={12} />
    </group>
  );
}

function Toilet() {
  const white = "#f7f7f4";
  return (
    <group>
      <RB p={[0, 0.2, 0.08]} s={[0.34, 0.38, 0.46]} c={white} radius={0.08} rough={0.25} />
      <Cyl p={[0, 0.41, 0.08]} rt={0.19} h={0.05} c={white} seg={22} rough={0.25} />
      <RB p={[0, 0.45, 0.04]} s={[0.38, 0.045, 0.46]} c="#ffffff" radius={0.04} rough={0.3} />
      <RB p={[0, 0.56, -0.3]} s={[0.42, 0.38, 0.17]} c={white} radius={0.04} rough={0.25} />
      <Cyl p={[0, 0.752, -0.3]} rt={0.035} h={0.015} c="#c6c9c8" seg={14} metal={0.4} />
    </group>
  );
}

function LaundryMachine({ prop, variant }: { prop: Prop; variant: "washer" | "dryer" }) {
  void prop;
  // Click either machine to start/stop the laundry cycle.
  const active = useObjectOn("washer", false);
  const interact = useInteract("washer", false);
  const spinner = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (active && spinner.current) spinner.current.rotation.z -= Math.min(dt, 0.05) * 7.5;
  });
  const body = "#f1f1ee";
  return (
    <group {...interact}>
      <RB p={[0, 0.43, 0]} s={[0.62, 0.86, 0.62]} c={body} radius={0.035} rough={0.4} />
      <B p={[0, 0.8, 0.315]} s={[0.52, 0.08, 0.02]} c="#d5d7d5" />
      <Ball p={[0.2, 0.8, 0.33]} rad={0.015} c={active ? "#6ee7a0" : "#9aa39d"} />
      <Cyl p={[0, 0.46, 0.315]} rt={0.225} h={0.03} c="#b9bec1" metal={0.55} rough={0.3} seg={26} r={[Math.PI / 2, 0, 0]} />
      <Cyl p={[0, 0.46, 0.322]} rt={0.175} h={0.02} c="#46525c" rough={0.15} metal={0.35} seg={26} r={[Math.PI / 2, 0, 0]} />
      <group ref={spinner} position={[0, 0.46, 0.338]}>
        {variant === "washer" ? (
          <>
            <B p={[0.05, 0.05, 0]} s={[0.12, 0.08, 0.012]} c="#d9534f" cast={false} />
            <B p={[-0.06, 0.02, 0.005]} s={[0.11, 0.07, 0.012]} c="#4a90d9" cast={false} r={[0, 0, 0.5]} />
            <B p={[0.0, -0.07, 0]} s={[0.1, 0.1, 0.012]} c="#f0c04a" cast={false} r={[0, 0, 0.2]} />
          </>
        ) : (
          <B p={[0, 0, 0]} s={[0.3, 0.05, 0.01]} c="#7d8a93" cast={false} />
        )}
      </group>
      <B p={[-0.21, 0.72, 0.33]} s={[0.04, 0.04, 0.02]} c="#8f979c" />
      <mesh position={[0, 0.45, 0.33]}>
        <boxGeometry args={[0.66, 0.9, 0.16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Shelf({ w, palette }: { w: number; palette: Palette }) {
  return (
    <group>
      <B p={[0, 0, 0]} s={[w, 0.035, 0.26]} c="#b0865c" />
      {[-w / 2 + 0.18, w / 2 - 0.18].map((x) => (
        <B key={x} p={[x, -0.07, -0.06]} s={[0.03, 0.14, 0.04]} c="#3f3b36" />
      ))}
      {/* folded towels + basket */}
      <RB p={[-w * 0.26, 0.055, 0]} s={[0.36, 0.07, 0.22]} c="#f4f1ea" radius={0.025} />
      <RB p={[-w * 0.26, 0.125, 0]} s={[0.34, 0.065, 0.21]} c={palette.accentSoft} radius={0.025} />
      <RB p={[-w * 0.26, 0.19, 0]} s={[0.32, 0.06, 0.2]} c="#f4f1ea" radius={0.025} />
      <B p={[w * 0.16, 0.11, 0]} s={[0.34, 0.18, 0.22]} c="#c8a97e" />
      <B p={[w * 0.16, 0.11, 0.111]} s={[0.3, 0.13, 0.005]} c="#a98a60" cast={false} />
      <Cyl p={[w * 0.38, 0.13, 0]} rt={0.045} h={0.22} c={palette.accent} seg={14} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Outdoor                                                             */
/* ------------------------------------------------------------------ */

function FirePit() {
  const stones = 11;
  // Starts lit; click the fire pit to put the fire out / relight it.
  const lit = useObjectOn("firepit", true);
  const interact = useInteract("firepit", true);
  return (
    <group {...interact}>
      {Array.from({ length: stones }, (_, i) => {
        const a = (i / stones) * Math.PI * 2;
        return (
          <B
            key={i}
            p={[Math.cos(a) * 0.56, 0.1, Math.sin(a) * 0.56]}
            s={[0.28, 0.2, 0.2]}
            c={i % 2 ? "#97928a" : "#a6a198"}
            r={[0, -a + Math.PI / 2, 0]}
            rough={1}
          />
        );
      })}
      <Cyl p={[0, 0.12, 0]} rt={0.4} rb={0.36} h={0.16} c="#2e2b29" seg={22} rough={0.9} />
      <Cyl p={[0, 0.205, 0]} rt={0.3} h={0.02} c="#5a2d1c" seg={20} rough={1} />
      <Cyl p={[0, 0.24, 0]} rt={0.07} h={0.62} c="#6d4a30" seg={10} r={[0, 0.4, Math.PI / 2]} />
      <Cyl p={[0, 0.25, 0.04]} rt={0.07} h={0.62} c="#5b3c27" seg={10} r={[0.15, -0.7, Math.PI / 2]} />
      <Cyl p={[0, 0.27, 0]} rt={0.05} h={0.5} c="#7a5638" seg={10} r={[0.5, 0.2, Math.PI / 2]} />
      <mesh position={[0, 0.222, 0]}>
        <cylinderGeometry args={[0.2, 0.2, 0.012, 18]} />
        <meshStandardMaterial
          color={lit ? "#ff7a2a" : "#4a3530"}
          emissive={lit ? "#ff6a1a" : "#000000"}
          emissiveIntensity={lit ? 1.3 : 0}
        />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <boxGeometry args={[1.3, 0.62, 1.3]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function OutdoorChair({ palette }: { palette: Palette }) {
  const wood = "#a87c52";
  return (
    <group>
      <B p={[0, 0.36, 0.02]} s={[0.56, 0.05, 0.5]} c={wood} r={[-0.12, 0, 0]} />
      {[-0.22, -0.11, 0, 0.11, 0.22].map((x, i) => (
        <B key={x} p={[x, 0.76 + i * 0.005, -0.28 - i * 0.004]} s={[0.095, 0.74, 0.03]} c={i % 2 ? "#b08457" : wood} r={[-0.26, 0, 0]} />
      ))}
      {[-0.33, 0.33].map((x) => (
        <B key={x} p={[x, 0.57, -0.02]} s={[0.085, 0.04, 0.6]} c="#b08457" />
      ))}
      {[-0.26, 0.26].map((x) => (
        <group key={x}>
          <B p={[x, 0.18, 0.2]} s={[0.055, 0.36, 0.055]} c="#8a6544" />
          <B p={[x, 0.18, -0.22]} s={[0.055, 0.36, 0.055]} c="#8a6544" />
        </group>
      ))}
      <RB p={[0, 0.42, 0.03]} s={[0.44, 0.06, 0.4]} c={palette.accentSoft} radius={0.03} />
    </group>
  );
}

function Tree({ seed, variant }: { seed: number; variant: string }) {
  const s = 0.82 + ((Math.abs(seed * 37) % 100) / 100) * 0.55;
  const rot = ((Math.abs(seed * 13) % 100) / 100) * Math.PI * 2;
  const greens = ["#2f5a44", "#35664d", "#3d7057", "#46795d"];
  if (variant === "pine") {
    return (
      <group scale={[s, s, s]} rotation={[0, rot, 0]}>
        <Cyl p={[0, 0.95, 0]} rt={0.13} rb={0.2} h={1.9} c="#6a5038" seg={10} rough={1} />
        <mesh position={[0, 2.35, 0]} castShadow receiveShadow>
          <coneGeometry args={[1.0, 1.7, 12]} />
          <meshStandardMaterial color={greens[0]} roughness={0.95} />
        </mesh>
        <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
          <coneGeometry args={[0.8, 1.6, 12]} />
          <meshStandardMaterial color={greens[1]} roughness={0.95} />
        </mesh>
        <mesh position={[0, 4.0, 0]} castShadow receiveShadow>
          <coneGeometry args={[0.58, 1.4, 12]} />
          <meshStandardMaterial color={greens[2]} roughness={0.95} />
        </mesh>
      </group>
    );
  }
  return (
    <group scale={[s, s, s]} rotation={[0, rot, 0]}>
      <Cyl p={[0, 1.15, 0]} rt={0.15} rb={0.23} h={2.3} c="#6f543c" seg={10} rough={1} />
      <Cyl p={[0.35, 2.2, 0.1]} rt={0.06} rb={0.1} h={0.9} c="#6f543c" seg={8} r={[0, 0, -0.5]} />
      <Ball p={[0, 3.25, 0]} rad={1.3} c={greens[1]} scale={[1, 0.88, 1]} rough={0.95} />
      <Ball p={[-0.85, 2.85, 0.25]} rad={0.9} c={greens[0]} scale={[1, 0.85, 1]} rough={0.95} />
      <Ball p={[0.8, 2.95, -0.3]} rad={0.95} c={greens[2]} scale={[1, 0.85, 1]} rough={0.95} />
      <Ball p={[0.2, 3.9, 0.25]} rad={0.75} c={greens[3]} scale={[1, 0.85, 1]} rough={0.95} />
    </group>
  );
}

function Car() {
  const paint = "#6d7d8a";
  return (
    <group>
      <RB p={[0, 0.62, 0]} s={[1.86, 0.6, 4.1]} c={paint} radius={0.18} rough={0.4} metal={0.35} />
      <RB p={[0, 1.12, -0.15]} s={[1.66, 0.56, 2.2]} c={paint} radius={0.2} rough={0.4} metal={0.35} />
      <RB p={[0, 1.14, -0.15]} s={[1.69, 0.4, 1.9]} c="#2c3942" radius={0.12} rough={0.12} metal={0.4} />
      {[-0.94, 0.94].map((x) =>
        [-1.3, 1.3].map((z) => (
          <Cyl key={`${x}${z}`} p={[x, 0.36, z]} rt={0.36} h={0.24} c="#1d2022" seg={20} r={[0, 0, Math.PI / 2]} rough={0.9} />
        ))
      )}
      <B p={[-0.55, 0.68, 2.055]} s={[0.36, 0.14, 0.02]} c="#fff2cc" emissive="#ffedb0" ei={0.5} />
      <B p={[0.55, 0.68, 2.055]} s={[0.36, 0.14, 0.02]} c="#fff2cc" emissive="#ffedb0" ei={0.5} />
      <B p={[-0.55, 0.68, -2.055]} s={[0.36, 0.14, 0.02]} c="#a83b32" emissive="#7a1e18" ei={0.3} />
      <B p={[0.55, 0.68, -2.055]} s={[0.36, 0.14, 0.02]} c="#a83b32" emissive="#7a1e18" ei={0.3} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Wall decor + gadgets                                                */
/* ------------------------------------------------------------------ */

function PhotoFrameBase({ w, h }: { w: number; h: number }) {
  return (
    <>
      <B p={[0, 0, 0.02]} s={[w + 0.08, h + 0.08, 0.045]} c="#3d342b" rough={0.6} />
      <B p={[0, 0, 0.045]} s={[w + 0.02, h + 0.02, 0.006]} c="#f8f4ec" cast={false} />
    </>
  );
}

function PhotoWithTexture({ w, h, url }: { w: number; h: number; url: string }) {
  const tex = useTexture(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  return (
    <>
      <PhotoFrameBase w={w} h={h} />
      <mesh position={[0, 0, 0.052]}>
        <planeGeometry args={[w - 0.03, h - 0.03]} />
        <meshStandardMaterial map={tex} roughness={0.85} />
      </mesh>
    </>
  );
}

function PhotoFrame({ prop }: { prop: Prop }) {
  const w = prop.w ?? 0.9;
  const h = prop.h ?? 0.68;
  if (!prop.photo) {
    return (
      <group>
        <PhotoFrameBase w={w} h={h} />
      </group>
    );
  }
  return (
    <Suspense
      fallback={
        <group>
          <PhotoFrameBase w={w} h={h} />
        </group>
      }
    >
      <PhotoWithTexture w={w} h={h} url={prop.photo} />
    </Suspense>
  );
}

function ACUnit() {
  // Click the mini-split to switch airflow on/off.
  const on = useObjectOn("ac", false);
  const interact = useInteract("ac", false);
  return (
    <group {...interact}>
      <RB p={[0, 0, 0.11]} s={[0.95, 0.3, 0.2]} c="#f4f5f2" radius={0.05} rough={0.45} />
      <B p={[0, -0.095, 0.213]} s={[0.8, 0.035, 0.008]} c={on ? "#8fc3d6" : "#b9c0c2"} cast={false} />
      <B p={[0, 0.07, 0.213]} s={[0.3, 0.012, 0.008]} c="#cdd3d4" cast={false} />
      <Ball p={[0.37, 0.07, 0.218]} rad={0.013} c={on ? "#6ee7a0" : "#9aa39d"} />
      <mesh position={[0, 0, 0.12]}>
        <boxGeometry args={[1.0, 0.36, 0.3]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Keypad() {
  return (
    <group>
      <B p={[0, 0, 0.025]} s={[0.13, 0.2, 0.035]} c="#2c2f33" rough={0.4} metal={0.45} />
      {[0.055, 0.0, -0.055].map((y) =>
        [-0.035, 0, 0.035].map((x) => (
          <B key={`${x}${y}`} p={[x, y, 0.045]} s={[0.022, 0.026, 0.008]} c="#8d959b" cast={false} />
        ))
      )}
      <Ball p={[0.035, 0.078, 0.048]} rad={0.011} c="#6ee7a0" />
    </group>
  );
}

function Pool({ prop }: { prop: Prop }) {
  const w = prop.w ?? 3.4;
  const d = prop.d ?? 2.2;
  return (
    <group>
      <B p={[0, 0.02, 0]} s={[w + 0.7, 0.08, d + 0.7]} c="#d9d4c8" rough={0.9} />
      <B p={[0, 0.055, 0]} s={[w, 0.04, d]} c="#4fa3c7" rough={0.15} metal={0.1} op={0.88} cast={false} />
    </group>
  );
}

function HotTub() {
  return (
    <group>
      <Cyl p={[0, 0.35, 0]} rt={0.95} h={0.7} c="#b9b3a8" seg={28} rough={0.85} />
      <Cyl p={[0, 0.705, 0]} rt={0.8} h={0.04} c="#5fb3d4" seg={28} rough={0.12} />
    </group>
  );
}

function Fireplace() {
  const lit = useObjectOn("fireplace", false);
  const interact = useInteract("fireplace", false);
  return (
    <group {...interact}>
      <B p={[0, 0.47, 0]} s={[1.4, 0.94, 0.4]} c="#e7e1d6" rough={0.9} />
      <B p={[0, 0.43, 0.205]} s={[0.8, 0.58, 0.03]} c="#1f1c1a" rough={0.9} />
      <B
        p={[0, 0.4, 0.222]}
        s={[0.66, 0.44, 0.012]}
        c={lit ? "#ff8a3a" : "#2a2623"}
        emissive={lit ? "#ff6a1a" : "#000000"}
        ei={lit ? 1.2 : 0}
        rough={0.4}
        cast={false}
      />
      <B p={[0, 0.97, 0.01]} s={[1.52, 0.08, 0.48]} c="#a87a52" />
      <B p={[0, 0.19, 0.19]} s={[0.62, 0.08, 0.12]} c="#6d4a30" />
      <mesh position={[0, 0.5, 0.1]}>
        <boxGeometry args={[1.45, 1.05, 0.55]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function WoodStove() {
  // Click the stove to light it up / put it out.
  const lit = useObjectOn("fireplace", false);
  const interact = useInteract("fireplace", false);
  return (
    <group {...interact}>
      {/* hearth pad */}
      <B p={[0, 0.025, 0.02]} s={[1.05, 0.05, 0.82]} c="#3a3a3c" rough={0.9} />
      <B p={[0, 0.047, 0.02]} s={[0.98, 0.012, 0.76]} c="#4a4b4e" rough={0.85} cast={false} />
      {/* legs */}
      {[-0.24, 0.24].map((x) =>
        [-0.18, 0.18].map((z) => (
          <B key={`${x}${z}`} p={[x, 0.11, z]} s={[0.06, 0.12, 0.06]} c="#1e1f21" rough={0.5} metal={0.3} />
        ))
      )}
      {/* cast-iron body */}
      <RB p={[0, 0.45, 0]} s={[0.66, 0.56, 0.54]} c="#202225" radius={0.04} rough={0.45} metal={0.35} />
      <B p={[0, 0.74, 0]} s={[0.7, 0.035, 0.58]} c="#2b2d31" rough={0.4} metal={0.4} />
      {/* glass door + glowing embers */}
      <B p={[0, 0.44, 0.273]} s={[0.42, 0.34, 0.02]} c="#0f1012" rough={0.3} />
      <B
        p={[0, 0.44, 0.286]}
        s={[0.36, 0.28, 0.012]}
        c={lit ? "#ff8a3a" : "#2a2623"}
        emissive={lit ? "#ff6a1a" : "#000000"}
        ei={lit ? 1.5 : 0}
        rough={0.4}
        cast={false}
      />
      <Cyl p={[0.22, 0.44, 0.3]} rt={0.018} h={0.24} c="#b9bdc0" metal={0.7} rough={0.3} seg={8} />
      {/* flue pipe up to the ceiling */}
      <Cyl p={[0, 0.86, -0.12]} rt={0.11} h={0.1} c="#26282b" metal={0.4} rough={0.4} seg={16} />
      <Cyl p={[0, 1.7, -0.12]} rt={0.075} rb={0.075} h={1.9} c="#1f2022" rough={0.45} metal={0.4} seg={16} />
      {/* wood bucket */}
      <Cyl p={[0.5, 0.17, 0.18]} rt={0.13} rb={0.11} h={0.28} c="#3c3e41" rough={0.6} metal={0.2} seg={16} />
      {[-0.04, 0.02, 0.07].map((dz, i) => (
        <Cyl key={i} p={[0.5 + (i - 1) * 0.045, 0.34, 0.18 + dz * 0.4]} rt={0.035} h={0.36} c="#a9855c" seg={8} />
      ))}
      <mesh position={[0, 0.45, 0.05]}>
        <boxGeometry args={[0.95, 1.25, 0.85]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function TV({ prop }: { prop: Prop }) {
  // Click the TV to switch the screen on/off.
  const on = useObjectOn("tv", false);
  const interact = useInteract("tv", false);
  const w = prop.w ?? 1.1;
  const h = w * 0.58;
  return (
    <group {...interact}>
      <B p={[0, 0, 0.035]} s={[w, h, 0.055]} c="#15171a" rough={0.4} />
      <B
        p={[0, 0, 0.066]}
        s={[w - 0.05, h - 0.05, 0.012]}
        c={on ? "#b9dcf2" : "#1d2329"}
        emissive={on ? "#7fb6dc" : "#000000"}
        ei={on ? 0.85 : 0}
        rough={0.25}
        cast={false}
      />
      <B p={[0, -h / 2 - 0.03, 0.04]} s={[0.45, 0.05, 0.14]} c="#2a2c2f" rough={0.5} />
      <mesh position={[0, 0, 0.08]}>
        <boxGeometry args={[w + 0.18, h + 0.2, 0.22]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Grill() {
  return (
    <group>
      {/* cart + lid */}
      <RB p={[0, 0.62, 0]} s={[0.95, 0.5, 0.52]} c="#2c3034" radius={0.05} rough={0.4} metal={0.5} />
      <RB p={[0, 0.98, 0]} s={[0.96, 0.24, 0.54]} c="#353a3f" radius={0.09} rough={0.35} metal={0.55} />
      <Cyl p={[0, 1.07, 0.3]} rt={0.018} h={0.5} c="#c9cdd0" metal={0.7} seg={8} r={[0, 0, Math.PI / 2]} />
      {/* side shelves */}
      <B p={[-0.68, 0.88, 0]} s={[0.36, 0.035, 0.5]} c="#3a3e42" rough={0.5} metal={0.4} />
      <B p={[0.68, 0.88, 0]} s={[0.36, 0.035, 0.5]} c="#3a3e42" rough={0.5} metal={0.4} />
      {/* legs + wheels */}
      {[-0.38, 0.38].map((x) =>
        [-0.19, 0.19].map((z) => (
          <B key={`${x}${z}`} p={[x, 0.25, z]} s={[0.04, 0.5, 0.04]} c="#2c2e31" rough={0.5} metal={0.4} />
        ))
      )}
      {[-0.38, 0.38].map((x) => (
        <Cyl key={x} p={[x, 0.08, 0.24]} rt={0.08} h={0.05} c="#1c1d1f" seg={16} r={[0, 0, Math.PI / 2]} />
      ))}
      <Cyl p={[0, 0.36, -0.02]} rt={0.13} h={0.36} c="#c8c9c6" seg={16} />
    </group>
  );
}

function Telescope() {
  const brass = "#b08a4a";
  const dark = "#24262a";
  return (
    <group>
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return (
          <Cyl
            key={i}
            p={[Math.cos(a) * 0.2, 0.48, Math.sin(a) * 0.2]}
            rt={0.018}
            h={0.98}
            c={dark}
            seg={8}
            r={[Math.sin(a) * 0.36, 0, -Math.cos(a) * 0.36]}
          />
        );
      })}
      <Cyl p={[0, 0.95, 0]} rt={0.05} h={0.1} c={dark} seg={12} />
      {/* brass tube pointing up at the sky */}
      <group position={[0, 1.22, 0]} rotation={[-0.7, 0.5, 0]}>
        <Cyl p={[0, 0, 0]} rt={0.075} rb={0.09} h={0.85} c="#e9e4d8" seg={18} r={[0, 0, Math.PI / 2]} />
        <Cyl p={[0.45, 0, 0]} rt={0.1} rb={0.085} h={0.12} c={brass} seg={18} r={[0, 0, Math.PI / 2]} />
        <Cyl p={[-0.44, 0, 0]} rt={0.04} h={0.1} c={dark} seg={12} r={[0, 0, Math.PI / 2]} />
        <Cyl p={[-0.46, 0.14, 0]} rt={0.028} h={0.18} c={dark} seg={10} />
      </group>
      <mesh position={[0, 0.8, 0]}>
        <boxGeometry args={[0.6, 1.6, 0.6]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

void shadowOn;
