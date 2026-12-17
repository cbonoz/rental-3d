import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ListingSchema } from "../src/shared/schema.ts";
import { analyzeListing, sentencesOf } from "../src/pipeline/analyze.ts";

const FIXTURE_DIR = path.resolve(process.cwd(), "fixtures/airbnb-35160747");
const listing = ListingSchema.parse(
  JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "listing.json"), "utf8"))
);

describe("analyzeListing (heuristic, no API keys)", () => {
  const analysis = analyzeListing(listing);

  it("detects the listing's structure and key features", () => {
    expect(analysis.sqft).toBe(570);
    expect(analysis.flags.openPlan).toBe(true);
    expect(analysis.flags.hasKitchen).toBe(true);
    expect(analysis.flags.hasOutdoor).toBe(true);
    expect(analysis.flags.firePit).toBe(true);
    expect(analysis.flags.hasUtilityRoom).toBe(true);
    expect(analysis.flags.hasWasher).toBe(true);
    expect(analysis.flags.hasDryer).toBe(true);
    expect(analysis.flags.hasWifi).toBe(true);
    expect(analysis.flags.hasAc).toBe(true);
    expect(analysis.flags.hasLock).toBe(true);
    expect(analysis.flags.hasParking).toBe(true);
    expect(analysis.flags.hasDesk).toBe(true);
    expect(analysis.flags.hasSculptural).toBe(true);
  });

  it("builds a single-floor space program matching the description", () => {
    const rooms = analysis.rooms;
    expect(rooms.map((r) => r.id)).toEqual([
      "main",
      "bedroom-1",
      "bathroom-1",
      "utility-1",
      "outdoor-1",
    ]);
    const byId = Object.fromEntries(rooms.map((r) => [r.id, r]));
    expect(byId["main"].type).toBe("main");
    expect(byId["main"].features).toEqual(expect.arrayContaining(["living", "kitchen", "dining"]));
    // 570 ft² interior; the room dimensions are scaled to roughly match it
    const interiorM2 = rooms
      .filter((r) => !r.outdoor)
      .reduce((sum, r) => sum + r.w * r.d, 0);
    expect(interiorM2).toBeGreaterThan(40);
    expect(interiorM2).toBeLessThan(52);
    // queen bed label is derived from the sleeping arrangement
    expect(byId["bedroom-1"].name).toContain("Queen bed");
    expect(byId["bedroom-1"].description).toContain("1 queen bed");
    expect(byId["utility-1"].floor).toBe("tile");
    expect(byId["outdoor-1"].outdoor).toBe(true);
    // adjacency hints form a connected plan
    expect(byId["bedroom-1"].adjacentTo).toBe("main");
    expect(byId["bathroom-1"].adjacentTo).toBe("bedroom-1");
    expect(byId["utility-1"].adjacentTo).toBe("bathroom-1");
    expect(byId["outdoor-1"].adjacentTo).toBe("main");
  });

  it("picks the key features with rooms and photos", () => {
    expect(analysis.features.map((f) => f.id)).toEqual([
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
    const featured = analysis.features.filter((f) => f.featured).map((f) => f.id);
    expect(featured).toEqual(["kitchen", "sleeping", "bathroom", "sculptural", "fire-pit"]);

    for (const f of analysis.features) {
      if (f.photoTags.length > 0) {
        expect(analysis.photos.hotspots[f.id], `${f.id} should have a photo`).toMatch(
          /^https:\/\/a0\.muscache\.com\//
        );
      }
    }
    // the kitchen photo comes from a photo tagged "Kitchen", bedroom from "Bedroom", etc.
    const photoByUrl = new Map(listing.photos.map((p) => [p.url, p]));
    expect(photoByUrl.get(analysis.photos.hotspots.kitchen)?.tags).toContain("Kitchen");
    expect(photoByUrl.get(analysis.photos.hotspots.sleeping)?.tags).toContain("Bedroom");
    expect(photoByUrl.get(analysis.photos.hotspots["fire-pit"])?.tags).toContain("Backyard");
    expect(analysis.photos.gallery.length).toBeGreaterThanOrEqual(5);
    expect(new Set(analysis.photos.gallery).size).toBe(analysis.photos.gallery.length);
  });

  it("derives a forest-green palette for a Vermont wooded stay", () => {
    expect(analysis.palette.accent).toBe("#3d6a54");
    expect(analysis.palette.plaster).toBe("#f5f1e8");
  });

  it("splits listing text into clean sentences", () => {
    const s = sentencesOf("The space\nOwl Hill House is cozy. It has a fire pit!  Bring shoes.");
    expect(s).toEqual(["The space", "Owl Hill House is cozy.", "It has a fire pit!", "Bring shoes."]);
  });
});
