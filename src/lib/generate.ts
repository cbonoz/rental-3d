import type { Listing, Palette, SceneSpec } from "../shared/schema";
import { analyzeListing } from "../pipeline/analyze";
import { buildSceneSpec } from "../pipeline/scene";
import {
  collectPhotoUrls,
  downloadPhotoBuffers,
  localizePhotos,
} from "../pipeline/emit";
import {
  extractExteriorColors,
  paletteOverrideFromImage,
  pickExteriorPhotoUrl,
} from "../pipeline/imagePalette";
import type { StorageBackend } from "./storage";

export interface GenerateOptions {
  storage: StorageBackend;
  log?: (msg: string) => void;
}

export interface GenerationSummary {
  spec: SceneSpec;
  photoCount: number;
  photoTotal: number;
}

/**
 * Lightweight image pass: download the exterior photo (if it isn't already in
 * the downloaded set) and sample its dominant built colour. Returns palette
 * overrides for cabin-style homes, or {} when there is nothing reliable.
 */
async function paletteFromPhotos(
  listing: Listing,
  style: ReturnType<typeof analyzeListing>["style"],
  files: { file: string; buffer: Buffer }[],
  byUrl: Map<string, string>,
  log: (msg: string) => void
): Promise<Partial<Palette>> {
  if (style !== "cabin") return {};
  try {
    const url = pickExteriorPhotoUrl(listing);
    if (!url) return {};
    let buffer: Buffer | undefined;
    const localFile = byUrl.get(url);
    if (localFile) buffer = files.find((f) => f.file === localFile)?.buffer;
    if (!buffer) {
      const extra = await downloadPhotoBuffers([url], () => {});
      buffer = extra.files[0]?.buffer;
    }
    if (!buffer) return {};
    const info = extractExteriorColors(buffer);
    if (!info) return {};
    const override = paletteOverrideFromImage(style, info);
    if (override.exteriorWall) {
      log(
        `  photo palette: exterior wall ${override.exteriorWall} (${(info.exteriorShare * 100).toFixed(1)}% of sampled pixels)`
      );
    }
    return override;
  } catch (err: any) {
    log(`  ! image palette skipped (${err?.message ?? err})`);
    return {};
  }
}

/**
 * The whole generation pipeline for one listing:
 * analyze → floor plan/scene → photos → image palette → localize URLs → persist.
 * Used by both the CLI and `POST /api/generate`.
 */
export async function generateListing(
  listing: Listing,
  { storage, log = () => {} }: GenerateOptions
): Promise<GenerationSummary> {
  log("[2/4] Analyzing listing");
  const analysis = analyzeListing(listing);
  log(`  rooms: ${analysis.rooms.map((r) => `${r.name} (${r.w}×${r.d}m)`).join(", ")}`);
  log(
    `  key features: ${analysis.features.map((f) => f.label).join(", ") || "(none detected)"}`
  );
  log(
    `  style: ${analysis.style}${analysis.dims ? ` · stated ${analysis.dims.w}×${analysis.dims.d} ft` : ""}${
      analysis.sqft ? ` · ~${analysis.sqft} ft²` : ""
    }`
  );

  log("[3/4] Building 3D scene spec");
  let spec = buildSceneSpec(listing, analysis);
  log(
    `  ${spec.rooms.length} rooms · ${spec.walls.length} walls · ${spec.props.length} props · ${spec.hotspots.length} hotspots · ${spec.tour.length} tour steps`
  );

  log("[4/4] Downloading photos & saving");
  const urls = collectPhotoUrls(spec);
  const { files, byUrl } = await downloadPhotoBuffers(urls, log);

  // Sample the real exterior photo to colour the 3D exterior (cabin-style homes).
  const override = await paletteFromPhotos(listing, analysis.style, files, byUrl, log);
  if (Object.keys(override).length > 0) {
    spec = buildSceneSpec(listing, analysis, { paletteOverride: override });
  }

  const webByFile = await storage.savePhotos(spec.slug, files);
  const mapping = new Map<string, string>();
  for (const [remote, file] of byUrl) {
    const web = webByFile.get(file);
    if (web) mapping.set(remote, web);
  }
  const localized = localizePhotos(spec, mapping);
  await storage.saveListing(localized);
  log(`  ${mapping.size}/${urls.length} photos saved · listing stored via ${storage.kind}`);

  return { spec: localized, photoCount: mapping.size, photoTotal: urls.length };
}
