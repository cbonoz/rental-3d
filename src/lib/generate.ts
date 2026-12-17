import type { Listing, SceneSpec } from "../shared/schema";
import { analyzeListing } from "../pipeline/analyze";
import { buildSceneSpec } from "../pipeline/scene";
import {
  collectPhotoUrls,
  downloadPhotoBuffers,
  localizePhotos,
} from "../pipeline/emit";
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
 * The whole generation pipeline for one listing:
 * analyze → floor plan/scene → download photos → localize URLs → persist.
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

  log("[3/4] Building 3D scene spec");
  const rawSpec = buildSceneSpec(listing, analysis);
  log(
    `  ${rawSpec.rooms.length} rooms · ${rawSpec.walls.length} walls · ${rawSpec.props.length} props · ${rawSpec.hotspots.length} hotspots · ${rawSpec.tour.length} tour steps`
  );

  log("[4/4] Downloading photos & saving");
  const urls = collectPhotoUrls(rawSpec);
  const { files, byUrl } = await downloadPhotoBuffers(urls, log);
  const webByFile = await storage.savePhotos(rawSpec.slug, files);
  const mapping = new Map<string, string>();
  for (const [remote, file] of byUrl) {
    const web = webByFile.get(file);
    if (web) mapping.set(remote, web);
  }
  const localized = localizePhotos(rawSpec, mapping);
  await storage.saveListing(localized);
  log(`  ${mapping.size}/${urls.length} photos saved · listing stored via ${storage.kind}`);

  return { spec: localized, photoCount: mapping.size, photoTotal: urls.length };
}
