import type { Listing, Palette, Photo } from "../shared/schema.ts";
import type { RoomHint } from "./layout.ts";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export interface Flags {
  openPlan: boolean;
  hasKitchen: boolean;
  hasOutdoor: boolean;
  firePit: boolean;
  hasWasher: boolean;
  hasDryer: boolean;
  hasUtilityRoom: boolean;
  hasWifi: boolean;
  hasAc: boolean;
  hasLock: boolean;
  hasParking: boolean;
  hasDesk: boolean;
  hasSculptural: boolean;
  hasFireplace: boolean;
  hasPool: boolean;
  hasHotTub: boolean;
  hasTv: boolean;
  hasCoffee: boolean;
  hasDining: boolean;
  hasLiving: boolean;
}

/** A candidate "feature" that becomes a clickable hotspot in the scene. */
export interface KeyFeature {
  id: string;
  label: string;
  icon: string;
  category: string;
  roomId: string;
  photoTags: string[];
  photoExcludeTags?: string[];
  featured?: boolean;
}

export interface Analysis {
  sqft: number | null;
  flags: Flags;
  palette: Palette;
  rooms: RoomHint[];
  features: KeyFeature[];
  /** remote photo URLs chosen for rooms / hotspots / gallery */
  photos: {
    rooms: Record<string, string>;
    hotspots: Record<string, string>;
    gallery: string[];
  };
  /** room id -> short highlight line used in tour captions */
  tourBlurbs: Record<string, string>;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const lower = (s: string) => s.toLowerCase();

export function sentencesOf(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9"“A-Za-z])/)
    .map((s) => s.replace(/^[•\-*]\s*/, "").trim())
    .filter((s) => s.length > 2);
}

function sentence(
  sentences: string[],
  re: RegExp,
  maxLen = 230
): string | undefined {
  const hit = sentences.find((s) => re.test(s));
  if (!hit) return undefined;
  if (hit.length <= maxLen) return hit;
  const cut = hit.slice(0, maxLen);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "") + "…";
}

export function amenityTitles(listing: Listing, re: RegExp): string[] {
  return listing.amenities
    .filter((a) => a.available && re.test(a.title))
    .map((a) => a.title);
}

function choosePalette(corpus: string): Palette {
  const base: Palette = {
    skyTop: "#b9d6e8",
    skyBottom: "#f3f0e6",
    grass: "#8aa574",
    plaster: "#f5f1e8",
    woodFloor: "#bb8f62",
    deck: "#9b7d5b",
    accent: "#3f6b55",
    accentSoft: "#e2ebe1",
    ink: "#1f2a24",
    muted: "#6d766e",
  };
  if (/vermont|forest|woodland|mountain|cabin|pine|trees|foliage/.test(corpus)) {
    return {
      ...base,
      accent: "#3d6a54",
      accentSoft: "#e1ebe2",
      skyTop: "#b4d2e4",
      skyBottom: "#eef2e9",
      grass: "#86a271",
    };
  }
  if (/beach|coastal|ocean|seaside|surf/.test(corpus)) {
    return {
      ...base,
      accent: "#2f6f8f",
      accentSoft: "#e0edf2",
      skyTop: "#9fcbe4",
      skyBottom: "#eef5f6",
      grass: "#9fb38a",
    };
  }
  if (/desert|adobe|terracotta|southwest|canyon|arizona|new mexico/.test(corpus)) {
    return {
      ...base,
      accent: "#b05f3c",
      accentSoft: "#f4e4d9",
      skyTop: "#cfd9e2",
      skyBottom: "#f6e9dc",
      grass: "#b3ab7d",
      plaster: "#f3e7d7",
    };
  }
  if (/loft|industrial|brick|urban|downtown|city/.test(corpus)) {
    return {
      ...base,
      accent: "#5a5148",
      accentSoft: "#e9e4dd",
      grass: "#93a08e",
      skyTop: "#c2ced9",
      skyBottom: "#f1eee8",
    };
  }
  return base;
}

function pickPhoto(
  listing: Listing,
  include: string[],
  exclude: string[] | undefined,
  used: Set<string>,
  preferLandscape = true
): string | undefined {
  if (include.length === 0) return undefined;
  let bestUrl: string | undefined;
  let bestScore = 0;
  for (let idx = 0; idx < listing.photos.length; idx++) {
    const p: Photo = listing.photos[idx];
    if (!include.some((t) => p.tags.includes(t))) continue;
    let s = 5;
    const aspect = (p.width ?? 1) / (p.height ?? 1);
    if (preferLandscape) {
      if (aspect >= 1.2) s += 2;
      else if (aspect < 0.85) s -= 1;
    }
    for (const t of exclude ?? []) if (p.tags.includes(t)) s -= 6;
    if (used.has(p.url)) s -= 4;
    s += (listing.photos.length - idx) * 0.01;
    if (s > bestScore) {
      bestScore = s;
      bestUrl = p.url;
    }
  }
  return bestUrl;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/* ------------------------------------------------------------------ */
/* Main analyzer                                                       */
/* ------------------------------------------------------------------ */

/**
 * Heuristic, key-free analyzer. Turns listing text, amenities, photo tags and
 * highlights into a space program + feature list. Deterministic and testable.
 */
export function analyzeListing(listing: Listing): Analysis {
  const desc = listing.description.long;
  const descLower = lower(desc);
  const highlights = listing.highlights
    .map((h) => `${h.title}. ${h.body}`)
    .join(" ");
  const amenityTitlesAll = listing.amenities.map((a) => a.title).join(" | ");
  const amenityLower = lower(amenityTitlesAll);
  const tagsJoined = lower(listing.photos.flatMap((p) => p.tags).join(" "));
  const corpus = lower(
    [listing.title, desc, highlights, amenityTitlesAll, tagsJoined, listing.propertyType].join(" ")
  );
  const sentences = sentencesOf(desc);

  const basket = (s: string) => s.split(" | ").filter(Boolean);
  const hasAvailable = (re: RegExp) =>
    listing.amenities.some((a) => a.available && re.test(a.title));

  const flags: Flags = {
    openPlan:
      /main space|open[- ]plan|open[- ]concept|\bstudio\b|single room/.test(descLower) ||
      listing.photos.some((p) => p.tags.includes("Kitchen") && p.tags.includes("Living_room")),
    hasKitchen: hasAvailable(/^kitchen$|refrigerator|stove|cooking basics/i) || tagsJoined.includes("kitchen"),
    hasOutdoor:
      listing.amenities.some((a) => a.group === "Outdoor") ||
      /\b(backyard|patio|deck|garden|fire ?pit|balcony|terrace)\b/.test(corpus),
    firePit: /\bfire ?pit\b/.test(corpus),
    hasWasher: hasAvailable(/washer/i) || /\bwasher\b/.test(descLower),
    hasDryer: hasAvailable(/dryer/i) || /\bdryer\b/.test(descLower),
    hasUtilityRoom: /\butility room\b|\blaundry room\b/.test(descLower),
    hasWifi: hasAvailable(/^wifi$|wi-fi|internet/i),
    hasAc: hasAvailable(/air conditioning|\bac\b|heating/i),
    hasLock: hasAvailable(/self check-in|smart lock|lockbox|keypad/i) || /keypad|smart lock/i.test(descLower),
    hasParking: hasAvailable(/parking/i) || /free parking|driveway/i.test(corpus),
    hasDesk:
      listing.photos.some((p) => p.tags.includes("Office")) ||
      /\b(desk|workspace|office area|laptop-friendly)\b/.test(corpus),
    hasSculptural:
      /\bsculptural\b|hand-plastered|\bplaster\b|organically shaped|custom built-?in|architectural/i.test(
        `${listing.title} ${desc} ${highlights}`
      ),
    hasFireplace: /\bfireplace\b|wood stove/.test(corpus),
    hasPool: hasAvailable(/\bpool\b/i) || /\b(private pool|swimming pool)\b/.test(descLower),
    hasHotTub: hasAvailable(/hot tub|jacuzzi/i) || /\bhot tub\b/.test(descLower),
    hasTv: hasAvailable(/\btv\b|television|smart tv/i),
    hasCoffee: /coffee maker|french press|espresso/i.test(corpus),
    hasDining: tagsJoined.includes("dining_room") || /\bdining (room|area|table)\b/.test(corpus),
    hasLiving: /\bliving room\b|\bseating area\b|\bsofa\b|\bcouch\b|\blounge\b/.test(corpus),
  };

  // Floor area hint (square feet -> m²)
  const sqftMatch = desc.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:square feet|square foot|sq\.?\s*ft\.?|sqft)/i);
  const sqft = sqftMatch ? Number(sqftMatch[1].replace(/,/g, "")) : null;

  const palette = choosePalette(corpus);

  /* ---------------- rooms / space program ---------------- */
  const livingId = flags.openPlan ? "main" : "living";
  const rooms: RoomHint[] = [];
  const bedroomCount = clamp(listing.bedrooms || 1, 1, 3);
  const bathCount = clamp(Math.ceil(listing.baths || 1), 1, 2);
  const firstBedroom = "bedroom-1";
  const firstBathroom = "bathroom-1";

  const mainSentence =
    sentence(sentences, /main space|main room|open[- ]plan|open concept/i) ??
    sentence(sentences, /the space/i) ??
    sentence(sentences, new RegExp(listing.title.split(" ").slice(-1)[0], "i"), 200);
  const sleepingText = listing.sleeping
    .flatMap((s) => s.beds.map((b) => `${b}`))
    .join(", ");
  const bedLabel = /queen/i.test(sleepingText)
    ? "Queen bed"
    : /king/i.test(sleepingText)
      ? "King bed"
      : /twin/i.test(sleepingText)
        ? "Twin beds"
        : /double|full/i.test(sleepingText)
          ? "Double bed"
          : "Bedroom";
  const bedroomSentence = sentence(sentences, /sleeping nook|bedroom|queen[- ]sized bed|queen bed/i);
  const bathroomSentence = sentence(sentences, /\bbathroom\b|\bshower\b/);
  const utilitySentence = sentence(sentences, /utility room|washer\s*\/\s*dryer|washer and dryer|laundry/i);
  const outdoorSentence = sentence(
    sentences,
    /\bclearing\b|backyard|fire ?pit|\bdeck\b|\bpatio\b|\btrees\b|\byard\b/i
  );
  const kitchenSentence = sentence(sentences, /\bkitchen\b/);
  const livingSentence = sentence(sentences, /\bliving room\b|\bseating area\b|\bsofa\b/);
  const diningSentence = sentence(sentences, /\bdining\b/);

  const descriptions: Record<string, string> = {};

  if (flags.openPlan) {
    descriptions.main =
      mainSentence ??
      "A light, open-plan room combining the seating area, dining table and kitchen.";
    rooms.push({
      id: "main",
      type: "main",
      name: flags.hasKitchen ? "Living · Kitchen · Dining" : "Living room",
      w: 5.6,
      d: 4.6,
      features: [
        "living",
        ...(flags.hasKitchen ? ["kitchen"] : []),
        ...(flags.hasDining ? ["dining"] : []),
        ...(flags.hasDesk ? ["desk"] : []),
        ...(flags.hasSculptural ? ["sculptural"] : []),
      ],
      floor: "wood",
      description: descriptions.main,
    });
  } else {
    descriptions.living =
      livingSentence ?? "Comfortable living area for lounging after a day out.";
    rooms.push({
      id: "living",
      type: "living",
      name: "Living room",
      w: 4.8,
      d: 4.0,
      features: ["living", ...(flags.hasDesk ? ["desk"] : [])],
      floor: "wood",
      description: descriptions.living,
    });
    if (flags.hasKitchen) {
      descriptions.kitchen = kitchenSentence ?? "Kitchen with the essentials for cooking in.";
      rooms.push({
        id: "kitchen",
        type: "kitchen",
        name: "Kitchen",
        w: 3.4,
        d: 3.0,
        adjacentTo: "living",
        preferSide: "E",
        features: ["kitchen"],
        floor: "wood",
        description: descriptions.kitchen,
      });
    }
    if (flags.hasDining) {
      descriptions.dining = diningSentence ?? "Dining area next to the kitchen.";
      rooms.push({
        id: "dining",
        type: "dining",
        name: "Dining area",
        w: 3.0,
        d: 3.0,
        adjacentTo: flags.hasKitchen ? "kitchen" : "living",
        preferSide: "S",
        features: ["dining"],
        floor: "wood",
        description: descriptions.dining,
      });
    }
  }

  for (let i = 1; i <= bedroomCount; i++) {
    const id = `bedroom-${i}`;
    const beds = listing.sleeping[i - 1]?.beds.join(", ") || (i === 1 ? "1 bed" : "beds");
    descriptions[id] =
      i === 1
        ? `${bedLabel}${sleepingText ? ` (${sleepingText})` : ""}.${bedroomSentence && !/sleeping nook/i.test(bedroomSentence) ? ` ${bedroomSentence}` : ""}`
        : `Second sleeping area with ${beds}.`;
    rooms.push({
      id,
      type: "bedroom",
      name: i === 1 ? `Bedroom · ${bedLabel}` : `Bedroom ${i}`,
      w: i === 1 ? 3.5 : 3.2,
      d: i === 1 ? 3.2 : 3.0,
      adjacentTo: i === 1 ? livingId : `bedroom-${i - 1}`,
      preferSide: i === 1 ? "E" : "S",
      features: ["sleeping"],
      floor: "wood",
      description: descriptions[id],
    });
  }

  for (let i = 1; i <= bathCount; i++) {
    const id = `bathroom-${i}`;
    descriptions[id] =
      i === 1
        ? (bathroomSentence ?? "Bathroom with shower, sink and toilet.")
        : "Second bathroom with shower, sink and toilet.";
    rooms.push({
      id,
      type: "bathroom",
      name: i === 1 ? "Bathroom" : `Bathroom ${i}`,
      w: 2.5,
      d: 2.2,
      adjacentTo: i === 1 ? firstBedroom : firstBathroom,
      preferSide: i === 1 ? "S" : "E",
      features: ["bathroom"],
      floor: "tile",
      description: descriptions[id],
    });
  }

  if (flags.hasUtilityRoom && (flags.hasWasher || flags.hasDryer)) {
    descriptions["utility-1"] =
      utilitySentence ?? "Small utility room with a washer and dryer.";
    rooms.push({
      id: "utility-1",
      type: "utility",
      name: "Utility · Laundry",
      w: 1.8,
      d: 1.7,
      adjacentTo: firstBathroom,
      preferSide: "E",
      features: ["laundry"],
      floor: "tile",
      description: descriptions["utility-1"],
    });
  }

  if (flags.hasOutdoor) {
    const outdoorId = "outdoor-1";
    descriptions[outdoorId] =
      outdoorSentence ??
      "Outdoor space with room to relax and take in the surroundings.";
    rooms.push({
      id: outdoorId,
      type: "outdoor",
      name: flags.firePit ? "Backyard · Fire pit" : "Backyard",
      w: 6.2,
      d: 3.6,
      adjacentTo: livingId,
      preferSide: "S",
      outdoor: true,
      features: ["outdoor", ...(flags.firePit ? ["firepit"] : [])],
      floor: "outdoor",
      description: descriptions[outdoorId],
    });
  }

  // Scale dimensions so the modelled interior floor area approximates the listing area.
  const baseArea = rooms.filter((r) => !r.outdoor).reduce((sum, r) => sum + r.w * r.d, 0);
  if (sqft && baseArea > 0) {
    const target = sqft * 0.0929 * 0.86;
    const scale = clamp(Math.sqrt(target / baseArea), 0.8, 1.3);
    for (const rm of rooms) {
      rm.w = round1(rm.w * scale);
      rm.d = round1(rm.d * scale);
    }
  }
  for (const rm of rooms) {
    rm.w = round1(rm.w);
    rm.d = round1(rm.d);
  }

  /* ---------------- key features (hotspot candidates) ---------------- */
  const room = (id: string) => rooms.find((r) => r.id === id);
  const outdoorRoom = room("outdoor-1");
  const utilityRoom = room("utility-1");
  const kitchenRoomId = flags.openPlan ? "main" : room("kitchen") ? "kitchen" : livingId;
  const features: KeyFeature[] = [];
  const add = (f: KeyFeature) => {
    if (!room(f.roomId)) return;
    features.push(f);
  };

  if (flags.hasKitchen && room(kitchenRoomId)) {
    add({
      id: "kitchen",
      label: "Kitchen",
      icon: "🍳",
      category: "Cooking",
      roomId: kitchenRoomId,
      photoTags: ["Kitchen"],
      featured: true,
    });
  }
  if (!flags.openPlan && room("living")) {
    add({
      id: "living",
      label: "Living room",
      icon: "🛋️",
      category: "Living space",
      roomId: "living",
      photoTags: ["Living_room"],
    });
  }
  add({
    id: "sleeping",
    label: bedLabel,
    icon: "🛏️",
    category: "Sleeping",
    roomId: firstBedroom,
    photoTags: ["Bedroom"],
    featured: true,
  });
  add({
    id: "bathroom",
    label: "Shower & bath",
    icon: "🚿",
    category: "Bathroom",
    roomId: firstBathroom,
    photoTags: ["Full_bathroom", "Half_bathroom"],
    featured: true,
  });
  if ((flags.hasWasher || flags.hasDryer) && utilityRoom) {
    add({
      id: "laundry",
      label: flags.hasDryer ? "Washer & dryer" : "Washer",
      icon: "🧺",
      category: "Laundry",
      roomId: "utility-1",
      photoTags: [],
    });
  }
  if (flags.hasWifi) {
    add({
      id: "wifi",
      label: /high-speed wi-fi|high speed wi-fi/i.test(desc) ? "High-speed Wi-Fi" : "Wi-Fi",
      icon: "📶",
      category: "Internet",
      roomId: livingId,
      photoTags: ["Office"],
    });
  }
  if (flags.hasAc) {
    add({
      id: "climate",
      label: "AC & heating",
      icon: "❄️",
      category: "Comfort",
      roomId: livingId,
      photoTags: [],
    });
  }
  if (flags.hasLock) {
    add({
      id: "lock",
      label: "Self check-in",
      icon: "🔐",
      category: "Entry",
      roomId: livingId,
      photoTags: ["Exterior"],
    });
  }
  if (flags.hasSculptural) {
    const sculpturalHighlight = listing.highlights.find((h) =>
      /sculptural|plaster|unique|architect|built-?in/i.test(`${h.title} ${h.body}`)
    );
    add({
      id: "sculptural",
      label: "Sculptural walls & built-ins",
      icon: "✨",
      category: "Signature detail",
      roomId: livingId,
      photoTags: ["Living_room"],
      featured: true,
    });
    if (sculpturalHighlight) descriptions["__sculpturalHighlight"] = `${sculpturalHighlight.title}. ${sculpturalHighlight.body}`;
  }
  if (flags.firePit && outdoorRoom) {
    add({
      id: "fire-pit",
      label: "Fire pit",
      icon: "🔥",
      category: "Outdoor",
      roomId: "outdoor-1",
      photoTags: ["Backyard"],
      featured: true,
    });
  }
  if (flags.hasOutdoor && outdoorRoom) {
    add({
      id: "backyard",
      label: flags.firePit ? "Backyard & trees" : "Backyard",
      icon: "🌲",
      category: "Outdoor",
      roomId: "outdoor-1",
      photoTags: ["Backyard", "Exterior"],
      photoExcludeTags: [],
    });
  }
  if (flags.hasPool && outdoorRoom) {
    add({
      id: "pool",
      label: "Pool",
      icon: "🏊",
      category: "Outdoor",
      roomId: "outdoor-1",
      photoTags: ["Pool"],
    });
  }
  if (flags.hasHotTub && outdoorRoom) {
    add({
      id: "hot-tub",
      label: "Hot tub",
      icon: "♨️",
      category: "Outdoor",
      roomId: "outdoor-1",
      photoTags: ["Hot_tub"],
    });
  }
  if (flags.hasFireplace) {
    add({
      id: "fireplace",
      label: "Fireplace",
      icon: "🔥",
      category: "Heating",
      roomId: livingId,
      photoTags: ["Living_room"],
    });
  }
  if (flags.hasParking) {
    add({
      id: "parking",
      label: "Free parking",
      icon: "🚗",
      category: "Parking",
      roomId: outdoorRoom ? "outdoor-1" : livingId,
      photoTags: ["Exterior", "Backyard"],
    });
  }

  /* ---------------- photos ---------------- */
  const used = new Set<string>();
  const hotspotPhotos: Record<string, string> = {};
  for (const f of features) {
    const url = pickPhoto(listing, f.photoTags, f.photoExcludeTags, used);
    if (url) {
      hotspotPhotos[f.id] = url;
      used.add(url);
    }
  }
  const roomPhotos: Record<string, string> = {};
  const featurePhoto = (id: string) => hotspotPhotos[id];
  for (const rm of rooms) {
    let url: string | undefined;
    if (rm.type === "main") url = featurePhoto("kitchen") ?? featurePhoto("sculptural") ?? featurePhoto("living");
    else if (rm.type === "living") url = featurePhoto("living") ?? featurePhoto("sculptural");
    else if (rm.type === "kitchen") url = featurePhoto("kitchen");
    else if (rm.type === "bedroom") url = featurePhoto("sleeping");
    else if (rm.type === "bathroom") url = featurePhoto("bathroom");
    else if (rm.type === "utility") url = featurePhoto("laundry") ?? pickPhoto(listing, ["Other"], undefined, used);
    else if (rm.type === "outdoor") url = featurePhoto("fire-pit") ?? featurePhoto("backyard") ?? pickPhoto(listing, ["Exterior"], undefined, used, false);
    else if (rm.type === "dining") url = pickPhoto(listing, ["Dining_room"], undefined, used);
    if (url) {
      roomPhotos[rm.id] = url;
      used.add(url);
    }
  }

  // Gallery: room photos, feature photos, then a few extra hero shots.
  const gallery: string[] = [];
  const pushGallery = (u?: string) => {
    if (u && !gallery.includes(u)) gallery.push(u);
  };
  for (const rm of rooms) pushGallery(roomPhotos[rm.id]);
  for (const f of features) pushGallery(hotspotPhotos[f.id]);
  for (const p of listing.photos) {
    if (gallery.length >= 16) break;
    if (p.tags.some((t) => /Exterior|Backyard|Living_room|Bedroom|Kitchen/.test(t))) pushGallery(p.url);
  }

  const tourBlurbs: Record<string, string> = {};
  for (const rm of rooms) tourBlurbs[rm.id] = rm.description;

  return {
    sqft,
    flags,
    palette,
    rooms,
    features,
    photos: { rooms: roomPhotos, hotspots: hotspotPhotos, gallery },
    tourBlurbs: descriptions,
  };
}
