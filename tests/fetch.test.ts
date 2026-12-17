import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "bun:test";
import {
  extractDeferredState,
  fetchListing,
  FetchError,
  findPdp,
  normalizeListing,
  validateListingUrl,
} from "../src/pipeline/fetch";
import { ListingSchema, type Listing } from "../src/shared/schema";

const FIXTURE_DIR = path.resolve(process.cwd(), "fixtures/airbnb-35160747");
const deferred = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "deferred-state.json"), "utf8"));
const fixtureListing = ListingSchema.parse(
  JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, "listing.json"), "utf8"))
);

describe("fetch / parse", () => {
  it("validates and canonicalizes Airbnb listing URLs", () => {
    expect(validateListingUrl("https://www.airbnb.com/rooms/35160747?check_in=2026-01-01")).toBe(
      "https://www.airbnb.com/rooms/35160747?locale=en"
    );
    expect(() => validateListingUrl("https://example.com/rooms/123")).toThrow(FetchError);
    expect(() => validateListingUrl("https://www.airbnb.com/users/show/1")).toThrow(FetchError);
    expect(() => validateListingUrl("not a url")).toThrow(FetchError);
  });

  it("extracts the embedded deferred state from page HTML", () => {
    const html = `<html><body><script id="data-deferred-state-0" type="application/json">{"niobeClientData":[]}</script></body></html>`;
    expect(extractDeferredState(html)).toEqual({ niobeClientData: [] });
    expect(() => extractDeferredState("<html></html>")).toThrow(FetchError);
  });

  it("normalizes the real listing payload into our Listing schema", () => {
    const { pdp, node } = findPdp(deferred);
    const listing = normalizeListing(pdp, node, "https://www.airbnb.com/rooms/35160747?locale=en");

    expect(listing.id).toBe("35160747");
    expect(listing.title).toBe("Cozy Vermont mini-house");
    expect(listing.location.name).toBe("Pownal");
    expect(listing.location.fullName).toContain("Vermont");
    expect(listing.location.lat).toBeCloseTo(42.78852, 4);
    expect(listing.guests).toBe(2);
    expect(listing.bedrooms).toBe(1);
    expect(listing.beds).toBe(1);
    expect(listing.baths).toBe(1);
    expect(listing.rating?.average).toBeCloseTo(4.98, 2);
    expect(listing.rating?.count).toBe(317);
    expect(listing.propertyType).toBe("Entire home");
    expect(listing.photos.length).toBeGreaterThanOrEqual(30);
    expect(listing.photos[0].url).toMatch(/^https:\/\/a0\.muscache\.com\//);
    expect(listing.photos.some((p) => p.tags.includes("Kitchen"))).toBe(true);
    expect(listing.photos.some((p) => p.tags.includes("Bedroom"))).toBe(true);
    expect(listing.photos.some((p) => p.tags.includes("Backyard"))).toBe(true);

    const titles = listing.amenities.map((a) => a.title);
    expect(titles).toEqual(expect.arrayContaining(["Wifi", "Kitchen", "Fire pit", "Washer", "Dryer", "Smart lock"]));
    // "Not included" amenities are marked unavailable
    expect(listing.amenities.find((a) => a.title === "TV")?.available).toBe(false);

    expect(listing.description.long).toContain("Owl Hill House");
    expect(listing.description.long).not.toContain("<b>");
    expect(listing.description.long).not.toContain("<br");
    expect(listing.sleeping).toEqual([
      expect.objectContaining({ room: "Bedroom", beds: ["1 queen bed"] }),
    ]);
    expect(listing.highlights.length).toBeGreaterThan(2);
    expect(listing.highlights.some((h) => /sculptural/i.test(`${h.title} ${h.body}`))).toBe(true);
    expect(listing.host).toMatchObject({ name: "Mark", superhost: true });

    // normalized output matches the checked-in fixture snapshot
    expect(listing).toEqual(fixtureListing);
  });

  it("surfaces a helpful error when the page has no listing state", () => {
    expect(() => findPdp({ niobeClientData: [[{}, { data: {} }]] })).toThrow(FetchError);
  });
});

describe("network fetch (opt-in)", () => {
  const runLive = process.env.LIVE_AIRBNB_TEST === "1";
  it("fetches https://www.airbnb.com/rooms/35160747 live (opt-in: LIVE_AIRBNB_TEST=1)", async () => {
    if (!runLive) return;
    const res = await fetchListing("https://www.airbnb.com/rooms/35160747");
    const listing: Listing = res.listing;
    expect(listing.id).toBe("35160747");
    expect(listing.title.length).toBeGreaterThan(0);
    expect(listing.photos.length).toBeGreaterThan(0);
    expect(listing.amenities.length).toBeGreaterThan(0);
  }, 30_000);
});
