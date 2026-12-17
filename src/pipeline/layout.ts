import type { Opening, RoomType, Wall } from "../shared/schema";

export type Side = "E" | "S" | "W" | "N";
export type FloorKind = "wood" | "tile" | "outdoor";

export const WALL_HEIGHT = 2.7;
export const WALL_THICKNESS = 0.16;

export interface RoomHint {
  id: string;
  type: RoomType;
  name: string;
  w: number;
  d: number;
  adjacentTo?: string;
  preferSide?: Side;
  outdoor?: boolean;
  features: string[];
  floor: FloorKind;
  description: string;
}

export interface PlacedRoom extends RoomHint {
  x: number;
  z: number;
  enclosed: boolean;
  height: number;
}

export interface Doorway {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface FloorPlan {
  rooms: PlacedRoom[];
  walls: Wall[];
  doorways: Doorway[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const EPS = 1e-6;
const r = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const overlaps = (
  a: { x: number; z: number; w: number; d: number },
  b: { x: number; z: number; w: number; d: number }
): boolean =>
  a.x < b.x + b.w - EPS &&
  a.x + a.w > b.x + EPS &&
  a.z < b.z + b.d - EPS &&
  a.z + a.d > b.z + EPS;

const overlap1d = (a1: number, a2: number, b1: number, b2: number) =>
  Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));

const bboxOf = (rooms: { x: number; z: number; w: number; d: number }[]) => {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const rm of rooms) {
    minX = Math.min(minX, rm.x);
    maxX = Math.max(maxX, rm.x + rm.w);
    minZ = Math.min(minZ, rm.z);
    maxZ = Math.max(maxZ, rm.z + rm.d);
  }
  return { minX, maxX, minZ, maxZ };
};

function candidatesForSide(
  side: Side,
  e: PlacedRoom,
  h: RoomHint
): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const push = (x: number, z: number) => {
    const rx = r(x), rz = r(z);
    if (!out.some((c) => Math.abs(c.x - rx) < EPS && Math.abs(c.z - rz) < EPS)) {
      out.push({ x: rx, z: rz });
    }
  };
  switch (side) {
    case "E":
      push(e.x + e.w, e.z);
      push(e.x + e.w, e.z + e.d - h.d);
      if (h.d <= e.d + EPS) push(e.x + e.w, e.z + (e.d - h.d) / 2);
      break;
    case "W":
      push(e.x - h.w, e.z);
      push(e.x - h.w, e.z + e.d - h.d);
      if (h.d <= e.d + EPS) push(e.x - h.w, e.z + (e.d - h.d) / 2);
      break;
    case "S":
      push(e.x, e.z + e.d);
      push(e.x + e.w - h.w, e.z + e.d);
      if (h.w <= e.w + EPS) push(e.x + (e.w - h.w) / 2, e.z + e.d);
      break;
    case "N":
      push(e.x, e.z - h.d);
      push(e.x + e.w - h.w, e.z - h.d);
      if (h.w <= e.w + EPS) push(e.x + (e.w - h.w) / 2, e.z - h.d);
      break;
  }
  return out;
}

const SIDES: Side[] = ["E", "S", "W", "N"];

function touchingLength(
  c: { x: number; z: number; w: number; d: number },
  e: { x: number; z: number; w: number; d: number }
): number {
  // east / west contact
  if (Math.abs(c.x - (e.x + e.w)) < 1e-3 || Math.abs(c.x + c.w - e.x) < 1e-3) {
    return overlap1d(c.z, c.z + c.d, e.z, e.z + e.d);
  }
  // south / north contact
  if (Math.abs(c.z - (e.z + e.d)) < 1e-3 || Math.abs(c.z + c.d - e.z) < 1e-3) {
    return overlap1d(c.x, c.x + c.w, e.x, e.x + e.w);
  }
  return 0;
}

/**
 * Deterministic floor-plan solver: places rooms one by one flush against
 * already-placed rooms (preferring the hinted adjacency), then derives walls,
 * doors and windows on a coordinate grid. No randomness, no LLM geometry.
 */
export function solveFloorPlan(hints: RoomHint[]): FloorPlan {
  if (hints.length === 0) throw new Error("solveFloorPlan requires at least one room");
  const placed: PlacedRoom[] = [];

  for (const hint of hints) {
    const isOutdoor = Boolean(hint.outdoor);
    const base: PlacedRoom = {
      ...hint,
      x: 0,
      z: 0,
      enclosed: !isOutdoor,
      height: WALL_HEIGHT,
    };
    if (placed.length === 0) {
      placed.push(base);
      continue;
    }

    type Cand = { x: number; z: number; score: number; order: number };
    let best: Cand | null = null;
    let order = 0;

    // Two passes: first demand a door-capable shared edge, relax if needed.
    for (const minShared of [1.1, 0.5]) {
      for (const e of placed) {
        for (const side of SIDES) {
          for (const c of candidatesForSide(side, e, base)) {
            order++;
            const rect = { ...base, ...c };
            if (placed.some((p) => overlaps(rect, p))) continue;
            const sharedWithE = touchingLength(rect, e);
            if (sharedWithE < minShared - 1e-3) continue;
            let touchesTarget = false;
            let sharedAny = 0;
            let touchCount = 0;
            for (const p of placed) {
              const s = touchingLength(rect, p);
              if (s > 0.3) touchCount++;
              if (p.id === hint.adjacentTo && s > 0.3) touchesTarget = true;
              if (p.id === hint.adjacentTo) sharedAny += s;
              if (p.id !== hint.adjacentTo && s > 0.3) sharedAny += 0;
            }
            const before = bboxOf(placed);
            const after = bboxOf([...placed, rect]);
            const growth =
              (after.maxX - after.minX) * (after.maxZ - after.minZ) -
              (before.maxX - before.minX) * (before.maxZ - before.minZ);

            let score = 0;
            if (hint.adjacentTo) {
              score += touchesTarget ? 100 : -25;
              score += sharedAny * 3;
            } else {
              score += sharedWithE * 2;
            }
            // Side preference is strong enough to beat small compactness gains.
            if (hint.preferSide === side) score += isOutdoor ? 16 : 12;
            score += sharedWithE * 2;
            score += Math.min(touchCount, 2) * 2;
            score -= growth * 0.35;
            // windows/doors prefer shared edges that aren't too tiny
            if (!best || score > best.score + 1e-9) {
              best = { x: c.x, z: c.z, score, order };
            }
          }
        }
      }
      if (best) break;
    }

    if (!best) {
      // Last-resort fallback: drop the room east of the whole plan.
      const b = bboxOf(placed);
      best = { x: r(b.maxX), z: r(b.minZ), score: 0, order: 0 };
    }
    placed.push({ ...base, x: best.x, z: best.z });
  }

  // Recenter the plan around the origin.
  const b0 = bboxOf(placed);
  const cx = (b0.minX + b0.maxX) / 2;
  const cz = (b0.minZ + b0.maxZ) / 2;
  for (const rm of placed) {
    rm.x = r(rm.x - cx);
    rm.z = r(rm.z - cz);
  }

  const { walls, doorways } = buildWalls(placed);
  const bounds = bboxOf(placed);
  return {
    rooms: placed,
    walls,
    doorways,
    bounds: {
      minX: r(bounds.minX),
      maxX: r(bounds.maxX),
      minZ: r(bounds.minZ),
      maxZ: r(bounds.maxZ),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Walls, doors, windows from placed rooms                             */
/* ------------------------------------------------------------------ */

type Cell = { enclosed: string | null; any: string | null };

interface RawWall {
  dir: "v" | "h";
  line: number;
  from: number;
  to: number;
  sideA: Cell;
  sideB: Cell;
}

const EMPTY_CELL: Cell = { enclosed: null, any: null };

export function buildWalls(rooms: PlacedRoom[]): { walls: Wall[]; doorways: Doorway[] } {
  const xs = [...new Set(rooms.flatMap((rm) => [r(rm.x), r(rm.x + rm.w)]))].sort((a, b) => a - b);
  const zs = [...new Set(rooms.flatMap((rm) => [r(rm.z), r(rm.z + rm.d)]))].sort((a, b) => a - b);
  const nx = xs.length - 1;
  const nz = zs.length - 1;

  const cells: Cell[][] = [];
  for (let i = 0; i < nx; i++) {
    cells[i] = [];
    for (let j = 0; j < nz; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cz = (zs[j] + zs[j + 1]) / 2;
      const inside = rooms.filter(
        (rm) => cx > rm.x && cx < rm.x + rm.w && cz > rm.z && cz < rm.z + rm.d
      );
      const enc = inside.find((rm) => !rm.outdoor);
      cells[i][j] = { enclosed: enc?.id ?? null, any: inside[0]?.id ?? null };
    }
  }
  const cellAt = (i: number, j: number): Cell =>
    i < 0 || j < 0 || i >= nx || j >= nz ? EMPTY_CELL : cells[i][j];
  const sameCell = (a: Cell, b: Cell) => a.enclosed === b.enclosed && a.any === b.any;

  // Vertical boundaries (constant x = xs[i])
  const raw: RawWall[] = [];
  for (let i = 0; i < xs.length; i++) {
    let run: RawWall | null = null;
    for (let j = 0; j < nz; j++) {
      const a = cellAt(i - 1, j);
      const b = cellAt(i, j);
      const isWall = a.enclosed !== b.enclosed && (a.enclosed !== null || b.enclosed !== null);
      if (isWall) {
        if (run && run.sideA.enclosed === a.enclosed && run.sideA.any === a.any && run.sideB.enclosed === b.enclosed && run.sideB.any === b.any && Math.abs(run.to - zs[j]) < 1e-6) {
          run.to = zs[j + 1];
        } else {
          run = { dir: "v", line: xs[i], from: zs[j], to: zs[j + 1], sideA: a, sideB: b };
          raw.push(run);
        }
      } else run = null;
    }
  }
  // Horizontal boundaries (constant z = zs[j]); sideA = north, sideB = south
  for (let j = 0; j < zs.length; j++) {
    let run: RawWall | null = null;
    for (let i = 0; i < nx; i++) {
      const a = cellAt(i, j - 1);
      const b = cellAt(i, j);
      const isWall = a.enclosed !== b.enclosed && (a.enclosed !== null || b.enclosed !== null);
      if (isWall) {
        if (run && run.sideA.enclosed === a.enclosed && run.sideA.any === a.any && run.sideB.enclosed === b.enclosed && run.sideB.any === b.any && Math.abs(run.to - xs[i]) < 1e-6) {
          run.to = xs[i + 1];
        } else {
          run = { dir: "h", line: zs[j], from: xs[i], to: xs[i + 1], sideA: a, sideB: b };
          raw.push(run);
        }
      } else run = null;
    }
  }

  const walls: Wall[] = raw.map((w, idx) => {
    const enclosedA = w.sideA.enclosed;
    const enclosedB = w.sideB.enclosed;
    const ids = [enclosedA, enclosedB, w.sideA.any, w.sideB.any].filter(
      (v): v is string => Boolean(v)
    );
    const exterior = !(enclosedA && enclosedB);
    return {
      id: `w${idx + 1}`,
      x1: w.dir === "v" ? w.line : w.from,
      z1: w.dir === "v" ? w.from : w.line,
      x2: w.dir === "v" ? w.line : w.to,
      z2: w.dir === "v" ? w.to : w.line,
      height: WALL_HEIGHT,
      thickness: WALL_THICKNESS,
      roomIds: [...new Set(ids)],
      exterior,
      sideAEnclosed: Boolean(enclosedA),
      sideBEnclosed: Boolean(enclosedB),
      openings: [],
    };
  });
  // keep raw side info parallel to walls for opening logic
  const rawSides = raw;

  const wallLen = (w: Wall) => Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
  const addOpening = (wall: Wall, op: Opening) => {
    wall.openings.push(op);
  };
  let opId = 0;
  const nextId = (prefix: string) => `${prefix}${++opId}`;

  /* ---- interior doors: maximum spanning tree over room adjacencies ---- */
  const enclosedIds = new Set(rooms.filter((rm) => !rm.outdoor).map((rm) => rm.id));
  const pairEdges = new Map<string, { a: string; b: string; wall: Wall; len: number }>();
  walls.forEach((wall, idx) => {
    const s = rawSides[idx];
    if (s.sideA.enclosed && s.sideB.enclosed) {
      const [a, b] = [s.sideA.enclosed, s.sideB.enclosed].sort();
      const key = `${a}|${b}`;
      const len = wallLen(wall);
      const prev = pairEdges.get(key);
      if (!prev || len > prev.len) pairEdges.set(key, { a, b, wall, len });
    }
  });
  const sortedEdges = [...pairEdges.values()].sort((x, y) => y.len - x.len || x.a.localeCompare(y.a));
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x);
    if (!p || p === x) return x;
    const root = find(p);
    parent.set(x, root);
    return root;
  };
  for (const id of enclosedIds) parent.set(id, id);
  const usedDoorWalls = new Set<string>();
  for (const e of sortedEdges) {
    const ra = find(e.a), rb = find(e.b);
    if (ra === rb) continue;
    parent.set(ra, rb);
    usedDoorWalls.add(e.wall.id);
    const len = wallLen(e.wall);
    const width = r(clamp(len - 0.6, 0.85, 1.05));
    const offset = r((len - width) / 2);
    // Open doors into private rooms (bedroom / bath / laundry) so they never
    // block sightlines in the main living space. Side B is the positive axis side.
    const s = rawSides[walls.indexOf(e.wall)];
    const typeOf = (id?: string | null) => rooms.find((rm) => rm.id === id)?.type;
    const isPrivate = (t?: string) => t === "bedroom" || t === "bathroom" || t === "utility";
    const aPrivate = isPrivate(typeOf(s.sideA.enclosed));
    const bPrivate = isPrivate(typeOf(s.sideB.enclosed));
    const swing: 1 | -1 = bPrivate && !aPrivate ? 1 : aPrivate && !bPrivate ? -1 : 1;
    addOpening(e.wall, {
      id: nextId("d"),
      type: "door",
      offset,
      width,
      height: 2.05,
      sill: 0,
      leaf: true,
      hinge: "start",
      swing,
      openAngle: 100,
      connects: [e.a, e.b],
    });
  }

  /* ---- outdoor connections ---- */
  const outdoorIds = new Set(rooms.filter((rm) => rm.outdoor).map((rm) => rm.id));
  walls.forEach((wall, idx) => {
    const s = rawSides[idx];
    const enc = s.sideA.enclosed ?? s.sideB.enclosed;
    const other = s.sideA.enclosed ? s.sideB : s.sideA;
    if (!enc || other.enclosed) return;
    if (!other.any || !outdoorIds.has(other.any)) return;
    const room = rooms.find((rm) => rm.id === enc);
    const len = wallLen(wall);
    const isMain = room?.type === "main" || room?.type === "living";
    if (isMain && len >= 1.8) {
      const width = r(clamp(len - 0.7, 1.6, 2.4));
      addOpening(wall, {
        id: nextId("g"),
        type: "glassDoor",
        offset: r((len - width) / 2),
        width,
        height: 2.15,
        sill: 0,
        connects: [enc, other.any],
      });
    } else if (len >= 1.9) {
      const width = r(clamp(len - 0.9, 0.8, 1.2));
      addOpening(wall, {
        id: nextId("win"),
        type: "window",
        offset: r((len - width) / 2),
        width,
        height: 1.15,
        sill: 1.0,
        connects: [enc],
      });
    }
  });

  /* ---- entrance door on a true-exterior wall of the main room ---- */
  const mainIds = new Set(
    rooms.filter((rm) => rm.type === "main" || rm.type === "living").map((rm) => rm.id)
  );
  let entranceWall: Wall | null = null;
  let entranceSideA = false;
  let bestLen = 0;
  walls.forEach((wall, idx) => {
    const s = rawSides[idx];
    const enc = s.sideA.enclosed ?? s.sideB.enclosed;
    const other = s.sideA.enclosed ? s.sideB : s.sideA;
    if (!enc || !mainIds.has(enc)) return;
    if (other.enclosed || other.any) return; // must face open outdoors
    if (wall.openings.length) return;
    // Don't put the front door on the kitchen run wall (north side of the room).
    const rm = rooms.find((x) => x.id === enc);
    const horizontal = Math.abs(wall.z2 - wall.z1) < 1e-6;
    if (rm?.features.includes("kitchen") && horizontal && Math.abs(wall.z1 - rm.z) < 1e-3) return;
    const len = wallLen(wall);
    if (len >= 1.35 && len > bestLen + 1e-6) {
      bestLen = len;
      entranceWall = wall;
      entranceSideA = Boolean(s.sideA.enclosed);
    }
  });
  if (entranceWall) {
    const wall: Wall = entranceWall;
    const len = wallLen(wall);
    const width = 1.0;
    addOpening(wall, {
      id: nextId("door"),
      type: "door",
      offset: r((len - width) / 2),
      width,
      height: 2.05,
      sill: 0,
      leaf: true,
      hinge: "start",
      swing: entranceSideA ? -1 : 1,
      openAngle: 100,
      entrance: true,
      connects: [encIdOf(wall, rawSides)],
    });
  }
  function encIdOf(wall: Wall, sides: RawWall[]): string {
    const idx = walls.indexOf(wall);
    return sides[idx].sideA.enclosed ?? sides[idx].sideB.enclosed ?? "";
  }

  /* ---- windows on remaining exterior walls ---- */
  walls.forEach((wall, idx) => {
    const s = rawSides[idx];
    const enc = s.sideA.enclosed ?? s.sideB.enclosed;
    const other = s.sideA.enclosed ? s.sideB : s.sideA;
    if (!enc || other.enclosed || other.any) return;
    if (wall.openings.length) return;
    const len = wallLen(wall);
    if (len < 1.4) return;
    const room = rooms.find((rm) => rm.id === enc);
    const isBath = room?.type === "bathroom";
    const isUtility = room?.type === "utility";
    // Tiny bathrooms/laundries need their wall space for fixtures; skip windows on short walls.
    if ((isBath || isUtility) && len < 2.6) return;
    const horizontal = Math.abs(wall.z2 - wall.z1) < 1e-6;
    const behindKitchen =
      Boolean(room?.features.includes("kitchen")) && horizontal && Math.abs(wall.z1 - room!.z) < 1e-3;
    const height = isBath || isUtility ? 0.8 : behindKitchen ? 1.0 : 1.25;
    const sill = isBath || isUtility ? 1.45 : behindKitchen ? 1.2 : 0.85;
    const w = isBath || isUtility ? 0.7 : r(clamp(len * 0.32, 1.0, 1.9));
    const positions: number[] = [];
    if (!isBath && !isUtility && len >= 5.2) {
      positions.push(len * 0.25 - w / 2, len * 0.75 - w / 2);
    } else if (len - w >= 0.5) {
      positions.push((len - w) / 2);
    }
    for (const p of positions) {
      addOpening(wall, {
        id: nextId("win"),
        type: "window",
        offset: r(clamp(p, 0.2, len - w - 0.2)),
        width: w,
        height,
        sill,
        connects: [enc],
      });
    }
  });

  /* ---- doorway rectangles for walking collision ---- */
  const doorways: Doorway[] = [];
  for (const wall of walls) {
    const vertical = Math.abs(wall.x2 - wall.x1) < 1e-6;
    for (const op of wall.openings) {
      if (op.type !== "door" && op.type !== "glassDoor") continue;
      const center = op.offset + op.width / 2;
      if (vertical) {
        doorways.push({
          x: r(wall.x1),
          z: r(wall.z1 + center),
          w: r(wall.thickness + 0.5),
          d: r(op.width + 0.05),
        });
      } else {
        doorways.push({
          x: r(wall.x1 + center),
          z: r(wall.z1),
          w: r(op.width + 0.05),
          d: r(wall.thickness + 0.5),
        });
      }
    }
  }

  return { walls, doorways };
}
