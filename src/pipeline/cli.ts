import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { ListingSchema, type Listing } from "../shared/schema.ts";
import { fetchListing, FetchError } from "./fetch.ts";
import { analyzeListing } from "./analyze.ts";
import { buildSceneSpec } from "./scene.ts";
import {
  REPO_ROOT,
  buildViewer,
  collectPhotoUrls,
  downloadPhotos,
  localizePhotos,
  startStaticServer,
} from "./emit.ts";

interface Args {
  input?: string;
  fixture?: string;
  outRoot: string;
  serve: boolean;
  port: number;
  open: boolean;
  saveFixture?: string;
  skipBuild: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    outRoot: path.join(REPO_ROOT, "out"),
    serve: false,
    port: 4173,
    open: false,
    skipBuild: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--fixture") args.fixture = argv[++i];
    else if (a === "--out") args.outRoot = path.resolve(argv[++i]);
    else if (a === "--serve") args.serve = true;
    else if (a === "--port") args.port = parseInt(argv[++i], 10);
    else if (a === "--open") args.open = true;
    else if (a === "--save-fixture") args.saveFixture = argv[++i];
    else if (a === "--skip-build") args.skipBuild = true;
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
  console.log(`rental-3d — turn an Airbnb listing into an interactive 3D walkthrough site

Usage:
  pnpm generate <airbnb-url> [options]
  pnpm generate --fixture fixtures/airbnb-35160747/listing.json [options]

Options:
  --fixture <file>       Use a saved normalized listing instead of fetching
  --out <dir>            Output root (default: ./out)
  --serve                Serve the generated site after building
  --port <n>             Port for --serve (default: 4173)
  --open                 Open the served site in the browser
  --save-fixture <file>  Save the normalized listing JSON for offline reuse
  --skip-build           Reuse the existing viewer build (faster iteration)
`);
}

const log = (msg: string) => console.log(msg);
const step = (n: number, title: string) => log(`\n[${n}/5] ${title}`);

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input && !args.fixture) {
    printHelp();
    process.exit(1);
  }
  const t0 = Date.now();

  /* 1. fetch / load */
  step(1, "Fetching listing");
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
    // cache the normalized listing for offline runs
    const cacheDir = path.join(REPO_ROOT, ".cache", "listings");
    await fsp.mkdir(cacheDir, { recursive: true });
    await fsp.writeFile(path.join(cacheDir, `${listing.id}.json`), JSON.stringify(listing, null, 1));
  }
  if (args.saveFixture) {
    await fsp.mkdir(path.dirname(path.resolve(args.saveFixture)), { recursive: true });
    await fsp.writeFile(args.saveFixture, JSON.stringify(listing, null, 1));
    log(`  saved fixture → ${args.saveFixture}`);
  }

  /* 2. analyze */
  step(2, "Analyzing listing");
  const analysis = analyzeListing(listing);
  log(`  rooms: ${analysis.rooms.map((r) => `${r.name} (${r.w}×${r.d}m)`).join(", ")}`);
  log(
    `  key features: ${analysis.features.map((f) => f.label).join(", ") || "(none detected)"}`
  );
  log(
    `  style: ${analysis.palette.accent} accent${analysis.sqft ? ` · listing states ~${analysis.sqft} ft²` : ""}`
  );

  /* 3. scene spec */
  step(3, "Building 3D scene spec");
  const spec = buildSceneSpec(listing, analysis);
  log(
    `  ${spec.rooms.length} rooms · ${spec.walls.length} walls · ${spec.props.length} props · ${spec.hotspots.length} hotspots · ${spec.tour.length} tour steps`
  );

  /* 4. emit static site */
  step(4, "Rendering static site");
  const outDir = path.join(args.outRoot, spec.slug);
  if (args.skipBuild) {
    await fsp.mkdir(outDir, { recursive: true });
  } else {
    const tBuild = Date.now();
    await buildViewer(outDir);
    log(`  viewer built in ${((Date.now() - tBuild) / 1000).toFixed(1)}s`);
  }

  /* 5. photos + data */
  step(5, "Downloading photos & writing data");
  const urls = collectPhotoUrls(spec);
  const mapping = await downloadPhotos(urls, outDir, log);
  const localized = localizePhotos(spec, mapping);
  await fsp.writeFile(path.join(outDir, "listing.json"), JSON.stringify(localized, null, 1));
  await fsp.writeFile(
    path.join(outDir, ".nojekyll"),
    ""
  );
  log(`  ${mapping.size}/${urls.length} photos saved to photos/`);
  log(`  wrote listing.json (${(JSON.stringify(localized).length / 1024).toFixed(1)} KB)`);

  log(`\n✔ Done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  log(`  Site:   ${path.relative(process.cwd(), path.join(outDir, "index.html"))}`);
  log(`  Open:   cd ${path.relative(process.cwd(), outDir)} && python3 -m http.server 4173`);

  if (args.serve) {
    const server = startStaticServer(outDir, args.port);
    server.on("error", (err: any) => {
      console.error(`\nCould not start server on port ${args.port}: ${err.message}`);
      process.exit(1);
    });
    const url = `http://localhost:${args.port}/`;
    log(`  Serving at ${url} (Ctrl+C to stop)`);
    if (args.open && process.platform === "darwin") {
      spawn("open", [url], { stdio: "ignore", detached: true }).unref();
    }
  }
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
