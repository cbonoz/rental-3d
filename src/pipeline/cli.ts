#!/usr/bin/env bun
import fsp from "node:fs/promises";
import path from "node:path";
import { ListingSchema, type Listing } from "../shared/schema";
import { fetchListing, FetchError } from "./fetch";
import { generateListing } from "../lib/generate";
import { createFsStorage } from "../lib/storage";

interface Args {
  input?: string;
  fixture?: string;
  outRoot: string;
  saveFixture?: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { outRoot: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--fixture") args.fixture = argv[++i];
    else if (a === "--out") args.outRoot = path.resolve(argv[++i]);
    else if (a === "--save-fixture") args.saveFixture = argv[++i];
    else if (a === "--help" || a === "-h") {
      printHelp();
      process.exit(0);
    } else if (!a.startsWith("--") && !args.input) args.input = a;
    else {
      console.error(`Unknown argument: ${a}`);
      printHelp();
      process.exit(1);
    }
  }
  return args;
}

function printHelp() {
  console.log(`rental-3d — generate a 3D walkthrough for an Airbnb listing (Next.js + Bun)

Usage:
  bun run generate <airbnb-url> [options]
  bun run generate --fixture fixtures/airbnb-35160747/listing.json [options]

Writes data/listings/<slug>.json and public/listings/<slug>/photos/.
Start the site with "bun run dev" and open /listings/<slug>.

Options:
  --fixture <file>       Use a saved normalized listing instead of fetching
  --out <dir>            Project root to write into (default: current directory)
  --save-fixture <file>  Save the normalized listing JSON for offline reuse
`);
}

const log = (msg: string) => console.log(msg);

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input && !args.fixture) {
    printHelp();
    process.exit(1);
  }
  const t0 = Date.now();

  log("[1/4] Fetching listing");
  let listing: Listing;
  if (args.fixture) {
    listing = ListingSchema.parse(JSON.parse(await fsp.readFile(args.fixture, "utf8")));
    log(`  loaded fixture: ${listing.title} (${listing.id})`);
  } else {
    const res = await fetchListing(args.input!);
    listing = res.listing;
    log(`  ${listing.title} — ${listing.location.fullName ?? listing.location.name}`);
    log(
      `  ${listing.photos.length} photos · ${listing.amenities.length} amenities · ${listing.guests} guests · ${listing.bedrooms} bed / ${listing.baths} bath`
    );
    const cacheDir = path.join(process.cwd(), ".cache", "listings");
    await fsp.mkdir(cacheDir, { recursive: true });
    await fsp.writeFile(path.join(cacheDir, `${listing.id}.json`), JSON.stringify(listing, null, 1));
  }
  if (args.saveFixture) {
    await fsp.mkdir(path.dirname(path.resolve(args.saveFixture)), { recursive: true });
    await fsp.writeFile(args.saveFixture, JSON.stringify(listing, null, 1));
    log(`  saved fixture → ${args.saveFixture}`);
  }

  const storage = createFsStorage(args.outRoot);
  const { spec, photoCount, photoTotal } = await generateListing(listing, {
    storage,
    log,
  });

  log(`\n✔ Done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  log(`  Next.js route: /listings/${spec.slug}`);
  log(`  Spec:          ${path.relative(process.cwd(), path.join(args.outRoot, "data", "listings", `${spec.slug}.json`))}`);
  log(`  Photos:        ${path.relative(process.cwd(), path.join(args.outRoot, "public", "listings", spec.slug, "photos"))}/ (${photoCount}/${photoTotal})`);
  log(`  Preview:       bun run dev  →  http://localhost:3000/listings/${spec.slug}`);
}

main().catch((err) => {
  console.error(`\n✖ Generation failed: ${err instanceof FetchError ? err.message : err?.stack ?? err}`);
  if (err instanceof FetchError) {
    console.error(
      "  Tip: Airbnb sometimes serves a bot check. Retry, or save a listing fixture and run with --fixture <file>."
    );
  }
  process.exit(1);
});
