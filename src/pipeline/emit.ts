import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import {
  SceneSpecSchema,
  type SceneSpec,
} from "../shared/schema.ts";

export const REPO_ROOT = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/* ------------------------------------------------------------------ */
/* Photo handling                                                      */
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

/** Download photos into `<outDir>/photos` and return remote URL -> relative file. */
export async function downloadPhotos(
  urls: string[],
  outDir: string,
  log: (msg: string) => void = () => {}
): Promise<Map<string, string>> {
  const dir = path.join(outDir, "photos");
  await fsp.mkdir(dir, { recursive: true });
  const mapping = new Map<string, string>();
  let next = 1;
  const queue = [...urls];
  const worker = async () => {
    while (queue.length) {
      const url = queue.shift()!;
      const index = next++;
      const file = `photo-${String(index).padStart(2, "0")}.jpg`;
      try {
        const res = await fetch(sizedUrl(url, 1000), {
          headers: { "User-Agent": UA, Accept: "image/jpeg,image/png,image/*;q=0.8,*/*;q=0.5" },
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const type = res.headers.get("content-type") ?? "";
        if (!type.startsWith("image/")) throw new Error(`unexpected content-type ${type}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 2000) throw new Error("image too small");
        await fsp.writeFile(path.join(dir, file), buf);
        mapping.set(url, `photos/${file}`);
      } catch (err: any) {
        log(`  ! photo failed (${err?.message ?? err}), falling back to remote URL`);
        next--;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, worker));
  return mapping;
}

/**
 * Rewrite remote photo URLs in a SceneSpec to local relative paths using the
 * downloaded mapping. Pure function so it is easy to test.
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

/* ------------------------------------------------------------------ */
/* Viewer build                                                        */
/* ------------------------------------------------------------------ */

/** Build the Vite/React viewer into `outDir` (clearing it first). */
export async function buildViewer(outDir: string): Promise<void> {
  await build({
    configFile: false,
    root: REPO_ROOT,
    base: "./",
    plugins: [react()],
    logLevel: "warn",
    publicDir: false,
    build: {
      outDir,
      emptyOutDir: true,
      target: "es2022",
      chunkSizeWarningLimit: 2500,
    },
  });
}

/* ------------------------------------------------------------------ */
/* Static server (for --serve)                                         */
/* ------------------------------------------------------------------ */

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

export function startStaticServer(dir: string, port = 4173): http.Server {
  const rootDir = path.resolve(dir);
  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      let rel = decodeURIComponent(url.pathname);
      if (rel.endsWith("/")) rel += "index.html";
      const file = path.resolve(rootDir, "." + rel);
      if (!file.startsWith(rootDir)) {
        res.writeHead(403).end("Forbidden");
        return;
      }
      const data = fs.readFileSync(file);
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(data);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    }
  });
  server.listen(port);
  return server;
}
