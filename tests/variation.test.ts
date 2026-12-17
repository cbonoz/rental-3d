import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "bun:test";
import { ListingSchema, SceneSpecSchema } from "../src/shared/schema";
import { analyzeListing, hashString, bedKindOf } from "../src/pipeline/analyze";
import { buildSceneSpec } from "../src/pipeline/scene";
import {
  extractExteriorColors,
  paletteOverrideFromImage,
  pickExteriorPhotoUrl,
  shiftHexLightness,
} from "../src/pipeline/imagePalette";

const FIXTURES = path.resolve(process.cwd(), "fixtures");
const load = (dir: string) =>
  ListingSchema.parse(JSON.parse(fs.readFileSync(path.join(FIXTURES, dir, "listing.json"), "utf8")));

const vermont = load("airbnb-35160747");
const apple = load("airbnb-709393994132408971");
const vermontAnalysis = analyzeListing(vermont);
const appleAnalysis = analyzeListing(apple);
const vermontSpec = buildSceneSpec(vermont, vermontAnalysis);
const appleSpec = buildSceneSpec(apple, appleAnalysis);

describe("listing-driven scene differences (Vermont mini-house vs Little Apple Cabin)", () => {
  it("reads the cabin's own facts: area, dimensions, loft, beds, wood stove, deck, TV, wifi", () => {
    expect(appleAnalysis.style).toBe("cabin");
    expect(vermontAnalysis.style).toBe("plaster");

    // Apple: 16' x 24' cabin, 512 sq ft total (384 main + 128 loft)
    expect(appleAnalysis.dims).toEqual({ w: 24, d: 16 });
    expect(appleAnalysis.sqft).toBe(512);
    // Vermont keeps its 570 sq ft and has no stated dimensions
    expect(vermontAnalysis.sqft).toBe(570);
    expect(vermontAnalysis.dims).toBeNull();

    // beds: Apple has a king on the main level and a queen in the loft; Vermont has one queen
    expect(appleAnalysis.beds["bedroom-1"]).toMatchObject({ kind: "king", label: "King bed" });
    expect(appleAnalysis.beds["bedroom-2"]).toMatchObject({ kind: "queen", label: "Queen bed" });
    expect(vermontAnalysis.beds["bedroom-1"]?.kind).toBe("queen");
    expect(vermontAnalysis.beds["bedroom-2"]).toBeUndefined();

    const flags = appleAnalysis.flags;
    expect(flags.hasLoft).toBe(true);
    expect(flags.hasFireplace).toBe(true);
    expect(appleAnalysis.fireplaceKind).toBe("woodStove");
    expect(flags.hasUtilityRoom).toBe(true); // discovered from the Laundry_room photo tag
    expect(flags.hasTv).toBe(true);
    expect(flags.hasWifi).toBe(true);
    expect(flags.outdoorDining).toBe(true);
    expect(flags.bbqGrill).toBe(true);
    expect(flags.telescope).toBe(true);
    expect(flags.wrapDeck).toBe(true);
    // Vermont flags stay as before
    expect(vermontFlags()).toEqual({
      hasFireplace: false,
      hasTv: false,
      hasLoft: false,
      outdoorDining: false,
      bbqGrill: false,
      telescope: false,
      wrapDeck: false,
      hasUtilityRoom: true,
    });
  });

  it("builds different room programs and footprints for the two listings", () => {
    expect(vermontSpec.rooms.map((r) => r.id)).toEqual(["main", "bedroom-1", "bathroom-1", "utility-1", "outdoor-1"]);
    expect(appleRoomIds()).toEqual([
      "main",
      "bedroom-1",
      "bedroom-2",
      "bathroom-1",
      "utility-1",
      "outdoor-1",
    ]);
    expect(appleSpec.rooms.find((r) => r.id === "bedroom-2")?.name).toBe("Loft · Queen bed");
    expect(appleSpec.rooms.find((r) => r.id === "bedroom-2")?.features).toContain("loft");

    // Main room proportions follow the stated 16' x 24' footprint (aspect ~1.5)
    const appleMain = appleSpec.rooms.find((r) => r.id === "main")!;
    expect(appleMain.w / appleMain.d).toBeGreaterThan(1.35);
    expect(appleMain.w / appleMain.d).toBeLessThan(1.65);

    // The deck keeps its wrap-around footprint + features
    const appleDeck = appleSpec.rooms.find((r) => r.type === "outdoor")!;
    expect(appleDeck.name).toBe("Wrap-around cedar deck");
    expect(appleDeck.w).toBe(7.4);
    expect(appleDeck.d).toBe(4.2);
    expect(appleDeck.features).toEqual(expect.arrayContaining(["firepit", "wrapdeck", "outdoordining", "bbq", "telescope"]));

    // Seeded layout: same room types, different relative positions
    const rel = (spec: typeof vermontSpec, id: string) => {
      const main = spec.rooms.find((r) => r.id === "main")!;
      const rm = spec.rooms.find((r) => r.id === id)!;
      return { dx: Math.round(rm.x - main.x), dz: Math.round(rm.z - main.z) };
    };
    expect(rel(vermontSpec, "bedroom-1")).not.toEqual(rel(appleSpec, "bedroom-1"));
    expect(rel(vermontSpec, "outdoor-1")).not.toEqual(rel(appleSpec, "outdoor-1"));
    expect(vermontSpec.walls.length).not.toBe(appleSpec.walls.length);
    expect(vermontAnalysis.layoutSeed).not.toBe(appleAnalysis.layoutSeed);
    // Both are still valid, non-overlapping plans with the same invariants
    expect(() => SceneSpecSchema.parse(appleSpec)).not.toThrow();
    expect(() => SceneSpecSchema.parse(vermontSpec)).not.toThrow();
  });

  it("furnishes the cabin from its amenities and description", () => {
    const kinds = (spec: typeof appleSpec) =>
      spec.props.reduce<Record<string, number>>((m, p) => {
        m[p.kind] = (m[p.kind] ?? 0) + 1;
        return m;
      }, {});
    const appleKinds = kinds(appleSpec);
    const vermontKinds = kinds(vermontSpec);

    // Wood-burning stove replaces the generic fireplace; TV, grill, telescope and
    // outdoor dining appear only for Apple.
    expect(appleKinds.woodStove).toBe(1);
    expect(appleKinds.fireplace ?? 0).toBe(0);
    expect(vermontKinds.woodStove ?? 0).toBe(0);
    expect(appleKinds.tv).toBe(1);
    expect(vermontKinds.tv ?? 0).toBe(0);
    expect(appleKinds.grill).toBe(1);
    expect(appleKinds.telescope).toBe(1);
    expect(appleKinds.diningTable).toBe(2); // indoor + cedar-deck dining table
    expect(appleKinds.outdoorChair).toBeGreaterThanOrEqual(5); // fire pit + outdoor dining chairs
    // Two beds in the cabin (king + loft queen) vs one in Vermont
    const appleBeds = appleSpec.props.filter((p) => p.kind === "bed");
    expect(appleBeds.map((b) => b.variant).sort()).toEqual(["king", "queen"]);
    expect(appleSpec.props.filter((p) => p.kind === "bed" && p.roomId === "bedroom-1")[0].variant).toBe("king");
    // no wardrobe in the tiny cabin bedroom, but bathroom + laundry are complete
    expect(appleKinds.wardrobe ?? 0).toBe(0);
    expect(appleKinds.shower).toBe(1);
    expect(appleKinds.vanity).toBe(1);
    expect(appleKinds.toilet).toBe(1);
    expect(appleKinds.washer).toBe(1);
    expect(appleKinds.dryer).toBe(1);
    // cabin has table lamps in both bedrooms (bedside + loft)
    expect(appleKinds.tableLamp).toBe(2);
    expect(vermontKinds.diningTable).toBe(1);
    expect(vermontKinds.tableLamp).toBe(1);
    expect(vermontKinds.wardrobe).toBe(1);

    // every prop stays inside its room (except items that live outside/attached)
    for (const p of appleSpec.props) {
      if (["tree", "car", "stone", "tv", "acUnit", "keypad", "photoFrame"].includes(p.kind)) continue;
      const room = appleSpec.rooms.find((r) => r.id === p.roomId);
      if (!room) continue;
      expect(p.x, `${p.id} x in ${room.id}`).toBeGreaterThanOrEqual(room.x - 0.35);
      expect(p.x, `${p.id} x in ${room.id}`).toBeLessThanOrEqual(room.x + room.w + 0.35);
      expect(p.z, `${p.id} z in ${room.id}`).toBeGreaterThanOrEqual(room.z - 0.35);
      expect(p.z, `${p.id} z in ${room.id}`).toBeLessThanOrEqual(room.z + room.d + 0.35);
    }
  });

  it("exposes the new features as hotspots with clean copy", () => {
    expect(appleSpec.hotspots.map((h) => h.id)).toEqual([
      "kitchen",
      "sleeping",
      "loft",
      "bathroom",
      "laundry",
      "wifi",
      "tv",
      "climate",
      "lock",
      "fire-pit",
      "backyard",
      "fireplace",
      "parking",
    ]);
    const byId = Object.fromEntries(appleSpec.hotspots.map((h) => [h.id, h]));
    expect(byId.sleeping.label).toBe("King bed");
    expect(byId.loft.label).toBe("Loft · Queen bed");
    expect(byId.loft.description).toContain("Queen bed in the loft.");
    expect(byId.loft.description).not.toContain("sq.");
    expect(byId.wifi.label).toBe("Fast Wi-Fi – 106 Mbps");
    expect(byId.tv.label).toBe("Smart TV & streaming");
    expect(byId.tv.effect.type).toBe("screen");
    expect(byId.tv.description).toContain("32 inch HDTV");
    expect(byId.bathroom.description).not.toMatch(/kettle/i);
    expect(byId.bathroom.description).toContain("Body soap");
    expect(byId.fireplace.label).toBe("Wood-burning stove");
    expect(byId.fireplace.description.toLowerCase()).toContain("wood-burning");
    expect(byId.laundry.photo).toBeTruthy();
    expect(byId.fireplace.featured).toBe(true);
    // tour now covers 6 rooms + 5 featured details
    const titles = appleSpec.tour.map((t) => t.title);
    expect(titles).toEqual(expect.arrayContaining(["Loft · Queen bed", "Wrap-around cedar deck", "🔥 Wood-burning stove"]));
    expect(appleSpec.tour.length).toBe(1 + 6 + 5);
    expect(vermontSpec.hotspots.map((h) => h.id)).not.toContain("loft");
    expect(vermontSpec.hotspots.map((h) => h.id)).not.toContain("fireplace");
    expect(vermontSpec.hotspots.map((h) => h.id)).not.toContain("tv");
  });

  it("marks interior/exterior wall faces so styles can render differently", () => {
    expect(appleSpec.walls.every((w) => typeof w.sideAEnclosed === "boolean" && typeof w.sideBEnclosed === "boolean")).toBe(true);
    const extWalls = appleSpec.walls.filter((w) => w.exterior);
    expect(extWalls.length).toBeGreaterThan(0);
    expect(extWalls.every((w) => w.sideAEnclosed !== w.sideBEnclosed)).toBe(true);
    const intWalls = appleSpec.walls.filter((w) => !w.exterior);
    expect(intWalls.length).toBeGreaterThanOrEqual(3);
    expect(intWalls.every((w) => w.sideAEnclosed && w.sideBEnclosed)).toBe(true);
    // heuristics already pick a wood style for the cabin; Vermont stays plaster
    expect(appleSpec.palette.wallStyle).toBe("wood");
    expect(appleSpec.palette.exteriorWall).toBeTruthy();
    expect(appleSpec.palette.exteriorTrim).toBeTruthy();
    expect(vermontSpec.palette.wallStyle).toBeUndefined();
  });
});

describe("photo-sampled exterior colour", () => {
  const photo = fs.readFileSync(path.join(FIXTURES, "airbnb-709393994132408971", "exterior.jpg"));

  it("samples the navy board siding from the cabin's real exterior photo", () => {
    const info = extractExteriorColors(photo);
    expect(info).not.toBeNull();
    expect(info!.exteriorShare).toBeGreaterThanOrEqual(0.01);
    expect(info!.exteriorDominant).toMatch(/^#[0-9a-f]{6}$/);
    // navy: clearly blue-dominant
    const n = parseInt(info!.exteriorDominant!.slice(1), 16);
    const r = (n >> 16) & 255;
    const b = n & 255;
    expect(b).toBeGreaterThan(r + 20);
    const override = paletteOverrideFromImage("cabin", info);
    expect(override.exteriorWall).toBe(info!.exteriorDominant);
    expect(override.exteriorTrim).toMatch(/^#[0-9a-f]{6}$/);
    // non-cabin styles keep their heuristic palette
    expect(paletteOverrideFromImage("plaster", info)).toEqual({});
    // the override flows into the scene spec palette
    const spec = buildSceneSpec(apple, appleAnalysis, { paletteOverride: override });
    expect(spec.palette.exteriorWall).toBe(override.exteriorWall);
    expect(spec.palette.wallStyle).toBe("wood");
  });

  it("handles unusable input gracefully", () => {
    expect(extractExteriorColors(Buffer.from("not a jpeg"))).toBeNull();
    expect(paletteOverrideFromImage("cabin", null)).toEqual({});
    expect(shiftHexLightness("#4b5c7c", -0.1)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("picks the listing's landscape exterior photo", () => {
    expect(pickExteriorPhotoUrl(apple)).toBe(
      "https://a0.muscache.com/im/pictures/ae521ed0-9feb-4869-833d-5d9f615e89a6.jpg"
    );
  });
});

describe("helpers", () => {
  it("hashes stably and parses beds", () => {
    expect(hashString("abc")).toBe(hashString("abc"));
    expect(hashString("abc")).not.toBe(hashString("abd"));
    expect(bedKindOf("1 king bed")).toBe("king");
    expect(bedKindOf("1 queen bed")).toBe("queen");
    expect(bedKindOf("1 double bed")).toBe("full");
    expect(bedKindOf("1 couch")).toBe("sofa");
  });
});

/* tiny indirection helpers so the assertions above read clearly */
function vermontFlags() {
  const f = vermontAnalysis.flags;
  return {
    hasFireplace: f.hasFireplace,
    hasTv: f.hasTv,
    hasLoft: f.hasLoft,
    outdoorDining: f.outdoorDining,
    bbqGrill: f.bbqGrill,
    telescope: f.telescope,
    wrapDeck: f.wrapDeck,
    hasUtilityRoom: f.hasUtilityRoom,
  };
}
function appleRoomIds() {
  return appleSpec.rooms.map((r) => r.id);
}
