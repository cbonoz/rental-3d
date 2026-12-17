import { SceneSpecSchema, type SceneSpec } from "../shared/schema";

export const PHOTO_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/* ------------------------------------------------------------------ */
/* Photo collection + download                                         */
/* ------------------------------------------------------------------ */

/** Every remote photo URL the scene references, in a stable order. */
export function collectPhotoUrls(spec: SceneSpec): string[] {
  const urls: string[] = [];
  const add = (u?: string) => {
    if (u && /^https?:\/\//.test(u) && !urls.includes(u)) urls.push(u);
  };
  for (const rm of spec.rooms) add(rm.photo);
  for (const h of spec.hotspots) add(h.photo);
  for (const p of spec.props) if (p.kind === "photoFrame") add(p.photo);
  return urls.slice(0, 22);
}

function sizedUrl(url: string, width: number): string {
  // muscache supports `auto=format&fit=crop&w=...&q=...`; plain `im_w` 404s for some widths
  const u = new URL(url);
  u.searchParams.set("auto", "format");
  u.searchParams.set("fit", "crop");
  u.searchParams.set("w", String(width));
  u.searchParams.set("q", "80");
  return u.toString();
}

export interface PhotoFile {
  /** e.g. photo-01.jpg */
  file: string;
  buffer: Buffer;
}

export interface PhotoDownloadResult {
  files: PhotoFile[];
  /** remote listing photo URL -> local file name */
  byUrl: Map<string, string>;
}

/**
 * Download listing photos into memory. Storage backends (filesystem for local /
 * CLI, Vercel Blob for hosted) decide where the buffers are written.
 */
export async function downloadPhotoBuffers(
  urls: string[],
  log: (msg: string) => void = () => {}
): Promise<PhotoDownloadResult> {
  const byUrl = new Map<string, string>();
  const files: PhotoFile[] = [];
  let next = 1;
  const queue = [...urls];
  const worker = async () => {
    while (queue.length) {
      const url = queue.shift()!;
      const index = next++;
      const file = `photo-${String(index).padStart(2, "0")}.jpg`;
      try {
        const res = await fetch(sizedUrl(url, 1000), {
          headers: {
            "User-Agent": PHOTO_USER_AGENT,
            Accept: "image/jpeg,image/png,image/*;q=0.8,*/*;q=0.5",
          },
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const type = res.headers.get("content-type") ?? "";
        if (!type.startsWith("image/")) throw new Error(`unexpected content-type ${type}`);
        const buffer = Buffer.from(await res.arrayBuffer());
        if (buffer.length < 2000) throw new Error("image too small");
        files.push({ file, buffer });
        byUrl.set(url, file);
      } catch (err: any) {
        log(`  ! photo failed (${err?.message ?? err}), falling back to remote URL`);
        next--;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, worker));
  files.sort((a, b) => a.file.localeCompare(b.file));
  return { files, byUrl };
}

/* ------------------------------------------------------------------ */
/* Localization of photo URLs in a SceneSpec                           */
/* ------------------------------------------------------------------ */

/**
 * Rewrite remote photo URLs in a SceneSpec using the downloaded mapping.
 * The mapping values are whatever the viewer can load: `/listings/<slug>/photos/...`
 * for local files, or absolute blob URLs on Vercel Blob. Pure function.
 */
export function localizePhotos(
  spec: SceneSpec,
  mapping: Map<string, string>
): SceneSpec {
  const local = (url?: string) => (url ? mapping.get(url) ?? url : undefined);
  const photos: { file: string; alt: string }[] = [];
  const seen = new Set<string>();
  const addPhoto = (url: string | undefined, alt: string) => {
    const file = local(url);
    if (file && mapping.has(url!) && !seen.has(file)) {
      seen.add(file);
      photos.push({ file, alt });
    }
  };
  for (const h of spec.hotspots) addPhoto(h.photo, `${h.label} — ${spec.title}`);
  for (const rm of spec.rooms) addPhoto(rm.photo, `${rm.name} — ${spec.title}`);

  const next: SceneSpec = {
    ...spec,
    rooms: spec.rooms.map((rm) => {
      const p = local(rm.photo);
      return p ? { ...rm, photo: p } : { ...rm, photo: undefined };
    }),
    hotspots: spec.hotspots.map((h) => {
      const p = local(h.photo);
      return p ? { ...h, photo: p } : { ...h, photo: undefined };
    }),
    props: spec.props.map((p) => {
      if (p.kind !== "photoFrame" || !p.photo) return p;
      return { ...p, photo: local(p.photo) };
    }),
    photos,
  };
  return SceneSpecSchema.parse(next);
}
