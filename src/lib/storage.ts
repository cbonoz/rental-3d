import fs from "node:fs/promises";
import path from "node:path";
import { SceneSpecSchema, type SceneSpec } from "../shared/schema";
import type { PhotoFile } from "../pipeline/emit";

/**
 * Storage for generated walkthroughs ("spec JSON + photos").
 *
 * - fs:   local / self-hosted. `data/listings/<slug>.json` + `public/listings/<slug>/photos/`.
 * - blob: hosted (Vercel). Used automatically when BLOB_READ_WRITE_TOKEN is set,
 *         because serverless filesystems are read-only and ephemeral.
 *
 * Photo values stored inside the spec are always ready-to-use URLs for the
 * viewer: `/listings/<slug>/photos/photo-XX.jpg` (fs) or absolute blob URLs.
 */
export interface StorageBackend {
  kind: "fs" | "blob";
  listSlugs(): Promise<string[]>;
  getListing(slug: string): Promise<SceneSpec | null>;
  /** Store photo buffers; returns `file name -> public URL`. */
  savePhotos(slug: string, files: PhotoFile[]): Promise<Map<string, string>>;
  saveListing(spec: SceneSpec): Promise<void>;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,120}$/;

/* ------------------------------------------------------------------ */
/* Filesystem backend                                                  */
/* ------------------------------------------------------------------ */

export function createFsStorage(root: string = process.cwd()): StorageBackend {
  const dataDir = path.join(root, "data", "listings");
  const publicDir = path.join(root, "public", "listings");

  return {
    kind: "fs",

    async listSlugs() {
      try {
        const entries = await fs.readdir(dataDir);
        return entries
          .filter((f) => f.endsWith(".json"))
          .map((f) => f.replace(/\.json$/, ""))
          .filter((s) => SLUG_RE.test(s))
          .sort();
      } catch {
        return [];
      }
    },

    async getListing(slug) {
      if (!SLUG_RE.test(slug)) return null;
      try {
        const raw = await fs.readFile(path.join(dataDir, `${slug}.json`), "utf8");
        const spec = SceneSpecSchema.parse(JSON.parse(raw));
        if (spec.slug !== slug) return null;
        return spec;
      } catch {
        return null;
      }
    },

    async savePhotos(slug, files) {
      const dir = path.join(publicDir, slug, "photos");
      await fs.mkdir(dir, { recursive: true });
      const out = new Map<string, string>();
      for (const f of files) {
        await fs.writeFile(path.join(dir, f.file), f.buffer);
        out.set(f.file, `/listings/${slug}/photos/${f.file}`);
      }
      return out;
    },

    async saveListing(spec) {
      await fs.mkdir(dataDir, { recursive: true });
      await fs.writeFile(
        path.join(dataDir, `${spec.slug}.json`),
        JSON.stringify(spec, null, 1)
      );
    },
  };
}

/* ------------------------------------------------------------------ */
/* Vercel Blob backend                                                 */
/* ------------------------------------------------------------------ */

export function createBlobStorage(token: string): StorageBackend {
  const listingPath = (slug: string, file: string) => `listings/${slug}/${file}`;

  return {
    kind: "blob",

    async listSlugs() {
      const { list } = await import("@vercel/blob");
      const slugs = new Set<string>();
      let cursor: string | undefined;
      do {
        const res = await list({ prefix: "listings/", cursor, token });
        for (const b of res.blobs) {
          const m = b.pathname.match(/^listings\/([^/]+)\/listing[^/]*\.json$/);
          if (m && SLUG_RE.test(m[1])) slugs.add(m[1]);
        }
        cursor = res.hasMore ? res.cursor : undefined;
      } while (cursor);
      return [...slugs].sort();
    },

    async getListing(slug) {
      if (!SLUG_RE.test(slug)) return null;
      const { list } = await import("@vercel/blob");
      try {
        // Specs are written with a random suffix; always read the newest one.
        const res = await list({ prefix: `listings/${slug}/`, limit: 100, token });
        const specs = res.blobs
          .filter((b) => /^listings\/[^/]+\/listing[^/]*\.json$/.test(b.pathname))
          .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
        if (specs.length === 0) return null;
        // Each spec write gets a unique random-suffix URL, so the default
        // (cacheable) fetch is always fresh and safe for on-demand static render.
        const r = await fetch(specs[0].url);
        if (!r.ok) return null;
        const spec = SceneSpecSchema.parse(await r.json());
        return spec.slug === slug ? spec : null;
      } catch {
        return null;
      }
    },

    async savePhotos(slug, files) {
      const { put } = await import("@vercel/blob");
      const out = new Map<string, string>();
      const queue = [...files];
      const worker = async () => {
        while (queue.length) {
          const f = queue.shift()!;
          const blob = await put(listingPath(slug, `photos/${f.file}`), f.buffer, {
            access: "public",
            addRandomSuffix: true,
            contentType: "image/jpeg",
            token,
          });
          out.set(f.file, blob.url);
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
      return out;
    },

    async saveListing(spec) {
      const { put } = await import("@vercel/blob");
      await put(listingPath(spec.slug, "listing.json"), JSON.stringify(spec), {
        access: "public",
        addRandomSuffix: true,
        contentType: "application/json",
        token,
      });
    },
  };
}

/* ------------------------------------------------------------------ */
/* Selection                                                           */
/* ------------------------------------------------------------------ */

/**
 * Reads merge committed filesystem listings with Blob listings (Blob wins on
 * conflict); writes always go to Blob. This keeps the committed example(s)
 * available on Vercel builds where BLOB_READ_WRITE_TOKEN is set but the
 * example lives in git rather than in Blob.
 */
export function createCombinedStorage(
  root: string,
  token: string
): StorageBackend {
  const fs = createFsStorage(root);
  const blob = createBlobStorage(token);
  return {
    kind: "blob",
    async listSlugs() {
      const [fsSlugs, blobSlugs] = await Promise.all([
        fs.listSlugs().catch(() => [] as string[]),
        blob.listSlugs().catch(() => [] as string[]),
      ]);
      return [...new Set([...fsSlugs, ...blobSlugs])].sort();
    },
    async getListing(slug) {
      const fromBlob = await blob.getListing(slug).catch(() => null);
      if (fromBlob) return fromBlob;
      return fs.getListing(slug);
    },
    savePhotos: (slug, files) => blob.savePhotos(slug, files),
    saveListing: (spec) => blob.saveListing(spec),
  };
}

/** Blob-backed when a token is configured (Vercel), otherwise local filesystem. */
export function getStorage(): StorageBackend {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  return token ? createCombinedStorage(process.cwd(), token) : createFsStorage();
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}
