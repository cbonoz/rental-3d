import type { SceneSpec } from "../shared/schema";
import { getStorage } from "./storage";

/** All stored walkthroughs, sorted by slug. Reads fs and/or Vercel Blob via storage. */
export async function listListings(): Promise<SceneSpec[]> {
  const storage = getStorage();
  const slugs = await storage.listSlugs();
  const specs = await Promise.all(slugs.map((slug) => storage.getListing(slug)));
  return specs.filter((s): s is SceneSpec => s !== null);
}

/** Best hero/cover image for a listing (prefers the outdoor / kitchen / sculptural shots). */
export function coverPhoto(spec: SceneSpec): string | null {
  for (const id of ["fire-pit", "backyard", "kitchen", "sculptural", "sleeping"]) {
    const hot = spec.hotspots.find((h) => h.id === id);
    if (hot?.photo) return hot.photo;
  }
  return spec.rooms.find((r) => r.photo)?.photo ?? spec.photos[0]?.file ?? null;
}

export function listingPath(slug: string): string {
  return `/listings/${slug}`;
}

export function statValue(spec: SceneSpec, label: string): string | undefined {
  return spec.stats.find((s) => s.label === label)?.value;
}
