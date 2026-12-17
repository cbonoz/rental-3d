import { NextResponse } from "next/server";
import { fetchListing, FetchError, validateListingUrl } from "@/pipeline/fetch";
import { generateListing } from "@/lib/generate";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

function storageHint(err: any): string | null {
  const code = String(err?.code ?? "");
  const message = String(err?.message ?? "");
  // Vercel's serverless filesystem is read-only (EROFS, or ENOENT when mkdir
  // tries to create /var/task/public/...). Storage must be writable (Vercel Blob).
  if (
    code === "EROFS" ||
    code === "EACCES" ||
    code === "EPERM" ||
    code === "ENOENT" ||
    /read-only file system/i.test(message)
  ) {
    return "This deployment can't write new listings to local disk. Connect a public Vercel Blob store to the project (BLOB_READ_WRITE_TOKEN) so generated walkthroughs can be saved, or run `bun run generate <url>` locally and push.";
  }
  return null;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const url = typeof (body as any)?.url === "string" ? (body as any).url.trim() : "";
  if (!url) {
    return NextResponse.json({ error: "Paste an Airbnb listing URL." }, { status: 400 });
  }

  let normalized: string;
  try {
    normalized = validateListingUrl(url);
  } catch (err) {
    const message = err instanceof FetchError ? err.message : "That doesn't look like an Airbnb listing URL.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const { listing } = await fetchListing(normalized);
    const storage = getStorage();
    const { spec, photoCount, photoTotal } = await generateListing(listing, {
      storage,
      log: (msg) => console.log(`[generate ${listing.id}] ${msg}`),
    });
    return NextResponse.json({
      slug: spec.slug,
      url: `/listings/${spec.slug}`,
      title: spec.title,
      photos: `${photoCount}/${photoTotal}`,
      storage: storage.kind,
    });
  } catch (err: any) {
    if (err instanceof FetchError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    const hint = storageHint(err);
    if (hint) return NextResponse.json({ error: hint }, { status: 503 });
    console.error("[api/generate] failed:", err);
    return NextResponse.json(
      { error: "Generation failed while building the walkthrough. Please try again." },
      { status: 500 }
    );
  }
}
