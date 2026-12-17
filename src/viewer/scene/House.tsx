import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { Opening, Palette, Room, SceneSpec, Wall } from "../../shared/schema";
import { useViewer } from "../store";
import { useInteract, useObjectOn } from "../interactions";
import {
  createWallMaterials,
  deckTexture,
  tileTexture,
  woodFloorTexture,
  type WallMaterials,
} from "../textures";
import { PropView } from "./Props";

export function House({ spec }: { spec: SceneSpec }) {
  const viewMode = useViewer((s) => s.viewMode);
  const wallMats = useMemo(() => createWallMaterials(spec.palette), [spec.palette]);
  const ceilingColor = spec.palette.interiorWall ?? "#f4f0e7";
  return (
    <group>
      {spec.rooms.map((room) => (
        <RoomFloor key={room.id} room={room} palette={spec.palette} />
      ))}
      {viewMode === "walk" &&
        spec.rooms
          .filter((r) => r.enclosed)
          .map((room) => (
            <mesh
              key={`ceil-${room.id}`}
              position={[room.x + room.w / 2, room.height - 0.015, room.z + room.d / 2]}
              rotation={[Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[room.w, room.d]} />
              <meshStandardMaterial
                color={ceilingColor}
                emissive={ceilingColor}
                emissiveIntensity={0.32}
                roughness={1}
              />
            </mesh>
          ))}
      {spec.walls.map((wall) => (
        <WallMesh key={wall.id} wall={wall} palette={spec.palette} mats={wallMats} />
      ))}
      {spec.props.map((prop) => (
        <PropView key={prop.id} prop={prop} palette={spec.palette} />
      ))}
    </group>
  );
}

function RoomFloor({ room, palette }: { room: Room; palette: Palette }) {
  const tex = useMemo(() => {
    if (room.floor === "outdoor") {
      return deckTexture(palette.deck, Math.max(1, room.w / 1.8), Math.max(1, room.d / 1.8));
    }
    if (room.floor === "tile") {
      return tileTexture(Math.max(1, room.w / 1.1), Math.max(1, room.d / 1.1));
    }
    return woodFloorTexture(palette.woodFloor, Math.max(1, room.w / 2.2), Math.max(1, room.d / 2.2));
  }, [room.floor, room.w, room.d, palette.deck, palette.woodFloor]);

  const y = room.floor === "outdoor" ? -0.012 : 0.004;
  return (
    <group>
      {room.floor === "outdoor" ? (
        <mesh
          position={[room.x + room.w / 2, -0.075, room.z + room.d / 2]}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[room.w + 0.08, 0.12, room.d + 0.08]} />
          <meshStandardMaterial color="#7f6548" roughness={0.95} />
        </mesh>
      ) : (
        <mesh position={[room.x + room.w / 2, -0.055, room.z + room.d / 2]} receiveShadow>
          <boxGeometry args={[room.w, 0.11, room.d]} />
          <meshStandardMaterial color="#c9c2b4" roughness={0.95} />
        </mesh>
      )}
      <mesh
        position={[room.x + room.w / 2, y, room.z + room.d / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[room.w, room.d]} />
        <meshStandardMaterial map={tex} roughness={room.floor === "tile" ? 0.5 : 0.82} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Walls                                                               */
/* ------------------------------------------------------------------ */

interface WallBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function solidBoxesForWall(wall: Wall, length: number): WallBox[] {
  const boxes: WallBox[] = [];
  const H = wall.height;
  const ops = [...wall.openings].sort((a, b) => a.offset - b.offset);
  let cursor = 0;
  for (const op of ops) {
    if (op.offset > cursor + 1e-4) boxes.push({ x0: cursor, x1: op.offset, y0: 0, y1: H });
    const top = op.sill + op.height;
    if (op.type === "window") {
      if (op.sill > 1e-3) boxes.push({ x0: op.offset, x1: op.offset + op.width, y0: 0, y1: op.sill });
      if (top < H - 1e-3) boxes.push({ x0: op.offset, x1: op.offset + op.width, y0: top, y1: H });
    } else {
      if (top < H - 1e-3) boxes.push({ x0: op.offset, x1: op.offset + op.width, y0: top, y1: H });
    }
    cursor = Math.max(cursor, op.offset + op.width);
  }
  if (cursor < length - 1e-4) boxes.push({ x0: cursor, x1: length, y0: 0, y1: H });
  return boxes;
}

function WallMesh({ wall, palette, mats }: { wall: Wall; palette: Palette; mats: WallMaterials }) {
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const length = Math.hypot(dx, dz);
  const theta = Math.atan2(-dz, dx);
  const boxes = useMemo(() => solidBoxesForWall(wall, length), [wall, length]);
  const T = wall.thickness;
  // horizontal walls: local +z = world +z (side B); vertical walls: local +z = world -x (side A)
  const sideBLocalZ = Math.abs(dz) > 1e-6 ? -1 : 1;

  // Per-face materials: interior rooms see plaster / shiplap, the outside sees
  // siding / exterior wall colour. Old specs without side flags fall back to plaster.
  const matA =
    wall.sideAEnclosed === undefined ? mats.interior : wall.sideAEnclosed ? mats.interior : mats.exterior;
  const matB =
    wall.sideBEnclosed === undefined ? mats.interior : wall.sideBEnclosed ? mats.interior : mats.exterior;
  const plusZ = sideBLocalZ === -1 ? matA : matB;
  const minusZ = plusZ === matA ? matB : matA;
  const boxMats = useMemo(
    () => [mats.interior, mats.interior, mats.interior, mats.interior, plusZ, minusZ],
    [mats, plusZ, minusZ]
  );

  return (
    <group position={[wall.x1, 0, wall.z1]} rotation={[0, theta, 0]}>
      {boxes.map((b, i) => (
        <mesh
          key={i}
          position={[(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0]}
          material={boxMats}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[b.x1 - b.x0, b.y1 - b.y0, T]} />
        </mesh>
      ))}
      {wall.openings.map((op) =>
        op.type === "window" ? (
          <WindowUnit key={op.id} op={op} thickness={T} frameColor={mats.trim} />
        ) : op.type === "glassDoor" ? (
          <GlassDoorUnit key={op.id} op={op} thickness={T} />
        ) : (
          <group key={op.id}>
            {/* threshold */}
            <mesh position={[op.offset + op.width / 2, 0.012, 0]} receiveShadow>
              <boxGeometry args={[op.width, 0.024, T + 0.06]} />
              <meshStandardMaterial color="#8f8a80" roughness={0.7} />
            </mesh>
            {op.leaf && (
              <DoorLeaf op={op} sideBLocalZ={sideBLocalZ} palette={palette} />
            )}
          </group>
        )
      )}
    </group>
  );
}

function WindowUnit({ op, thickness, frameColor }: { op: Opening; thickness: number; frameColor: string }) {
  const w = op.width;
  const h = op.height;
  const cy = op.sill + h / 2;
  const cx = op.offset + w / 2;
  const frame = frameColor;
  const D = thickness + 0.05;
  return (
    <group>
      <mesh position={[cx, cy, 0]}>
        <boxGeometry args={[w - 0.05, h - 0.05, 0.024]} />
        <meshStandardMaterial color="#cfe3ea" transparent opacity={0.3} roughness={0.05} metalness={0.15} depthWrite={false} />
      </mesh>
      {/* frame */}
      <mesh position={[cx - w / 2 + 0.03, cy, 0]} castShadow>
        <boxGeometry args={[0.06, h + 0.06, D]} />
        <meshStandardMaterial color={frame} roughness={0.7} />
      </mesh>
      <mesh position={[cx + w / 2 - 0.03, cy, 0]} castShadow>
        <boxGeometry args={[0.06, h + 0.06, D]} />
        <meshStandardMaterial color={frame} roughness={0.7} />
      </mesh>
      <mesh position={[cx, op.sill + h - 0.03, 0]} castShadow>
        <boxGeometry args={[w + 0.06, 0.06, D]} />
        <meshStandardMaterial color={frame} roughness={0.7} />
      </mesh>
      <mesh position={[cx, op.sill + 0.03, 0]} castShadow>
        <boxGeometry args={[w + 0.06, 0.06, D]} />
        <meshStandardMaterial color={frame} roughness={0.7} />
      </mesh>
      {w > 1.05 && (
        <mesh position={[cx, cy, 0]}>
          <boxGeometry args={[0.04, h - 0.06, 0.06]} />
          <meshStandardMaterial color={frame} roughness={0.7} />
        </mesh>
      )}
      {w > 1.6 && (
        <mesh position={[cx, cy, 0]}>
          <boxGeometry args={[w - 0.06, 0.04, 0.06]} />
          <meshStandardMaterial color={frame} roughness={0.7} />
        </mesh>
      )}
      {/* exterior sill */}
      <mesh position={[cx, op.sill, 0]} castShadow receiveShadow>
        <boxGeometry args={[w + 0.18, 0.045, thickness + 0.16]} />
        <meshStandardMaterial color="#e8e2d6" roughness={0.8} />
      </mesh>
    </group>
  );
}

function GlassDoorUnit({ op, thickness }: { op: Opening; thickness: number }) {
  const w = op.width;
  const h = op.height;
  const cx = op.offset + w / 2;
  const cy = h / 2;
  const frame = "#3b3e40";
  return (
    <group>
      {[-w / 4, w / 4].map((dx) => (
        <mesh key={dx} position={[cx + dx, cy, 0]}>
          <boxGeometry args={[w / 2 - 0.1, h - 0.1, 0.024]} />
          <meshStandardMaterial color="#cfe3ea" transparent opacity={0.26} roughness={0.05} metalness={0.15} depthWrite={false} />
        </mesh>
      ))}
      {/* frame bars */}
      {[-w / 2 + 0.03, 0, w / 2 - 0.03].map((dx) => (
        <mesh key={dx} position={[cx + dx, cy, 0]} castShadow>
          <boxGeometry args={[0.06, h + 0.02, thickness + 0.04]} />
          <meshStandardMaterial color={frame} metalness={0.4} roughness={0.45} />
        </mesh>
      ))}
      <mesh position={[cx, h - 0.03, 0]} castShadow>
        <boxGeometry args={[w + 0.02, 0.06, thickness + 0.04]} />
        <meshStandardMaterial color={frame} metalness={0.4} roughness={0.45} />
      </mesh>
      <mesh position={[cx, 0.03, 0]} castShadow>
        <boxGeometry args={[w + 0.02, 0.06, thickness + 0.04]} />
        <meshStandardMaterial color={frame} metalness={0.4} roughness={0.45} />
      </mesh>
      {/* sliding-door handle */}
      <mesh position={[cx - 0.09, 1.05, thickness / 2 + 0.04]}>
        <boxGeometry args={[0.025, 0.3, 0.025]} />
        <meshStandardMaterial color="#c8cdd0" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[cx, 0.016, 0]} receiveShadow>
        <boxGeometry args={[w, 0.032, thickness + 0.08]} />
        <meshStandardMaterial color="#8f8a80" roughness={0.7} />
      </mesh>
    </group>
  );
}

function DoorLeaf({
  op,
  sideBLocalZ,
  palette,
}: {
  op: Opening;
  sideBLocalZ: number;
  palette: Palette;
}) {
  const hingeStart = (op.hinge ?? "start") === "start";
  const hx = hingeStart ? 1 : -1;
  const hingeX = hingeStart ? op.offset : op.offset + op.width;
  const swing = op.swing ?? 1;
  const openRad = ((op.openAngle ?? 80) * Math.PI) / 180;
  const isEntrance = Boolean(op.entrance);
  // Doors are directly clickable: interior doors start open, the entrance closed.
  const defaultOpen = !isEntrance;
  const open = useObjectOn(`door:${op.id}`, defaultOpen);
  const interact = useInteract(`door:${op.id}`, defaultOpen);
  const pivot = useRef<THREE.Group>(null);
  const angle = useRef(defaultOpen ? openRad : 0);

  useFrame((_, dt) => {
    const target = open ? openRad : 0;
    angle.current += (target - angle.current) * (1 - Math.exp(-Math.min(dt, 0.05) * 4.5));
    if (pivot.current) {
      const a = angle.current;
      const phi = Math.atan2(-hx * Math.sin(a) * swing * sideBLocalZ, hx * Math.cos(a));
      pivot.current.rotation.y = phi;
    }
  });

  const w = op.width - 0.02;
  const h = op.height - 0.015;
  const doorColor = isEntrance ? palette.accent : "#c9a678";
  const doorDark = isEntrance ? "#325646" : "#b08e64";

  return (
    <group position={[hingeX, 0, 0]}>
      <group ref={pivot}>
        <group {...interact}>
        <mesh position={[hx * (w / 2), h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, 0.05]} />
          <meshStandardMaterial color={doorColor} roughness={0.7} />
        </mesh>
        {/* raised panels */}
        <mesh position={[hx * (w / 2), 1.38, 0.032]}>
          <boxGeometry args={[w - 0.26, 1.05, 0.014]} />
          <meshStandardMaterial color={doorDark} roughness={0.75} />
        </mesh>
        <mesh position={[hx * (w / 2), 1.38, -0.032]}>
          <boxGeometry args={[w - 0.26, 1.05, 0.014]} />
          <meshStandardMaterial color={doorDark} roughness={0.75} />
        </mesh>
        <mesh position={[hx * (w / 2), 0.48, 0.032]}>
          <boxGeometry args={[w - 0.26, 0.62, 0.014]} />
          <meshStandardMaterial color={doorDark} roughness={0.75} />
        </mesh>
        <mesh position={[hx * (w / 2), 0.48, -0.032]}>
          <boxGeometry args={[w - 0.26, 0.62, 0.014]} />
          <meshStandardMaterial color={doorDark} roughness={0.75} />
        </mesh>
        {/* handle */}
        <mesh position={[hx * (w - 0.12), 1.02, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.018, 0.018, 0.16, 10]} />
          <meshStandardMaterial color="#c9a24a" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[hx * (w - 0.12), 1.02, 0.09]}>
          <sphereGeometry args={[0.032, 12, 12]} />
          <meshStandardMaterial color="#c9a24a" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[hx * (w - 0.12), 1.02, -0.09]}>
          <sphereGeometry args={[0.032, 12, 12]} />
          <meshStandardMaterial color="#c9a24a" metalness={0.75} roughness={0.3} />
        </mesh>
        {/* generous invisible hit area so the door is easy to click */}
        <mesh position={[hx * (w / 2), h / 2, 0]}>
          <boxGeometry args={[w + 0.14, h + 0.12, 0.24]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        </group>
      </group>
    </group>
  );
}
