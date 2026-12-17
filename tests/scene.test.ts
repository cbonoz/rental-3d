import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ListingSchema, SceneSpecSchema } from "../src/shared/schema.ts";
import { analyzeListing } from "../src/pipeline/analyze.ts";
import { buildSceneSpec, slugify } from "../src/pipeline/scene.ts";
import { collectPhotoUrls, localizePhotos } from "../src/pipeline/emit.ts";

const FIXTURE_DIR = path.resolve(process.cwd(), "fixtures/airbnb-35160747");
const listing = ListingSchema.parse(
  JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "listing.json"), "utf8"))
);
const analysis = analyzeListing(listing);
const spec = buildSceneSpec(listing, analysis);

describe("buildSceneSpec", () => {
  it("produces a schema-valid scene with listing metadata", () => {
    expect(() => SceneSpecSchema.parse(spec)).not.toThrow();
    expect(spec.version).toBe(1);
    expect(spec.id).toBe("35160747");
    expect(spec.slug).toBe("35160747-cozy-vermont-mini-house");
    expect(spec.title).toBe("Cozy Vermont mini-house");
    expect(spec.subtitle).toBe("Entire home in Pownal, Vermont, United States");
    expect(spec.summary).toContain("Clark Art Institute");
    expect(spec.location).toContain("Vermont");
    const stats = Object.fromEntries(spec.stats.map((s) => [s.label, s.value]));
    expect(stats).toMatchObject({
      Guests: "2",
      Bedrooms: "1",
      Beds: "1",
      Baths: "1",
      Rating: "4.98 ★ (317)",
    });
    expect(stats.Interior).toBe("~570 ft²");
    expect(stats.Host).toBe("Superhost · Mark");
    expect(spec.links.airbnb).toBe("https://www.airbnb.com/rooms/35160747");
    expect(spec.highlights.length).toBeGreaterThan(0);
  });

  it("furnishes every room with fitting props", () => {
    const kinds = new Set(spec.props.map((p) => p.kind));
    for (const k of [
      "kitchenRun",
      "fridge",
      "coffeeMaker",
      "diningTable",
      "diningChair",
      "sofa",
      "armchair",
      "coffeeTable",
      "rug",
      "floorLamp",
      "plant",
      "bookshelf",
      "desk",
      "deskChair",
      "laptop",
      "bed",
      "nightstand",
      "tableLamp",
      "wardrobe",
      "shower",
      "vanity",
      "toilet",
      "washer",
      "dryer",
      "shelf",
      "firePit",
      "outdoorChair",
      "acUnit",
      "keypad",
      "car",
      "tree",
      "stone",
      "photoFrame",
    ]) {
      expect(kinds.has(k), `missing prop kind ${k}`).toBe(true);
    }
    // washer and dryer spin effect target the washer
    const washer = spec.props.find((p) => p.kind === "washer")!;
    const laundry = spec.hotspots.find((h) => h.id === "laundry")!;
    expect(laundry.effect.type).toBe("spin");
    expect(Math.hypot(laundry.effect.position![0] - washer.x, laundry.effect.position![2] - washer.z)).toBeLessThan(0.3);
    // trees keep clear of the rooms and the south-east camera side
    for (const tree of spec.props.filter((p) => p.kind === "tree")) {
      const inRoom = spec.rooms.some(
        (r) => tree.x > r.x - 0.8 && tree.x < r.x + r.w + 0.8 && tree.z > r.z - 0.8 && tree.z < r.z + r.d + 0.8
      );
      expect(inRoom, `tree ${tree.id} too close to a room`).toBe(false);
      const deg = ((Math.atan2(tree.z, tree.x) * 180) / Math.PI + 360) % 360;
      expect(deg > 14 && deg < 126, `tree ${tree.id} blocks the overview camera`).toBe(false);
    }
  });

  it("creates clickable hotspots with anchors, effects, photos and cameras", () => {
    expect(spec.hotspots.map((h) => h.id)).toEqual([
      "kitchen",
      "sleeping",
      "bathroom",
      "laundry",
      "wifi",
      "climate",
      "lock",
      "sculptural",
      "fire-pit",
      "backyard",
      "parking",
    ]);
    const expectedEffects: Record<string, string> = {
      kitchen: "steam",
      sleeping: "glow",
      bathroom: "water",
      laundry: "spin",
      wifi: "rings",
      climate: "air",
      lock: "door",
      sculptural: "shimmer",
      "fire-pit": "fire",
      backyard: "leaves",
      parking: "ping",
    };
    for (const h of spec.hotspots) expect(h.effect.type).not.toBe("none");
    for (const h of spec.hotspots) {
      expect(h.effect.type).toBe(expectedEffects[h.id]);
      expect(h.description.length).toBeGreaterThan(20);
      expect(h.label.length).toBeGreaterThan(2);
      expect(h.position.every(Number.isFinite)).toBe(true);
      expect(h.camera.position.every(Number.isFinite)).toBe(true);
      expect(h.camera.target.every(Number.isFinite)).toBe(true);
      // camera is not sitting on top of its target
      const d = Math.hypot(
        h.camera.position[0] - h.camera.target[0],
        h.camera.position[2] - h.camera.target[2]
      );
      expect(d).toBeGreaterThan(0.3);
      // anchor sits inside (or on the wall of) its room; "parking" points at the car in the yard
      const room = spec.rooms.find((r) => r.id === h.roomId)!;
      if (h.id === "parking") {
        expect(h.position[0]).toBeGreaterThan(spec.bounds.minX - 4);
        expect(h.position[0]).toBeLessThan(spec.bounds.maxX + 4);
        expect(h.position[2]).toBeGreaterThan(spec.bounds.minZ - 4);
        expect(h.position[2]).toBeLessThan(spec.bounds.maxZ + 4);
      } else {
        expect(h.position[0]).toBeGreaterThan(room.x - 0.75);
        expect(h.position[0]).toBeLessThan(room.x + room.w + 0.75);
        expect(h.position[2]).toBeGreaterThan(room.z - 0.75);
        expect(h.position[2]).toBeLessThan(room.z + room.d + 0.75);
      }
      expect(h.position[1]).toBeGreaterThan(0);
      expect(h.position[1]).toBeLessThan(room.height + 0.6);
    }
    // photos attached where the listing has matching photography
    for (const id of ["kitchen", "sleeping", "bathroom", "wifi", "lock", "sculptural", "fire-pit", "backyard", "parking"]) {
      expect(spec.hotspots.find((h) => h.id === id)?.photo, id).toMatch(/^https:\/\//);
    }
    // copy is clean (no duplicated phrases / heading fragments)
    const lock = spec.hotspots.find((h) => h.id === "lock")!;
    expect(lock.description).toContain("digital keypad lock");
    expect(lock.description).not.toMatch(/^Guest access/);
    const fire = spec.hotspots.find((h) => h.id === "fire-pit")!;
    expect(fire.description.toLowerCase().match(/fire pit/g)?.length).toBe(1);
    const wifi = spec.hotspots.find((h) => h.id === "wifi")!;
    expect(wifi.description).toBe("There is high-speed Wi-Fi.");
    const bed = spec.hotspots.find((h) => h.id === "sleeping")!;
    expect(bed.description).toContain("1 queen bed");
    expect(bed.description).toContain("Essentials, Hangers.");
  });

  it("derives cameras that are positioned sensibly", () => {
    const { overview, intro, rooms, walkSpawns } = spec.cameras;
    expect(overview.position[1]).toBeGreaterThan(4);
    expect(overview.position[2]).toBeGreaterThan(overview.target[2]);
    expect(intro.position[1]).toBeGreaterThan(overview.position[1]);
    for (const room of spec.rooms) {
      const pose = rooms[room.id];
      expect(pose, `missing room camera for ${room.id}`).toBeTruthy();
      expect(pose.position[1]).toBeGreaterThan(3);
      // camera sits on the south side looking back at the room
      expect(pose.position[2]).toBeGreaterThan(room.z + room.d);
      const spawn = walkSpawns[room.id];
      expect(spawn, `missing walk spawn for ${room.id}`).toBeTruthy();
      expect(spawn.position[1]).toBe(1.55);
      expect(spawn.position[0]).toBeGreaterThan(room.x);
      expect(spawn.position[0]).toBeLessThan(room.x + room.w);
      expect(spawn.position[2]).toBeGreaterThan(room.z);
      expect(spawn.position[2]).toBeLessThan(room.z + room.d);
    }
    // the outdoor spawn stands on the deck facing the fire pit
    const pit = spec.props.find((p) => p.kind === "firePit")!;
    const outdoorSpawn = walkSpawns["outdoor-1"];
    const fx = -Math.sin(outdoorSpawn.yaw);
    const fz = -Math.cos(outdoorSpawn.yaw);
    const toPitX = pit.x - outdoorSpawn.position[0];
    const toPitZ = pit.z - outdoorSpawn.position[2];
    const len = Math.hypot(toPitX, toPitZ);
    expect((fx * toPitX + fz * toPitZ) / len).toBeGreaterThan(0.85);
  });

  it("builds a guided tour through overview, every room and the featured hotspots", () => {
    expect(spec.tour[0].pose).toEqual(spec.cameras.overview);
    for (const room of spec.rooms) {
      expect(spec.tour.some((t) => t.roomId === room.id)).toBe(true);
    }
    for (const id of ["kitchen", "sleeping", "bathroom", "sculptural", "fire-pit"]) {
      expect(spec.tour.some((t) => t.hotspotId === id)).toBe(true);
    }
    expect(spec.tour.length).toBe(1 + spec.rooms.length + 5);
    for (const step of spec.tour) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.caption.length).toBeGreaterThan(0);
      expect(step.caption.length).toBeLessThanOrEqual(175);
    }
  });

  it("exposes doorways for walk-mode collision", () => {
    expect(spec.doorways.length).toBeGreaterThanOrEqual(5);
    const entrance = spec.walls.flatMap((w) => w.openings).find((o) => o.entrance);
    expect(entrance).toBeTruthy();
    expect(entrance!.type).toBe("door");
  });
});

describe("photo localization + emit helpers", () => {
  it("collects unique remote photo urls", () => {
    const urls = collectPhotoUrls(spec);
    expect(urls.length).toBeGreaterThanOrEqual(10);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.every((u) => u.startsWith("https://"))).toBe(true);
  });

  it("rewrites remote URLs to local files and records the manifest", () => {
    const urls = collectPhotoUrls(spec);
    const mapping = new Map(urls.map((u, i) => [u, `photos/photo-${String(i + 1).padStart(2, "0")}.jpg`]));
    const localized = localizePhotos(spec, mapping);
    expect(() => SceneSpecSchema.parse(localized)).not.toThrow();
    expect(localized.photos.length).toBe(urls.length);
    for (const p of localized.photos) {
      expect(p.file).toMatch(/^photos\/photo-\d+\.jpg$/);
      expect(p.alt.length).toBeGreaterThan(0);
    }
    for (const room of localized.rooms) {
      if (room.photo) expect(room.photo).toMatch(/^photos\//);
    }
    for (const h of localized.hotspots) {
      if (h.photo) expect(h.photo).toMatch(/^photos\//);
    }
    for (const p of localized.props.filter((p) => p.kind === "photoFrame")) {
      expect(p.photo).toMatch(/^photos\//);
    }
    // original spec is untouched
    expect(spec.rooms.find((r) => r.id === "main")?.photo).toMatch(/^https:\/\//);
  });

  it("slugifies titles", () => {
    expect(slugify("Cozy Vermont mini-house")).toBe("cozy-vermont-mini-house");
    expect(slugify("  ¡Casa  del  Sol!  ")).toBe("casa-del-sol");
  });
});
