import {
  SceneSpecSchema,
  type CameraPose,
  type EffectType,
  type Hotspot,
  type Listing,
  type Opening,
  type Palette,
  type Prop,
  type RoomType,
  type SceneSpec,
  type TourStep,
  type Vec3,
  type Wall,
} from "../shared/schema";
import { amenityTitles, sentencesOf, type Analysis, type Flags } from "./analyze";
import {
  solveFloorPlan,
  type FloorPlan,
  type PlacedRoom,
} from "./layout";

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const vec = (x: number, y: number, z: number): Vec3 => [r3(x), r3(y), r3(z)];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

function openingCenter(wall: Wall, op: Opening): { x: number; z: number } {
  const vertical = Math.abs(wall.x2 - wall.x1) < 1e-6;
  const c = op.offset + op.width / 2;
  return vertical ? { x: wall.x1, z: wall.z1 + c } : { x: wall.x1 + c, z: wall.z1 };
}

/** Unit normal pointing from a wall into the given room. */
function inwardNormal(wall: Wall, room: PlacedRoom): { x: number; z: number } {
  const vertical = Math.abs(wall.x2 - wall.x1) < 1e-6;
  const cx = room.x + room.w / 2;
  const cz = room.z + room.d / 2;
  if (vertical) return { x: cx < wall.x1 ? -1 : 1, z: 0 };
  return { x: 0, z: cz < wall.z1 ? -1 : 1 };
}

function rotForNormal(n: { x: number; z: number }): number {
  if (n.x > 0) return Math.PI / 2;
  if (n.x < 0) return -Math.PI / 2;
  if (n.z > 0) return 0;
  return Math.PI;
}

interface WallSpot {
  wall: Wall;
  x: number;
  z: number;
  rot: number;
  normal: { x: number; z: number };
  interval: { start: number; end: number };
  len: number;
  vertical: boolean;
  from: number;
}

/** World point on the inner face of a wall at parameter `along` (along the wall). */
function spotPoint(spot: WallSpot, along: number): { x: number; z: number } {
  const line = spot.vertical ? spot.wall.x1 : spot.wall.z1;
  const off = spot.wall.thickness / 2 + 0.01;
  return spot.vertical
    ? { x: line + spot.normal.x * off, z: spot.from + along }
    : { x: spot.from + along, z: line + spot.normal.z * off };
}

/** Axis-aligned rectangle occupied by a wall-mounted prop of given width/depth. */
function wallRect(spot: WallSpot, along: number, width: number, depth: number) {
  const p = spotPoint(spot, along);
  const cx = p.x + spot.normal.x * (depth / 2);
  const cz = p.z + spot.normal.z * (depth / 2);
  if (spot.vertical) {
    return { x0: cx - depth / 2, x1: cx + depth / 2, z0: cz - width / 2, z1: cz + width / 2 };
  }
  return { x0: cx - width / 2, x1: cx + width / 2, z0: cz - depth / 2, z1: cz + depth / 2 };
}

/** Free (opening-free) stretches of the walls bounding a room. */
function wallSpots(plan: FloorPlan, room: PlacedRoom, margin = 0.18): WallSpot[] {
  const cx = room.x + room.w / 2;
  const cz = room.z + room.d / 2;
  const out: WallSpot[] = [];
  for (const wall of plan.walls) {
    if (!wall.roomIds.includes(room.id)) continue;
    const vertical = Math.abs(wall.x2 - wall.x1) < 1e-6;
    const line = vertical ? wall.x1 : wall.z1;
    const from = vertical ? wall.z1 : wall.x1;
    const to = vertical ? wall.z2 : wall.x2;
    // A wall belongs to the room only if the room actually reaches it.
    const center = vertical ? cx : cz;
    const onSide: boolean = vertical
      ? Math.abs(room.x - line) < 1e-3 || Math.abs(room.x + room.w - line) < 1e-3
      : Math.abs(room.z - line) < 1e-3 || Math.abs(room.z + room.d - line) < 1e-3;
    if (!onSide) continue;
    const normal = vertical
      ? { x: center < line ? -1 : 1, z: 0 }
      : { x: 0, z: center < line ? -1 : 1 };
    const rot = rotForNormal(normal);
    const ops = wall.openings
      .map((o) => [o.offset, o.offset + o.width] as const)
      .sort((a, b) => a[0] - b[0]);
    const limit = to - from - margin;
    let cursor = margin;
    const intervals: { start: number; end: number }[] = [];
    for (const [s, e] of ops) {
      if (s - margin > cursor) intervals.push({ start: cursor, end: Math.min(s - margin, limit) });
      cursor = Math.max(cursor, e + margin);
    }
    if (limit > cursor) intervals.push({ start: cursor, end: limit });
    for (const it of intervals) {
      const len = it.end - it.start;
      if (len < 0.25) continue;
      const mid = from + it.start + len / 2;
      const off = wall.thickness / 2 + 0.03;
      out.push({
        wall,
        x: vertical ? line + normal.x * off : mid,
        z: vertical ? mid : line + normal.z * off,
        rot,
        normal,
        interval: it,
        len,
        vertical,
        from,
      });
    }
  }
  return out.sort((a, b) => b.len - a.len);
}

function doorSpots(plan: FloorPlan, room: PlacedRoom) {
  const res: { x: number; z: number; wall: Wall; op: Opening }[] = [];
  for (const wall of plan.walls) {
    if (!wall.roomIds.includes(room.id)) continue;
    for (const op of wall.openings) {
      if (op.type !== "door" && op.type !== "glassDoor") continue;
      if (!op.connects.includes(room.id)) continue;
      res.push({ ...openingCenter(wall, op), wall, op });
    }
  }
  return res;
}

function findEntrance(plan: FloorPlan, mainRoom: PlacedRoom) {
  for (const wall of plan.walls) {
    if (!wall.roomIds.includes(mainRoom.id)) continue;
    for (const op of wall.openings) {
      if (op.type === "door" && op.entrance) {
        const c = openingCenter(wall, op);
        const n = inwardNormal(wall, mainRoom);
        const vertical = Math.abs(wall.x2 - wall.x1) < 1e-6;
        const tangent = vertical ? { x: 0, z: 1 } : { x: 1, z: 0 };
        return { wall, op, center: c, normal: n, tangent };
      }
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Camera poses                                                        */
/* ------------------------------------------------------------------ */

function cornerPose(room: PlacedRoom, anchor: Vec3): CameraPose {
  const inset = Math.min(0.42, Math.min(room.w, room.d) * 0.18);
  const corners = [
    [room.x + inset, room.z + inset],
    [room.x + room.w - inset, room.z + inset],
    [room.x + inset, room.z + room.d - inset],
    [room.x + room.w - inset, room.z + room.d - inset],
  ];
  let best = corners[0];
  let bestD = -1;
  for (const c of corners) {
    const d = (c[0] - anchor[0]) ** 2 + (c[1] - anchor[2]) ** 2;
    if (d > bestD) {
      bestD = d;
      best = c;
    }
  }
  return {
    position: vec(best[0], 1.55, best[1]),
    target: vec(anchor[0], clamp(anchor[1], 0.95, 1.62), anchor[2]),
  };
}

/** Camera pose for a hotspot inside a room. */
function hotspotPose(room: PlacedRoom, anchor: Vec3, plan: FloorPlan): CameraPose {
  const cx = room.x + room.w / 2;
  const cz = room.z + room.d / 2;
  const span = Math.max(room.w, room.d);
  if (room.outdoor) {
    return {
      position: vec(cx + room.w * 0.25 + 1.8, 3.5, cz + room.d * 0.5 + 2.6),
      target: vec(anchor[0], Math.max(0.8, anchor[1] - 0.2), anchor[2]),
    };
  }
  if (room.type !== "main" && room.type !== "living") {
    // Bedrooms, bathrooms, utility: steep 3/4 cutaway from above so walls and
    // open doors never block the view into the room.
    const dz = 1.4 + 0.34 * span;
    const f = clamp((dz - room.d / 2) / dz, 0, 0.8);
    const h = Math.max(4.4, (3.05 - 0.9 * f) / (1 - f));
    const side = anchor[0] > cx ? -1 : 1;
    return {
      position: vec(cx + side * (0.35 + 0.08 * span), h, cz + dz),
      target: vec(anchor[0], clamp(anchor[1], 0.75, 1.3), anchor[2]),
    };
  }
  return cornerPose(room, anchor);
}

/** 3/4 dollhouse view of a single room, high enough to look over its walls. */
function roomPose(room: PlacedRoom): CameraPose {
  const cx = room.x + room.w / 2;
  const cz = room.z + room.d / 2;
  const span = Math.max(room.w, room.d);
  const dz = 1.0 + 0.28 * span;
  const f = clamp((dz - room.d / 2) / dz, 0, 0.82);
  const h = Math.max(4.1, (3.0 - 0.8 * f) / (1 - f));
  return {
    position: vec(cx + 0.05 * span, h, cz + dz),
    target: vec(cx, 0.85, cz),
  };
}

/* ------------------------------------------------------------------ */
/* Scene builder                                                       */
/* ------------------------------------------------------------------ */

interface HotspotDraft {
  feature: Analysis["features"][number];
  anchor: Vec3;
  effect: { type: EffectType; position?: Vec3 };
  description: string;
  camera?: CameraPose;
}

type AddProp = (
  roomId: string,
  kind: string,
  x: number,
  z: number,
  extra?: Partial<Prop>
) => Prop;

/**
 * Turn a listing + analysis into a complete, renderable SceneSpec:
 * floor plan, furniture, photos, hotspots, cameras and the guided tour.
 */
export interface SceneOptions {
  /** Palette values derived from the listing's photos, merged over the heuristic palette. */
  paletteOverride?: Partial<Palette>;
}

export function buildSceneSpec(
  listing: Listing,
  analysis: Analysis,
  options: SceneOptions = {}
): SceneSpec {
  const palette: Palette = { ...analysis.palette, ...(options.paletteOverride ?? {}) };
  const flags = analysis.flags;
  const plan = solveFloorPlan(analysis.rooms);
  const byId = new Map(plan.rooms.map((rm) => [rm.id, rm]));
  const props: Prop[] = [];
  let propSeq = 0;

  const add: AddProp = (roomId, kind, x, z, extra = {}) => {
    const p: Prop = {
      id: `p${++propSeq}-${kind}`,
      kind,
      roomId,
      x: r3(x),
      z: r3(z),
      ...extra,
    };
    props.push(p);
    return p;
  };

  const descSentences = sentencesOf(listing.description.long);
  const findSentence = (re: RegExp): string | undefined => descSentences.find((s) => re.test(s));
  const listTitles = (re: RegExp): string => {
    const t = amenityTitles(listing, re);
    return t.length ? `${t.join(", ")}.` : "";
  };
  const joinText = (...parts: (string | undefined)[]): string => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const p of parts) {
      const s = p?.replace(/\s+/g, " ").trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
    return out.join(" ");
  };
  const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");

  const mainId: string = flags.openPlan ? "main" : "living";
  const mainRoom = byId.get(mainId) ?? plan.rooms[0];
  const firstBedroom = byId.get("bedroom-1");
  const firstBathroom = byId.get("bathroom-1");
  const utilityRoom = byId.get("utility-1");
  const outdoorRoom = byId.get("outdoor-1");

  const entrance = findEntrance(plan, mainRoom);

  /* ---------------- per-room furniture ---------------- */
  const D: Record<string, any> = {};

  for (const room of plan.rooms) {
    const x0 = room.x, z0 = room.z, w = room.w, d = room.d;
    const cx = x0 + w / 2, cz = z0 + d / 2;
    const data: Record<string, any> = (D[room.id] = {});

    if (room.type === "main" || room.type === "living") {
      const hasKitchen = room.features.includes("kitchen");
      if (hasKitchen) {
        const runLen = clamp(w * 0.42, 1.7, 2.6);
        const runX = x0 + 0.25 + runLen / 2;
        const runZ = z0 + 0.34;
        data.kitchen = add(room.id, "kitchenRun", runX, runZ, { w: r2(runLen), rot: 0 });
        const fridgeX = x0 + 0.25 + runLen + 0.42;
        if (fridgeX + 0.36 < x0 + w - 0.2) {
          data.fridge = add(room.id, "fridge", fridgeX, z0 + 0.38, { rot: 0 });
        }
        // sits between the sink (-28%) and the stove (+22%) on the counter
        const coffeeX = runX + runLen * 0.015;
        data.coffee = add(room.id, "coffeeMaker", coffeeX, runZ + 0.02, { y: 0.94, rot: 0 });
        // round dining table + two chairs in the far corner from the kitchen
        const tableX = x0 + w - 1.05;
        const tableZ = z0 + 1.5;
        if (tableX - 0.55 > fridgeX + 0.45 || !data.fridge) {
          data.table = add(room.id, "diningTable", tableX, tableZ, { rot: 0 });
          data.chairWest = add(room.id, "diningChair", tableX - 0.85, tableZ, { rot: Math.PI / 2 });
          data.chairSouth = add(room.id, "diningChair", tableX, tableZ + 0.85, { rot: Math.PI });
        }
      }
      // living zone (south half of an open-plan room, or the whole living room).
      // Shallow rooms (e.g. a 16' x 24' cabin) only get the pieces that fit.
      const roomy = d >= 4.05 && w >= 4.4;
      const sofaX = x0 + w * 0.38;
      const sofaZ = z0 + d - 0.5;
      data.sofa = add(room.id, "sofa", sofaX, sofaZ, { rot: Math.PI });
      data.rug = add(room.id, "rug", sofaX, sofaZ - Math.min(1.0, d * 0.24), {
        w: Math.min(2.5, w * 0.46),
        d: Math.min(1.95, d * 0.45),
      });
      data.coffeeTable = add(room.id, "coffeeTable", sofaX, sofaZ - Math.min(1.08, d * 0.27), { rot: 0 });
      if (roomy) {
        // armchair sits on the east side of the coffee table, facing the sofa
        data.armchair = add(room.id, "armchair", x0 + w * 0.7, sofaZ - 0.78, { rot: -Math.PI / 2 });
      }
      if (flags.hasDesk) {
        // desk tucked on the west wall, south of the kitchen run and north of the doorway
        const deskZ = z0 + Math.min(1.15, d * 0.32);
        data.desk = add(room.id, "desk", x0 + 0.46, deskZ, { rot: Math.PI / 2, w: 1.1 });
        data.deskChair = add(room.id, "deskChair", x0 + 1.04, deskZ, { rot: -Math.PI / 2 });
        data.laptop = add(room.id, "laptop", x0 + 0.5, deskZ, { y: 0.76, rot: Math.PI / 2 });
      }
      data.lamp = add(room.id, "floorLamp", sofaX + 1.27, z0 + d - 0.3, { rot: 0 });
      data.plant = add(room.id, "plant", x0 + w - 0.34, z0 + d - 0.32, { rot: 0, seed: 3 });
      if (roomy) {
        data.bookshelf = add(
          room.id,
          "bookshelf",
          x0 + w - 0.22,
          z0 + d * (flags.openPlan ? 0.74 : 0.34),
          { rot: -Math.PI / 2, w: flags.openPlan ? 1.0 : 1.15 }
        );
      }
      // A fireplace / wood-burning stove sits on the north wall to the right of the kitchen.
      if (flags.hasFireplace) {
        const fx = x0 + w - 1.0;
        const fz = z0 + 0.42;
        data.fireplace = add(
          room.id,
          analysis.fireplaceKind === "woodStove" ? "woodStove" : "fireplace",
          fx,
          fz,
          { rot: 0 }
        );
      }
    } else if (room.type === "kitchen") {
      const runLen = clamp(w - 0.9, 1.8, 2.8);
      const runX = x0 + 0.35 + runLen / 2;
      const runZ = z0 + 0.34;
      data.kitchen = add(room.id, "kitchenRun", runX, runZ, { w: r2(runLen), rot: 0 });
      data.fridge = add(room.id, "fridge", x0 + w - 0.45, z0 + d - 0.55, { rot: -Math.PI / 2 });
      data.coffee = add(room.id, "coffeeMaker", runX + runLen * 0.25, runZ + 0.02, { y: 0.94, rot: 0 });
      data.table = add(room.id, "diningTable", cx, z0 + d - 1.15, { rot: 0 });
      data.chairWest = add(room.id, "diningChair", cx - 0.85, z0 + d - 1.15, { rot: Math.PI / 2 });
      data.lamp = data.coffee;
    } else if (room.type === "dining") {
      data.table = add(room.id, "diningTable", cx, cz, { rot: 0 });
      data.chairWest = add(room.id, "diningChair", cx - 0.85, cz, { rot: Math.PI / 2 });
      data.chairSouth = add(room.id, "diningChair", cx, cz + 0.85, { rot: Math.PI });
      data.chairNorth = add(room.id, "diningChair", cx, cz - 0.85, { rot: 0 });
      data.lamp = add(room.id, "floorLamp", x0 + 0.32, z0 + 0.35, { rot: 0 });
      data.sofa = data.table;
    } else if (room.type === "bedroom") {
      const isLoft = room.features.includes("loft");
      const bedKind = analysis.beds?.[room.id]?.kind ?? (isLoft ? "queen" : "king");
      const bedWidths: Record<string, number> = { king: 2.0, queen: 1.65, full: 1.45, twin: 1.05 };
      const bedW = bedWidths[bedKind] ?? 1.65;
      const bedD = isLoft ? 1.95 : 2.05;
      const bedX = x0 + w * 0.5;
      const bedZ = z0 + 0.32 + bedD / 2;
      data.bed = add(room.id, "bed", bedX, bedZ, { rot: 0, variant: bedKind });
      data.rug = add(room.id, "rug", bedX, z0 + d * 0.7, {
        w: Math.min(2.2, w - 0.5),
        d: Math.min(1.6, d - 0.5),
      });
      // Nightstands only when there is room beside the bed (king beds fill tiny rooms).
      const leftX = bedX - bedW / 2 - 0.23;
      const rightX = bedX + bedW / 2 + 0.23;
      const fitsLeft = leftX - 0.22 >= x0 - 0.005;
      const fitsRight = rightX + 0.22 <= x0 + w + 0.005;
      data.nightstandL = fitsLeft ? add(room.id, "nightstand", leftX, z0 + 0.5, { rot: 0 }) : null;
      data.nightstandR = fitsRight ? add(room.id, "nightstand", rightX, z0 + 0.5, { rot: 0 }) : null;
      if (fitsRight) {
        data.lamp = add(room.id, "tableLamp", rightX, z0 + 0.5, { y: 0.52, rot: 0 });
      } else if (fitsLeft) {
        data.lamp = add(room.id, "tableLamp", leftX, z0 + 0.5, { y: 0.52, rot: 0 });
      } else {
        // no space for a nightstand: use a small corner floor lamp
        data.lamp = add(room.id, "floorLamp", x0 + 0.3, z0 + 0.3, { rot: 0 });
        data.cornerLamp = true;
      }
      if (!isLoft && w >= 3.35 && d >= 3.0) {
        data.wardrobe = add(room.id, "wardrobe", x0 + w - 0.33, z0 + d - 0.82, { rot: -Math.PI / 2, w: 1.2 });
      }
      if (!data.cornerLamp && !isLoft) {
        data.plant = add(room.id, "plant", x0 + 0.3, z0 + d - 0.3, { rot: 0, seed: 7 });
      }
    } else if (room.type === "bathroom") {
      const doors = doorSpots(plan, room);
      const door = doors[0]
        ? { x: doors[0].x, z: doors[0].z, wallId: doors[0].wall.id }
        : { x: cx, z: z0, wallId: "" };
      const opts = wallSpots(plan, room, 0.02);
      type Rect = { x0: number; x1: number; z0: number; z1: number };
      const occupied: Rect[] = [];
      const hits = (a: Rect, b: Rect, pad = 0) =>
        a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;

      // 1. vanity: longest free wall stretch that isn't the doorway wall
      const vanitySpots = opts
        .filter((s) => s.len >= 1.0 && s.wall.id !== door.wallId)
        .sort((a, b) => b.len - a.len);
      const vs = vanitySpots[0] ?? opts.slice().sort((a, b) => b.len - a.len).find((s) => s.len >= 0.9);
      if (vs) {
        const param = vs.interval.start + Math.min(0.45, vs.len * 0.4);
        const p = spotPoint(vs, param);
        data.vanity = add(room.id, "vanity", p.x + vs.normal.x * 0.26, p.z + vs.normal.z * 0.26, {
          rot: vs.rot,
        });
        occupied.push(wallRect(vs, param, 0.88, 0.54));
      }

      // 2. shower: corner farthest from the doorway that is free
      const inset = 0.5;
      const cornerCands = [
        { x: x0 + inset, z: z0 + inset },
        { x: x0 + w - inset, z: z0 + inset },
        { x: x0 + inset, z: z0 + d - inset },
        { x: x0 + w - inset, z: z0 + d - inset },
      ]
        .filter((c) => c.x - inset >= x0 - 1e-3 && c.x + inset <= x0 + w + 1e-3 && c.z - inset >= z0 - 1e-3 && c.z + inset <= z0 + d + 1e-3)
        .map((c) => ({
          ...c,
          rect: { x0: c.x - inset, x1: c.x + inset, z0: c.z - inset, z1: c.z + inset },
          dist: Math.hypot(c.x - door.x, c.z - door.z),
        }))
        .filter((c) => !occupied.some((o) => hits(o, c.rect, 0.05)))
        .sort((a, b) => b.dist - a.dist);
      const corner = cornerCands[0] ?? { x: x0 + w - inset, z: z0 + d - inset };
      const showerRot = Math.atan2(cx - corner.x, cz - corner.z);
      data.shower = add(room.id, "shower", corner.x, corner.z, { rot: r3(showerRot) });
      occupied.push({ x0: corner.x - inset, x1: corner.x + inset, z0: corner.z - inset, z1: corner.z + inset });

      // 3. toilet: any remaining free wall stretch
      let toilet: { spot: WallSpot; param: number } | null = null;
      for (const s of opts.slice().sort((a, b) => b.len - a.len)) {
        if (s.len < 0.8) continue;
        for (const frac of [0.42, 0.58, 0.5, 0.3, 0.7]) {
          const param = s.interval.start + clamp(s.len * frac, 0.21, s.len - 0.21);
          const rect = wallRect(s, param, 0.42, 0.68);
          if (occupied.some((o) => hits(o, rect, 0.05))) continue;
          toilet = { spot: s, param };
          break;
        }
        if (toilet) break;
      }
      if (toilet) {
        const p = spotPoint(toilet.spot, toilet.param);
        data.toilet = add(
          room.id,
          "toilet",
          p.x + toilet.spot.normal.x * 0.33,
          p.z + toilet.spot.normal.z * 0.33,
          { rot: toilet.spot.rot }
        );
      }
      data.lamp = data.vanity ?? data.shower;
      data.sofa = data.shower;
    } else if (room.type === "utility") {
      const doors = doorSpots(plan, room);
      const door = doors[0] ? { x: doors[0].x, z: doors[0].z } : { x: cx, z: z0 };
      const onNorth = door.z > cz; // door on the south half -> put machines on the north wall
      const mz = onNorth ? z0 + 0.38 : z0 + d - 0.38;
      const rot = onNorth ? 0 : Math.PI;
      data.washer = add(room.id, "washer", cx - 0.34, mz, { rot });
      data.dryer = add(room.id, "dryer", cx + 0.34, mz, { rot });
      data.shelf = add(room.id, "shelf", cx, mz, { y: 1.62, rot, w: 1.45 });
      data.lamp = data.washer;
      data.sofa = data.washer;
    } else if (room.type === "outdoor") {
      if (flags.hasPool) {
        data.pool = add(room.id, "pool", cx, cz, { w: clamp(w * 0.55, 2.6, 4.4), d: clamp(d * 0.5, 1.8, 2.8) });
      }
      if (flags.hasHotTub) {
        data.hotTub = add(room.id, "hotTub", x0 + w - 0.95, z0 + 0.95, {});
      }
      // keep the path out of the sliding glass door clear: put the pit far from it
      const doorCenter = { x: cx, z: z0 + 1.2 };
      for (const wall of plan.walls) {
        for (const op of wall.openings) {
          if (op.type === "glassDoor" && op.connects.includes(room.id)) {
            const c = openingCenter(wall, op);
            doorCenter.x = c.x;
            doorCenter.z = c.z;
          }
        }
      }
      const pitCandidates: [number, number][] = [
        [x0 + w * 0.27, z0 + d * 0.64],
        [x0 + w * 0.73, z0 + d * 0.64],
        [x0 + w * 0.27, z0 + d * 0.36],
        [x0 + w * 0.73, z0 + d * 0.36],
        [x0 + w * 0.5, z0 + d * 0.74],
      ];
      const pitBest = pitCandidates
        .map(([px, pz]) => ({
          px,
          pz,
          ok: px > x0 + 0.95 && px < x0 + w - 0.95 && pz > z0 + 0.95 && pz < z0 + d - 0.95,
          dist: Math.hypot(px - doorCenter.x, pz - doorCenter.z),
        }))
        .filter((c) => c.ok)
        .sort((a, b) => b.dist - a.dist)[0];
      const pitSpot: [number, number] = flags.hasPool
        ? [x0 + w * 0.24, z0 + d * 0.62]
        : pitBest
          ? [pitBest.px, pitBest.pz]
          : [cx, z0 + d * 0.62];
      const pitX = pitSpot[0];
      const pitZ = pitSpot[1];
      if (flags.firePit) {
        data.firePit = add(room.id, "firePit", pitX, pitZ, { rot: 0 });
        const chairs: [number, number, number][] = [
          [pitX - 0.95, pitZ, Math.PI / 2],
          [pitX + 0.95, pitZ, -Math.PI / 2],
          [pitX, pitZ + 0.95, Math.PI],
          [pitX, pitZ - 0.95, 0],
        ];
        data.chairs = chairs
          .filter(
            ([x, z]) =>
              x > x0 + 0.4 &&
              x < x0 + w - 0.4 &&
              z > z0 + 0.4 &&
              z < z0 + d - 0.4 &&
              Math.hypot(x - doorCenter.x, z - doorCenter.z) > 0.9
          )
          .map(([x, z, rot]) => add(room.id, "outdoorChair", x, z, { rot }));
        if (!data.chairs.length) {
          data.chairs = [add(room.id, "outdoorChair", clamp(pitX, x0 + 0.5, x0 + w - 0.5), clamp(pitZ + 0.95, z0 + 0.5, z0 + d - 0.5), { rot: Math.PI })];
        }
      } else {
        data.chairs = [
          add(room.id, "outdoorChair", cx - 0.7, cz, { rot: Math.PI / 2 }),
          add(room.id, "outdoorChair", cx + 0.7, cz, { rot: -Math.PI / 2 }),
        ];
      }

      // extra deck items requested by the listing's amenities / description
      const taken: { x: number; z: number; r: number }[] = [];
      if (data.firePit) taken.push({ x: pitX, z: pitZ, r: 1.2 });
      if (data.chairs) for (const c of data.chairs) if (c) taken.push({ x: c.x, z: c.z, r: 0.55 });
      if (data.pool) taken.push({ x: cx, z: cz, r: 2.2 });
      if (data.hotTub) taken.push({ x: x0 + w - 0.95, z: z0 + 0.95, r: 1.2 });
      const fitsOutdoor = (px: number, pz: number, r: number) =>
        px > x0 + r + 0.25 &&
        px < x0 + w - r - 0.25 &&
        pz > z0 + r + 0.25 &&
        pz < z0 + d - r - 0.25 &&
        Math.hypot(px - doorCenter.x, pz - doorCenter.z) > 1.35 &&
        !taken.some((t) => Math.hypot(t.x - px, t.z - pz) < t.r + r + 0.2);
      const deckSpots: [number, number][] = [
        [0.2, 0.3],
        [0.8, 0.3],
        [0.2, 0.72],
        [0.8, 0.72],
        [0.5, 0.28],
        [0.5, 0.78],
        [0.3, 0.5],
        [0.7, 0.5],
      ].map(([fx, fz]) => [x0 + w * fx, z0 + d * fz] as [number, number]);
      if (flags.outdoorDining) {
        const spot = deckSpots.find(([px, pz]) => fitsOutdoor(px, pz, 0.95)) ?? [cx, z0 + d * 0.3];
        const [tx, tz] = spot;
        data.table = add(room.id, "diningTable", tx, tz, { rot: 0, variant: "outdoor" });
        data.chairWest = add(room.id, "outdoorChair", tx - 0.85, tz, { rot: Math.PI / 2 });
        data.chairEast = add(room.id, "outdoorChair", tx + 0.85, tz, { rot: -Math.PI / 2 });
        taken.push({ x: tx, z: tz, r: 1.3 });
      }
      if (flags.bbqGrill) {
        const spot = deckSpots.find(([px, pz]) => fitsOutdoor(px, pz, 0.55)) ?? [x0 + 0.8, z0 + 0.8];
        data.grill = add(room.id, "grill", spot[0], spot[1], { rot: 0.5 });
        taken.push({ x: spot[0], z: spot[1], r: 0.7 });
      }
      if (flags.telescope) {
        const spot = deckSpots.find(([px, pz]) => fitsOutdoor(px, pz, 0.45)) ?? [x0 + w - 0.7, z0 + d - 0.7];
        data.telescope = add(room.id, "telescope", spot[0], spot[1], { rot: 2.4 });
        taken.push({ x: spot[0], z: spot[1], r: 0.6 });
      }
      data.lamp = data.firePit ?? data.chairs[0];
      data.sofa = data.lamp;
    }
  }

  /* ---------------- wall-mounted AC unit ---------------- */
  const mainSpots = wallSpots(plan, mainRoom, 0.2);
  const kitchenWall = mainRoom.z; // north boundary of the main room
  const nonKitchenSpots = mainSpots.filter((s) => {
    const vertical = Math.abs(s.wall.x2 - s.wall.x1) < 1e-6;
    const isNorthWall = !vertical && Math.abs(s.wall.z1 - kitchenWall) < 1e-3;
    return !(roomHasKitchen(mainRoom) && isNorthWall);
  });
  /** wall stretches already taken by AC / frames, so later wall decor avoids them */
  const reservedSpots: { wallId: string; x: number; z: number; radius: number }[] = [];
  const isReserved = (s: WallSpot, radius: number) =>
    reservedSpots.some(
      (r) => r.wallId === s.wall.id && Math.hypot(r.x - s.x, r.z - s.z) < r.radius + radius
    );
  if (flags.hasAc) {
    const spot =
      nonKitchenSpots.find((s) => s.len >= 1.05) ?? mainSpots.find((s) => s.len >= 1.05);
    if (spot) {
      const ac = add(mainRoom.id, "acUnit", spot.x, spot.z, { y: 2.38, rot: spot.rot });
      D[mainRoom.id].ac = ac;
      D[mainRoom.id].acAnchor = vec(
        spot.x + spot.normal.x * 0.2,
        2.38,
        spot.z + spot.normal.z * 0.2
      );
      reservedSpots.push({ wallId: spot.wall.id, x: spot.x, z: spot.z, radius: 0.65 });
    }
  }

  /* ---------------- wall-mounted TV (when the listing has one) ---------------- */
  if (flags.hasTv) {
    const tvSpot =
      nonKitchenSpots.find((s) => s.len >= 1.3 && !isReserved(s, 0.55)) ??
      nonKitchenSpots.find((s) => s.len >= 1.0 && !isReserved(s, 0.5));
    if (tvSpot) {
      const tv = add(mainRoom.id, "tv", tvSpot.x, tvSpot.z, { y: 1.52, rot: tvSpot.rot, w: 1.1 });
      D[mainRoom.id].tv = tv;
      reservedSpots.push({ wallId: tvSpot.wall.id, x: tvSpot.x, z: tvSpot.z, radius: 0.7 });
    }
  }

  function roomHasKitchen(rm: PlacedRoom): boolean {
    return rm.features.includes("kitchen");
  }

  /* ---------------- exterior dressing: trees, car, path stones ---------------- */
  const b = plan.bounds;
  const cxAll = (b.minX + b.maxX) / 2;
  const czAll = (b.minZ + b.maxZ) / 2;
  const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const outsideRooms = (x: number, z: number, pad: number) =>
    !plan.rooms.some(
      (rm) => x > rm.x - pad && x < rm.x + rm.w + pad && z > rm.z - pad && z < rm.z + rm.d + pad
    );

  // Car (parking) south-east of the house
  let carPos: { x: number; z: number } | null = null;
  if (flags.hasParking || outdoorRoom) {
    const candidates = [
      { x: b.maxX + 1.6, z: b.maxZ + 0.6 },
      { x: b.minX - 1.6, z: b.maxZ + 0.8 },
      { x: cxAll + span * 0.2, z: b.maxZ + 2.4 },
      { x: cxAll, z: b.maxZ + 2.6 },
    ];
    carPos = candidates.find((c) => outsideRooms(c.x, c.z, 0.9)) ?? null;
  }
  if (carPos) {
    add(outdoorRoom?.id ?? mainRoom.id, "car", carPos.x, carPos.z, { rot: -0.35, variant: "car" });
  }

  // Trees around the footprint (deterministic, skip anything too close to rooms)
  const treeCount = 9;
  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + 0.35;
    // keep the south-east "camera side" open so trees don't block the overview
    const deg = (((angle * 180) / Math.PI) % 360 + 360) % 360;
    if (deg > 12 && deg < 128) continue;
    let rad = span * 0.72 + (i % 3) * 0.9;
    let tx = cxAll + Math.cos(angle) * rad;
    let tz = czAll + Math.sin(angle) * rad * (0.82 + (i % 2) * 0.1);
    let tries = 0;
    while (!outsideRooms(tx, tz, 1.1) && tries < 6) {
      rad += 1.2;
      tx = cxAll + Math.cos(angle) * rad;
      tz = czAll + Math.sin(angle) * rad;
      tries++;
    }
    if (!outsideRooms(tx, tz, 1.0)) continue;
    add(outdoorRoom?.id ?? mainRoom.id, "tree", tx, tz, {
      variant: i % 2 === 0 ? "pine" : "leafy",
      seed: i * 7 + 3,
    });
  }
  // A few far background trees for depth (kept behind / beside the house, not in front of the camera)
  const farTrees: [number, number, string][] = [
    [b.minX - 5.2, b.minZ - 4.5, "pine"],
    [b.maxX + 5.2, b.minZ - 5, "leafy"],
    [cxAll - span * 0.7, b.minZ - 6.5, "pine"],
    [cxAll + span * 0.25, b.minZ - 7.5, "leafy"],
    [b.minX - 7, czAll + 1, "pine"],
  ];
  for (const [tx, tz, variant] of farTrees) {
    if (outsideRooms(tx, tz, 1.5)) {
      add(outdoorRoom?.id ?? mainRoom.id, "tree", tx, tz, { variant, seed: Math.round(tx * 13 + tz * 7) });
    }
  }

  // Stepping stones from the entrance door out to the yard
  if (entrance) {
    const outN = { x: -entrance.normal.x, z: -entrance.normal.z };
    for (let i = 0; i < 4; i++) {
      const dist = 0.85 + i * 0.72;
      const sx = entrance.center.x + outN.x * dist;
      const sz = entrance.center.z + outN.z * dist;
      if (outsideRooms(sx, sz, 0.05)) {
        add(outdoorRoom?.id ?? mainRoom.id, "stone", sx, sz, {
          rot: Math.atan2(outN.x, outN.z) + (i % 2 ? 0.2 : -0.15),
          seed: i,
        });
      }
    }
  }

  /* ---------------- photo frames on walls ---------------- */
  const photoAspect = (url: string) => {
    const p = listing.photos.find((ph) => ph.url === url);
    return p?.width && p?.height ? p.width / p.height : 4 / 3;
  };
  for (const room of plan.rooms) {
    if (!room.enclosed) continue;
    if (room.type === "bathroom" || room.type === "utility") continue;
    const url = analysis.photos.rooms[room.id];
    if (!url) continue;
    const aspect = photoAspect(url);
    const isMain = room.id === mainRoom.id;
    const allSpots = wallSpots(plan, room, 0.18).filter((s) => {
      if (isReserved(s, 0.5)) return false;
      if (isMain && roomHasKitchen(room)) {
        const vertical = Math.abs(s.wall.x2 - s.wall.x1) < 1e-6;
        const isNorth = !vertical && Math.abs(s.wall.z1 - room.z) < 1e-3;
        if (isNorth) return false;
      }
      return true;
    });
    // Shrink the frame until it fits a free stretch of wall.
    let placed: { spot: WallSpot; fw: number; fh: number } | null = null;
    for (const baseW of [0.92, 0.82, 0.72]) {
      const fw = aspect >= 1 ? baseW : r2(baseW * Math.min(aspect, 0.9));
      const fh = aspect >= 1 ? r2(clamp(fw / aspect, 0.5, 0.86)) : baseW;
      const spot = allSpots.find((s) => s.len >= fw + 0.14);
      if (spot) {
        placed = { spot, fw, fh };
        break;
      }
    }
    if (!placed) continue;
    add(room.id, "photoFrame", placed.spot.x, placed.spot.z, {
      y: 1.58,
      rot: placed.spot.rot,
      w: placed.fw,
      h: placed.fh,
      photo: url,
    });
    reservedSpots.push({
      wallId: placed.spot.wall.id,
      x: placed.spot.x,
      z: placed.spot.z,
      radius: placed.fw / 2 + 0.2,
    });
  }

  /* ---------------- sculptural wall anchor (a free wall stretch in the main room) ---------------- */
  if (flags.hasSculptural) {
    const spot =
      nonKitchenSpots.find((s) => s.len >= 1.0 && !isReserved(s, 0.45)) ??
      nonKitchenSpots.find((s) => s.len >= 1.0) ??
      mainSpots[0];
    if (spot) {
      D[mainRoom.id].sculpturalAnchor = vec(
        spot.x + spot.normal.x * 0.3,
        1.72,
        spot.z + spot.normal.z * 0.3
      );
    } else {
      D[mainRoom.id].sculpturalAnchor = vec(
        mainRoom.x + mainRoom.w / 2,
        1.72,
        mainRoom.z + mainRoom.d / 2
      );
    }
  }

  // Keypad beside the entrance door
  if (entrance) {
    const along = 0.64;
    const kx = entrance.center.x + entrance.tangent.x * along + entrance.normal.x * 0.28;
    const kz = entrance.center.z + entrance.tangent.z * along + entrance.normal.z * 0.28;
    add(mainRoom.id, "keypad", kx, kz, { y: 1.35, rot: rotForNormal(entrance.normal) });
  }

  /* ---------------- hotspots ---------------- */
  const drafts: HotspotDraft[] = [];
  for (const f of analysis.features) {
    const room = byId.get(f.roomId);
    if (!room) continue;
    const d = D[room.id] ?? {};
    const rc = vec(room.x + room.w / 2, 1.2, room.z + room.d / 2);
    let anchor: Vec3 = rc;
    let effect: { type: EffectType; position?: Vec3 } = { type: "none" };
    let description = room.description;

    switch (f.id) {
      case "kitchen": {
        const k = d.kitchen ?? { x: room.x + room.w / 2, z: room.z + 0.5 };
        anchor = vec(k.x, 1.34, k.z);
        effect = d.coffee
          ? { type: "steam", position: vec(d.coffee.x, d.coffee.y ?? 0.94, d.coffee.z) }
          : { type: "none" };
        description = joinText(
          findSentence(/main space|kitchen/i) ?? "The kitchen has the essentials for cooking in.",
          listTitles(/kitchen|refrigerator|stove|coffee maker|cooking basics|dishes/i),
          flags.hasCoffee ? "Coffee maker on hand for slow mornings." : undefined
        );
        break;
      }
      case "living": {
        const s = d.sofa ?? { x: rc[0], z: rc[2] };
        anchor = vec(s.x, 1.05, s.z);
        effect = d.lamp ? { type: "glow", position: vec(d.lamp.x, 1.35, d.lamp.z) } : { type: "none" };
        description = joinText(
          findSentence(/living room|seating area|sofa/i) ?? "A comfortable living area to unwind in.",
          listTitles(/tv|sofa|fireplace/i)
        );
        break;
      }
      case "sleeping": {
        const bed = d.bed ?? { x: rc[0], z: rc[2] };
        anchor = vec(bed.x, 1.25, bed.z);
        effect = d.lamp
          ? { type: "glow", position: vec(d.lamp.x, 0.92, d.lamp.z) }
          : { type: "none" };
        const sleepFacts = listing.sleeping.length
          ? listing.sleeping.map((s) => `${s.room}: ${s.beds.join(", ")}`).join("; ")
          : `${listing.beds} bed${listing.beds === 1 ? "" : "s"}`;
        description = joinText(
          `Sleeping arrangement — ${sleepFacts}.`,
          listTitles(/essentials|hangers|linens|bed/i)
        );
        break;
      }
      case "loft": {
        const bed = d.bed ?? { x: rc[0], z: rc[2] };
        anchor = vec(bed.x, 1.25, bed.z);
        effect = d.lamp
          ? { type: "glow", position: vec(d.lamp.x, 0.92, d.lamp.z) }
          : { type: "none" };
        const bedInfo = analysis.beds?.[room.id];
        description = joinText(
          `Loft sleeping area — ${bedInfo?.facts ?? "second bed"}.`,
          room.description,
          listTitles(/extra pillows|blankets|linens|hangers/i)
        );
        break;
      }
      case "bathroom": {
        const sh = d.shower ?? { x: rc[0], z: rc[2] };
        anchor = vec(sh.x, 1.55, sh.z);
        effect = { type: "water", position: vec(sh.x, 1.98, sh.z) };
        description = joinText(
          findSentence(/bathroom|shower/i) ?? "Bathroom with shower, sink and toilet.",
          listTitles(
            /^(shampoo|conditioner|body soap|shower gel|hot water|hair dryer|bidet|bathtub)$/i
          )
        );
        break;
      }
      case "laundry": {
        const wshr = d.washer ?? { x: rc[0], z: rc[2] };
        anchor = vec(wshr.x, 1.12, wshr.z);
        effect = { type: "spin", position: vec(wshr.x, 0.5, wshr.z) };
        description = joinText(
          findSentence(/utility room|washer|laundry/i) ?? "Washer and dryer in the utility room.",
          listTitles(/washer|dryer|iron|hangers/i)
        );
        break;
      }
      case "wifi": {
        const lp = d.laptop ?? { x: rc[0], z: rc[2], y: 0.8 };
        anchor = vec(lp.x, (lp.y ?? 0.8) + 0.28, lp.z);
        effect = { type: "rings", position: anchor };
        description =
          findSentence(/wi-?fi|internet/i) ??
          "Wi-Fi is available throughout the home — good for remote work or streaming.";
        break;
      }
      case "tv": {
        const tv = d.tv ?? { x: room.x + room.w / 2, z: room.z + 0.35 };
        anchor = vec(tv.x, 1.5, tv.z + 0.1);
        effect = { type: "screen", position: anchor };
        description = joinText(
          "Stream your favourites on the smart TV.",
          listTitles(/hdtv|\btv\b|television|sound system|streaming|netflix|hulu/i)
        );
        break;
      }
      case "climate": {
        anchor = d.acAnchor ?? vec(rc[0], 2.3, rc[2]);
        effect = { type: "air", position: anchor };
        description = joinText(
          "Split-type ductless heating and cooling keep the space comfortable in every season.",
          listTitles(/air conditioning|heating/i)
        );
        break;
      }
      case "lock": {
        if (entrance) {
          anchor = vec(
            entrance.center.x + entrance.normal.x * 0.34,
            1.38,
            entrance.center.z + entrance.normal.z * 0.34
          );
        } else {
          anchor = vec(rc[0], 1.4, room.z + 0.4);
        }
        effect = { type: "door", position: entrance ? vec(entrance.center.x, 1.2, entrance.center.z) : undefined };
        description = joinText(
          findSentence(/keypad|smart lock|self[- ]check[- ]in|check themselves in/i) ??
            "Let yourself in with a smart lock — no keys to pick up.",
          listTitles(/self check-in|smart lock|private entrance/i)
        );
        break;
      }
      case "sculptural": {
        anchor = d.sculpturalAnchor ?? vec(rc[0], 1.7, rc[2]);
        effect = { type: "shimmer", position: anchor };
        description = joinText(
          analysis.tourBlurbs["__sculpturalHighlight"],
          findSentence(/sculptural|hand-plastered|organically shaped|built-in/i)
        );
        break;
      }
      case "fire-pit": {
        const pit = d.firePit ?? { x: rc[0], z: rc[2] };
        anchor = vec(pit.x, 0.82, pit.z);
        effect = { type: "fire", position: vec(pit.x, 0.2, pit.z) };
        description = joinText(
          "Gather around the fire pit under the trees.",
          findSentence(/fire ?pit/i)
        );
        break;
      }
      case "backyard": {
        anchor = vec(room.x + room.w - 0.6, 1.45, room.z + 0.7);
        effect = { type: "leaves", position: vec(room.x + room.w - 1.1, 1.9, room.z + 0.9) };
        description = joinText(
          findSentence(/clearing|surrounded by|trees|backyard|yard/i),
          listTitles(/backyard|garden|bbq|grill|outdoor furniture|outdoor dining/i)
        );
        break;
      }
      case "parking": {
        anchor = carPos ? vec(carPos.x, 1.0, carPos.z) : vec(rc[0], 1.1, rc[2]);
        effect = carPos
          ? { type: "ping", position: vec(carPos.x, 0.08, carPos.z) }
          : { type: "none" };
        description = joinText(
          findSentence(/dirt road|driveway|parking/i),
          listTitles(/parking/i)
        );
        break;
      }
      case "pool": {
        const p = d.pool ?? { x: rc[0], z: rc[2] };
        anchor = vec(p.x, 0.45, p.z);
        effect = { type: "water", position: vec(p.x, 0.2, p.z) };
        description = joinText("Take a dip in the pool.", listTitles(/pool/i));
        break;
      }
      case "hot-tub": {
        const h = d.hotTub ?? { x: rc[0], z: rc[2] };
        anchor = vec(h.x, 0.9, h.z);
        effect = { type: "steam", position: vec(h.x, 0.75, h.z) };
        description = joinText("Soak in the hot tub.", listTitles(/hot tub|jacuzzi/i));
        break;
      }
      case "fireplace": {
        const stove = analysis.fireplaceKind === "woodStove";
        const fp = d.fireplace ?? { x: room.x + room.w * 0.5, z: room.z + 0.42 };
        anchor = vec(fp.x, stove ? 0.92 : 1.05, fp.z + 0.08);
        effect = { type: "fire", position: vec(fp.x, stove ? 0.42 : 0.34, fp.z + 0.14) };
        description = joinText(
          analysis.tourBlurbs["__stoveHighlight"],
          findSentence(/wood[- ]?(?:burning|stove)|fireplace/i) ??
            (stove ? "A wood-burning stove keeps the cabin cosy." : "Cosy up by the fireplace."),
          listTitles(/fireplace|wood-burning|heating/i)
        );
        break;
      }
      default:
        break;
    }
    drafts.push({ feature: f, anchor, effect, description });
  }

  const hotspots: Hotspot[] = drafts.map((dr) => {
    const room = byId.get(dr.feature.roomId)!;
    return {
      id: dr.feature.id,
      label: dr.feature.label,
      icon: dr.feature.icon,
      category: dr.feature.category,
      roomId: room.id,
      position: vec(dr.anchor[0], dr.anchor[1], dr.anchor[2]),
      description: dr.description || room.description,
      photo: analysis.photos.hotspots[dr.feature.id],
      effect: {
        type: dr.effect.type,
        ...(dr.effect.position ? { position: vec(dr.effect.position[0], dr.effect.position[1], dr.effect.position[2]) } : {}),
      },
      camera: hotspotPose(room, dr.anchor, plan),
      ...(dr.feature.featured ? { featured: true } : {}),
    };
  });

  /* ---------------- cameras / walk spawns ---------------- */
  const roomCameras: Record<string, CameraPose> = {};
  const walkSpawns: Record<string, { position: Vec3; yaw: number }> = {};
  for (const room of plan.rooms) {
    roomCameras[room.id] = roomPose(room);
    const cx = room.x + room.w / 2;
    const cz = room.z + room.d / 2;
    const doors = doorSpots(plan, room);
    let px = cx, pz = cz;
    let tx = cx, tz = cz;
    if (room.outdoor) {
      // step out onto the deck just past the sliding door, looking at the yard's focal point
      let door: { x: number; z: number } | null = null;
      for (const wall of plan.walls) {
        for (const op of wall.openings) {
          if (op.type === "glassDoor" && op.connects.includes(room.id)) {
            door = openingCenter(wall, op);
          }
        }
      }
      if (door) {
        const dx = cx - door.x;
        const dz = cz - door.z;
        const len = Math.hypot(dx, dz) || 1;
        px = door.x + (dx / len) * 1.15;
        pz = door.z + (dz / len) * 1.15;
      }
      const pit = D[room.id]?.firePit;
      if (pit) {
        tx = pit.x;
        tz = pit.z;
      }
    } else if (room.enclosed && doors.length) {
      // stand a little inside the room, near a doorway, facing across the room
      const door = doors[0];
      const dx = cx - door.x;
      const dz = cz - door.z;
      const len = Math.hypot(dx, dz) || 1;
      const step = Math.min(0.9, len * 0.4);
      px = door.x + (dx / len) * step;
      pz = door.z + (dz / len) * step;
    }
    // make sure we didn't land inside a wall
    px = clamp(px, room.x + 0.4, room.x + room.w - 0.4);
    pz = clamp(pz, room.z + 0.4, room.z + room.d - 0.4);
    if (Math.hypot(tx - px, tz - pz) < 0.5) {
      tx = cx;
      tz = cz;
    }
    const yaw = Math.atan2(-(tx - px), -(tz - pz));
    walkSpawns[room.id] = { position: vec(px, 1.55, pz), yaw: r3(yaw) };
  }

  const W = b.maxX - b.minX;
  const Dp = b.maxZ - b.minZ;
  const R = Math.max(W, Dp);
  const overview: CameraPose = {
    position: vec(cxAll + R * 0.34, 5.6 + R * 0.55, czAll + Dp * 0.35 + R * 0.98),
    target: vec(cxAll, 0.5, czAll + 0.3),
  };
  const intro: CameraPose = {
    position: vec(cxAll + R * 0.85, 12 + R * 0.9, czAll + Dp * 0.35 + R * 1.75),
    target: vec(cxAll, 1.4, czAll),
  };

  /* ---------------- guided tour ---------------- */
  const tour: TourStep[] = [];
  tour.push({
    title: listing.title,
    caption: `${listing.propertyType} · ${listing.location.fullName ?? listing.location.name}`,
    pose: overview,
  });
  for (const room of plan.rooms) {
    tour.push({
      roomId: room.id,
      title: room.name,
      caption: clip(room.description, 170),
      pose: roomCameras[room.id],
    });
  }
  const featured = analysis.features.filter((f) => f.featured);
  const tourFeatures = featured.length ? featured : analysis.features.slice(0, 5);
  for (const f of tourFeatures) {
    const h = hotspots.find((x) => x.id === f.id);
    if (!h) continue;
    tour.push({
      hotspotId: h.id,
      title: `${h.icon} ${h.label}`,
      caption: clip(h.description, 170),
      pose: h.camera,
    });
  }

  /* ---------------- metadata ---------------- */
  const stats = [
    { label: "Guests", value: String(listing.guests || "—") },
    { label: "Bedrooms", value: String(listing.bedrooms || "—") },
    { label: "Beds", value: String(listing.beds || "—") },
    { label: "Baths", value: String(listing.baths || "—") },
  ];
  if (listing.rating) {
    stats.push({
      label: "Rating",
      value: `${listing.rating.average.toFixed(2)} ★ (${listing.rating.count})`,
    });
  }
  const sqft = analysis.sqft ?? Math.round(analysis.rooms.filter((r) => !r.outdoor).reduce((s, r) => s + r.w * r.d, 0) / 0.0929);
  stats.push({ label: "Interior", value: `~${Math.round(sqft)} ft²` });
  if (listing.host?.superhost) {
    stats.push({ label: "Host", value: `Superhost · ${listing.host.name}` });
  }

  const shortLines = listing.description.short
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const summary =
    (shortLines.length > 1 ? shortLines.slice(1).join(" ") : shortLines[0] ?? "") ||
    clip(
      listing.description.long
        .split("\n")
        .map((s) => s.trim())
        .find((s) => s && s !== listing.title && s.length > 20) ?? "",
      200
    );

  const spec: SceneSpec = {
    version: 1,
    id: listing.id,
    slug: `${listing.id}-${slugify(listing.title) || "stay"}`,
    title: listing.title,
    subtitle: `${listing.propertyType} in ${listing.location.fullName ?? listing.location.name}`,
    summary,
    location: listing.location.fullName ?? listing.location.name,
    stats,
    highlights: listing.highlights,
    palette,
    rooms: plan.rooms.map((room) => ({
      id: room.id,
      name: room.name,
      type: room.type as RoomType,
      x: room.x,
      z: room.z,
      w: room.w,
      d: room.d,
      height: room.height,
      floor: room.floor,
      enclosed: room.enclosed,
      features: room.features,
      description: room.description,
      ...(analysis.photos.rooms[room.id] ? { photo: analysis.photos.rooms[room.id] } : {}),
    })),
    walls: plan.walls,
    props,
    hotspots,
    doorways: plan.doorways,
    cameras: { overview, intro, rooms: roomCameras, walkSpawns },
    tour,
    bounds: plan.bounds,
    photos: [],
    links: { airbnb: listing.url },
  };

  return SceneSpecSchema.parse(spec);
}
