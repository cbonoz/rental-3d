import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "bun:test";
import { ListingSchema } from "../src/shared/schema";
import { analyzeListing } from "../src/pipeline/analyze";
import { solveFloorPlan, type FloorPlan, type RoomHint } from "../src/pipeline/layout";

const FIXTURE_DIR = path.resolve(process.cwd(), "fixtures/airbnb-35160747");
const listing = ListingSchema.parse(
  JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "listing.json"), "utf8"))
);

function overlaps(
  a: { x: number; z: number; w: number; d: number },
  b: { x: number; z: number; w: number; d: number }
) {
  return a.x < b.x + b.w - 1e-6 && a.x + a.w > b.x + 1e-6 && a.z < b.z + b.d - 1e-6 && a.z + a.d > b.z + 1e-6;
}

/** All enclosed rooms must be connected through door openings. */
function doorConnectedRooms(plan: FloorPlan): Set<string> {
  const doors = plan.walls.flatMap((w) => w.openings).filter((o) => o.type === "door" && !o.entrance);
  const adjacency = new Map<string, Set<string>>();
  for (const rm of plan.rooms) adjacency.set(rm.id, new Set());
  for (const d of doors) {
    const [a, b] = d.connects;
    adjacency.get(a)?.add(b);
    adjacency.get(b)?.add(a);
  }
  const enclosed = plan.rooms.filter((r) => r.enclosed).map((r) => r.id);
  if (enclosed.length === 0) return new Set();
  const seen = new Set<string>([enclosed[0]]);
  const queue = [enclosed[0]];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const next of adjacency.get(cur) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

function checkPlanInvariants(plan: FloorPlan) {
  // 1. no rooms overlap
  for (let i = 0; i < plan.rooms.length; i++) {
    for (let j = i + 1; j < plan.rooms.length; j++) {
      expect(overlaps(plan.rooms[i], plan.rooms[j]), `${plan.rooms[i].id} vs ${plan.rooms[j].id}`).toBe(false);
    }
  }
  // 2. every wall is axis-aligned and has positive length
  for (const w of plan.walls) {
    const vertical = Math.abs(w.x2 - w.x1) < 1e-9;
    const horizontal = Math.abs(w.z2 - w.z1) < 1e-9;
    expect(vertical || horizontal).toBe(true);
    expect(Math.hypot(w.x2 - w.x1, w.z2 - w.z1)).toBeGreaterThan(0.2);
    // openings fit on the wall and don't overlap each other
    const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    const ops = [...w.openings].sort((a, b) => a.offset - b.offset);
    let prevEnd = -1;
    for (const op of ops) {
      expect(op.offset).toBeGreaterThanOrEqual(-1e-6);
      expect(op.offset + op.width).toBeLessThanOrEqual(len + 1e-6);
      expect(op.offset).toBeGreaterThanOrEqual(prevEnd - 1e-6);
      prevEnd = op.offset + op.width;
      if (op.type === "door" || op.type === "glassDoor") {
        expect(op.sill).toBe(0);
        expect(op.height).toBeGreaterThanOrEqual(1.9);
      }
    }
  }
  // 3. enclosed rooms are connected by doors
  const enclosed = plan.rooms.filter((r) => r.enclosed).map((r) => r.id);
  expect([...doorConnectedRooms(plan)].sort()).toEqual([...enclosed].sort());
  // 4. living/sleeping rooms have at least one window or door on an exterior wall
  //    (tiny bathrooms / laundries skip exterior windows to keep fixture wall space)
  for (const room of plan.rooms.filter((r) => r.enclosed)) {
    if (room.type === "bathroom" || room.type === "utility") continue;
    const openings = plan.walls
      .filter((w) => w.roomIds.includes(room.id) && w.exterior)
      .flatMap((w) => w.openings);
    expect(openings.length, `${room.id} should have exterior openings`).toBeGreaterThan(0);
  }
  // 5. doorways list matches door + glassDoor openings
  const doorCount = plan.walls.flatMap((w) => w.openings).filter((o) => o.type === "door" || o.type === "glassDoor").length;
  expect(plan.doorways.length).toBe(doorCount);
  // 6. exactly one entrance door
  const entrances = plan.walls.flatMap((w) => w.openings).filter((o) => o.entrance);
  expect(entrances.length).toBe(1);
  expect(entrances[0].type).toBe("door");
  expect(entrances[0].leaf).toBe(true);
}

describe("solveFloorPlan", () => {
  it("plans the Vermont mini-house: main + bedroom + bath + utility + deck", () => {
    const analysis = analyzeListing(listing);
    const plan = solveFloorPlan(analysis.rooms);
    checkPlanInvariants(plan);

    const byId = Object.fromEntries(plan.rooms.map((r) => [r.id, r]));
    expect(byId["outdoor-1"].enclosed).toBe(false);
    expect(byId["main"].enclosed).toBe(true);

    // bedroom sits next to the main room, bathroom next to the bedroom, utility next to the bathroom
    const doorPairs = plan.walls
      .flatMap((w) => w.openings)
      .filter((o) => o.type === "door" && !o.entrance)
      .map((o) => [...o.connects].sort().join("|"));
    expect(doorPairs).toEqual(expect.arrayContaining(["bedroom-1|main", "bathroom-1|bedroom-1"]));
    expect(doorPairs.some((p) => p.includes("utility-1"))).toBe(true);

    // main room gets a wide sliding glass door onto the deck
    const glass = plan.walls.flatMap((w) => w.openings).filter((o) => o.type === "glassDoor");
    expect(glass.length).toBe(1);
    expect(glass[0].connects.sort()).toEqual(["main", "outdoor-1"]);
    expect(glass[0].width).toBeGreaterThanOrEqual(1.6);

    // the entrance is not on the kitchen wall (north wall of the main room)
    const entrance = plan.walls.flatMap((w) => w.openings).find((o) => o.entrance)!;
    const entranceWall = plan.walls.find((w) => w.openings.includes(entrance))!;
    const main = byId["main"];
    const onNorthKitchenWall =
      Math.abs(entranceWall.z1 - main.z) < 1e-6 && Math.abs(entranceWall.z2 - main.z) < 1e-6;
    expect(onNorthKitchenWall).toBe(false);

    // doors swing clear: interior doors open flat-ish, the entrance leaf starts closed
    const interiorDoors = plan.walls.flatMap((w) => w.openings).filter((o) => o.type === "door" && !o.entrance);
    for (const d of interiorDoors) {
      expect(d.openAngle).toBeGreaterThanOrEqual(90);
      expect(d.leaf).toBe(true);
    }
  });

  it("is deterministic", () => {
    const a = solveFloorPlan(analyzeListing(listing).rooms);
    const b = solveFloorPlan(analyzeListing(listing).rooms);
    expect(a).toEqual(b);
  });

  it("handles a larger non-open-plan home with two bedrooms", () => {
    const hints: RoomHint[] = [
      { id: "living", type: "living", name: "Living room", w: 4.8, d: 4.0, features: ["living"], floor: "wood", description: "" },
      { id: "kitchen", type: "kitchen", name: "Kitchen", w: 3.4, d: 3.0, adjacentTo: "living", preferSide: "E", features: ["kitchen"], floor: "wood", description: "" },
      { id: "dining", type: "dining", name: "Dining area", w: 3.0, d: 3.0, adjacentTo: "kitchen", preferSide: "S", features: ["dining"], floor: "wood", description: "" },
      { id: "bedroom-1", type: "bedroom", name: "Bedroom", w: 3.5, d: 3.2, adjacentTo: "living", preferSide: "E", features: ["sleeping"], floor: "wood", description: "" },
      { id: "bedroom-2", type: "bedroom", name: "Bedroom 2", w: 3.2, d: 3.0, adjacentTo: "bedroom-1", preferSide: "S", features: ["sleeping"], floor: "wood", description: "" },
      { id: "bathroom-1", type: "bathroom", name: "Bathroom", w: 2.5, d: 2.2, adjacentTo: "bedroom-1", preferSide: "S", features: ["bathroom"], floor: "tile", description: "" },
      { id: "outdoor-1", type: "outdoor", name: "Backyard", w: 6.2, d: 3.6, adjacentTo: "living", preferSide: "S", outdoor: true, features: ["outdoor"], floor: "outdoor", description: "" },
    ];
    const plan = solveFloorPlan(hints);
    checkPlanInvariants(plan);
    expect(plan.rooms.length).toBe(7);
  });

  it("recenters the plan around the origin", () => {
    const plan = solveFloorPlan(analyzeListing(listing).rooms);
    expect(plan.bounds.minX + plan.bounds.maxX).toBeCloseTo(0, 6);
    expect(plan.bounds.minZ + plan.bounds.maxZ).toBeCloseTo(0, 6);
  });
});
