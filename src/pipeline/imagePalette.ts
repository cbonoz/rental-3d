import jpeg from "jpeg-js";
import type { HomeStyle, Listing, Palette } from "../shared/schema";

/**
 * Lightweight, dependency-free (pure JS JPEG) colour sampling for listing
 * photos. Used to pull an exterior wall colour from a real exterior photo so
 * the 3D model reflects what the home actually looks like.
 */
export interface ImageColorInfo {
  /** most common non-vegetation / non-wood / non-sky colour in the photo */
  exteriorDominant?: string;
  exteriorShare: number;
  woodRatio: number;
  greenRatio: number;
  meanLightness: number;
}

function toHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h * 360, s, l];
}

const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");

/** Parse a #rrggbb colour and shift its lightness by `delta` (-1..1). */
export function shiftHexLightness(hex: string, delta: number): string {
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const [h, s, l] = toHsl(r, g, b);
  const nl = Math.max(0.04, Math.min(0.96, l + delta));
  // HSL -> RGB
  const c = (1 - Math.abs(2 * nl - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const mm = nl - c / 2;
  let rr = 0, gg = 0, bb = 0;
  if (h < 60) [rr, gg, bb] = [c, x, 0];
  else if (h < 120) [rr, gg, bb] = [x, c, 0];
  else if (h < 180) [rr, gg, bb] = [0, c, x];
  else if (h < 240) [rr, gg, bb] = [0, x, c];
  else if (h < 300) [rr, gg, bb] = [x, 0, c];
  else [rr, gg, bb] = [c, 0, x];
  return toHex((rr + mm) * 255, (gg + mm) * 255, (bb + mm) * 255);
}

/**
 * Decode a JPEG and find its most common "built" colour: excludes vegetation
 * greens, warm wood/cedar tones, sky, near-white and near-black pixels. On a
 * cabin exterior (e.g. navy board-and-batten siding among trees) this picks up
 * the siding colour.
 */
export function extractExteriorColors(buffer: Buffer): ImageColorInfo | null {
  let img: { width: number; height: number; data: Uint8Array };
  try {
    img = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 200 });
  } catch {
    return null;
  }
  if (!img?.width || !img?.height) return null;
  const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  let green = 0;
  let wood = 0;
  let sumL = 0;
  const step = Math.max(4, Math.floor(Math.min(img.width, img.height) / 140));
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      const i = (y * img.width + x) * 4;
      if (img.data[i + 3] < 128) continue;
      const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
      const [h, s, l] = toHsl(r, g, b);
      total++;
      sumL += l;
      const isGreen = h >= 55 && h <= 185 && s > 0.1;
      const isWarmWood = h >= 8 && h <= 58 && s > 0.1;
      const tooDarkOrBright = l > 0.86 || l < 0.08;
      const skyish = b > r + 10 && b > g && l > 0.6;
      if (isGreen) green++;
      if (isWarmWood) wood++;
      if (isGreen || isWarmWood || tooDarkOrBright || skyish) continue;
      const key = `${Math.round(r / 24) * 24},${Math.round(g / 24) * 24},${Math.round(b / 24) * 24}`;
      const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      e.n++;
      e.r += r;
      e.g += g;
      e.b += b;
      buckets.set(key, e);
    }
  }
  if (total === 0) return null;
  const top = [...buckets.values()].sort((a, b) => b.n - a.n)[0];
  if (!top) return null;
  return {
    exteriorDominant: toHex(top.r / top.n, top.g / top.n, top.b / top.n),
    exteriorShare: top.n / total,
    woodRatio: wood / total,
    greenRatio: green / total,
    meanLightness: sumL / total,
  };
}

/** Pick the listing's main landscape exterior photo (fallback: first exterior photo). */
export function pickExteriorPhotoUrl(listing: Listing): string | undefined {
  const ext = listing.photos.filter((p) => p.tags.includes("Exterior"));
  const landscape = ext.find((p) => (p.width ?? 1) >= (p.height ?? 1));
  return (landscape ?? ext[0] ?? listing.photos[0])?.url;
}

/**
 * Turn sampled photo colours into palette overrides. Only cabin-style homes
 * use the sampled exterior colour today (plaster/coastal/desert palettes come
 * from their style presets), and only when the sampled colour is meaningful.
 */
export function paletteOverrideFromImage(
  style: HomeStyle,
  info: ImageColorInfo | null
): Partial<Palette> {
  if (!info || style !== "cabin") return {};
  const wall = info.exteriorDominant;
  if (!wall || info.exteriorShare < 0.01) return {};
  // Reject colours too close to white/black/neutrals to be a painted exterior.
  const m = wall.match(/^#([0-9a-f]{6})$/i);
  if (!m) return {};
  const n = parseInt(m[1], 16);
  const [h, s, l] = toHsl((n >> 16) & 255, (n >> 8) & 255, n & 255);
  if (s < 0.08) return {};
  void h;
  if (l < 0.12 || l > 0.72) return {};
  return {
    exteriorWall: wall,
    exteriorTrim: shiftHexLightness(wall, -0.16),
  };
}
