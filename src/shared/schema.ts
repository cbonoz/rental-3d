import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Normalized listing (output of the fetch stage)                      */
/* ------------------------------------------------------------------ */

export const PhotoSchema = z.object({
  id: z.string(),
  url: z.string(),
  tags: z.array(z.string()).default([]),
  caption: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
});
export type Photo = z.infer<typeof PhotoSchema>;

export const AmenitySchema = z.object({
  group: z.string(),
  title: z.string(),
  available: z.boolean().default(true),
});
export type Amenity = z.infer<typeof AmenitySchema>;

export const ListingSchema = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  location: z.object({
    name: z.string(),
    fullName: z.string().optional(),
    countryCode: z.string().optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
  }),
  propertyType: z.string(),
  spaceType: z.string(),
  guests: z.number(),
  bedrooms: z.number(),
  beds: z.number(),
  baths: z.number(),
  rating: z
    .object({ average: z.number(), count: z.number() })
    .optional(),
  description: z.object({ long: z.string(), short: z.string() }),
  highlights: z.array(z.object({ title: z.string(), body: z.string() })),
  photos: z.array(PhotoSchema),
  amenities: z.array(AmenitySchema),
  sleeping: z.array(
    z.object({
      room: z.string(),
      beds: z.array(z.string()),
      photoUrl: z.string().optional(),
    })
  ),
  host: z
    .object({
      name: z.string(),
      superhost: z.boolean().optional(),
      yearsHosting: z.number().optional(),
    })
    .optional(),
  rules: z.array(z.object({ group: z.string(), items: z.array(z.string()) })),
  safety: z.array(z.object({ group: z.string(), items: z.array(z.string()) })),
});
export type Listing = z.infer<typeof ListingSchema>;

/* ------------------------------------------------------------------ */
/* Scene spec (what the web viewer renders)                            */
/* ------------------------------------------------------------------ */

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3Schema>;

export const RoomTypeSchema = z.enum([
  "main",
  "living",
  "kitchen",
  "dining",
  "bedroom",
  "bathroom",
  "utility",
  "outdoor",
]);
export type RoomType = z.infer<typeof RoomTypeSchema>;

/** Overall visual style inferred from the listing's text, tags and photos. */
export type HomeStyle = "cabin" | "plaster" | "coastal" | "desert" | "loft";

export const RoomSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: RoomTypeSchema,
  x: z.number(),
  z: z.number(),
  w: z.number(),
  d: z.number(),
  height: z.number(),
  floor: z.enum(["wood", "tile", "outdoor"]),
  enclosed: z.boolean(),
  features: z.array(z.string()),
  description: z.string(),
  photo: z.string().optional(),
});
export type Room = z.infer<typeof RoomSchema>;

export const OpeningSchema = z.object({
  id: z.string(),
  type: z.enum(["door", "window", "glassDoor", "openPassage"]),
  /** distance from wall start (x1,z1) to the near edge of the opening */
  offset: z.number(),
  width: z.number(),
  height: z.number(),
  sill: z.number(),
  /** door leaf: hinge end + how far the leaf sits open (degrees) */
  leaf: z.boolean().optional(),
  hinge: z.enum(["start", "end"]).optional(),
  swing: z.union([z.literal(1), z.literal(-1)]).optional(),
  openAngle: z.number().optional(),
  entrance: z.boolean().optional(),
  connects: z.array(z.string()),
});
export type Opening = z.infer<typeof OpeningSchema>;

export const WallSchema = z.object({
  id: z.string(),
  x1: z.number(),
  z1: z.number(),
  x2: z.number(),
  z2: z.number(),
  height: z.number(),
  thickness: z.number(),
  roomIds: z.array(z.string()),
  exterior: z.boolean(),
  /** Which faces of the wall bound an enclosed room (for interior/exterior materials). */
  sideAEnclosed: z.boolean().optional(),
  sideBEnclosed: z.boolean().optional(),
  openings: z.array(OpeningSchema),
});
export type Wall = z.infer<typeof WallSchema>;

export const PropSchema = z.object({
  id: z.string(),
  kind: z.string(),
  roomId: z.string(),
  x: z.number(),
  z: z.number(),
  y: z.number().optional(),
  rot: z.number().optional(),
  /** length / width for runs, rugs, frames */
  w: z.number().optional(),
  d: z.number().optional(),
  h: z.number().optional(),
  variant: z.string().optional(),
  photo: z.string().optional(),
  seed: z.number().optional(),
});
export type Prop = z.infer<typeof PropSchema>;

export const EffectTypeSchema = z.enum([
  "fire",
  "water",
  "steam",
  "rings",
  "air",
  "spin",
  "door",
  "glow",
  "shimmer",
  "leaves",
  "ping",
  "screen",
  "none",
]);
export type EffectType = z.infer<typeof EffectTypeSchema>;

export const CameraPoseSchema = z.object({
  position: Vec3Schema,
  target: Vec3Schema,
});
export type CameraPose = z.infer<typeof CameraPoseSchema>;

export const HotspotSchema = z.object({
  id: z.string(),
  label: z.string(),
  icon: z.string(),
  category: z.string(),
  roomId: z.string(),
  position: Vec3Schema,
  description: z.string(),
  photo: z.string().optional(),
  effect: z.object({
    type: EffectTypeSchema,
    position: Vec3Schema.optional(),
  }),
  camera: CameraPoseSchema,
  featured: z.boolean().optional(),
});
export type Hotspot = z.infer<typeof HotspotSchema>;

export const DoorwaySchema = z.object({
  x: z.number(),
  z: z.number(),
  w: z.number(),
  d: z.number(),
});

export const TourStepSchema = z.object({
  hotspotId: z.string().optional(),
  roomId: z.string().optional(),
  pose: CameraPoseSchema,
  caption: z.string(),
  title: z.string(),
});
export type TourStep = z.infer<typeof TourStepSchema>;

export const PaletteSchema = z.object({
  skyTop: z.string(),
  skyBottom: z.string(),
  grass: z.string(),
  plaster: z.string(),
  woodFloor: z.string(),
  deck: z.string(),
  accent: z.string(),
  accentSoft: z.string(),
  ink: z.string(),
  muted: z.string(),
  /** Optional exterior style fields (older stored specs may omit them). */
  exteriorWall: z.string().optional(),
  exteriorTrim: z.string().optional(),
  interiorWall: z.string().optional(),
  wallStyle: z.enum(["plaster", "wood", "brick"]).optional(),
});
export type Palette = z.infer<typeof PaletteSchema>;

export const SceneSpecSchema = z.object({
  version: z.literal(1),
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  subtitle: z.string(),
  summary: z.string(),
  location: z.string(),
  stats: z.array(z.object({ label: z.string(), value: z.string() })),
  highlights: z.array(z.object({ title: z.string(), body: z.string() })),
  palette: PaletteSchema,
  rooms: z.array(RoomSchema),
  walls: z.array(WallSchema),
  props: z.array(PropSchema),
  hotspots: z.array(HotspotSchema),
  doorways: z.array(DoorwaySchema),
  cameras: z.object({
    overview: CameraPoseSchema,
    intro: CameraPoseSchema,
    rooms: z.record(z.string(), CameraPoseSchema),
    walkSpawns: z.record(
      z.string(),
      z.object({ position: Vec3Schema, yaw: z.number() })
    ),
  }),
  tour: z.array(TourStepSchema),
  bounds: z.object({ minX: z.number(), maxX: z.number(), minZ: z.number(), maxZ: z.number() }),
  photos: z.array(z.object({ file: z.string(), alt: z.string() })),
  links: z.object({ airbnb: z.string() }),
});
export type SceneSpec = z.infer<typeof SceneSpecSchema>;
