# rental-3d

Turn an Airbnb listing URL into an interactive, approximated 3D walkthrough — built with **Next.js (App Router) + Bun**, React Three Fiber and a deterministic TypeScript pipeline.

**Live:** https://rental-3d.vercel.app/
**Vermont example:** https://rental-3d.vercel.app/listings/35160747-cozy-vermont-mini-house

> **Approximation, not a survey.** A listing gives photos, text and room tags — not a floor plan. The pipeline reads the listing, writes a plausible single-floor space program, furnishes it procedurally, puts the listing's real photos on the walls and in detail cards, and renders an explorable dollhouse scene. Room shapes and sizes are illustrative.

## Quick start

```bash
bun install
bun run dev            # http://localhost:3000  (paste any Airbnb URL on the home page)
```

The repo already contains the generated **Cozy Vermont mini-house** example:

- Spec: `data/listings/35160747-cozy-vermont-mini-house.json`
- Photos: `public/listings/35160747-cozy-vermont-mini-house/photos/`
- Route: `/listings/35160747-cozy-vermont-mini-house`

Generate another listing from the command line:

```bash
bun run generate https://www.airbnb.com/rooms/<id>
# offline / deterministic (uses the checked-in real fixture):
bun run generate --fixture fixtures/airbnb-35160747/listing.json
# save a fixture for another listing, then regenerate offline:
bun run generate https://www.airbnb.com/rooms/<id> --save-fixture fixtures/<id>/listing.json
```

`bun run generate` writes `data/listings/<slug>.json` + `public/listings/<slug>/photos/`; then open `/listings/<slug>` in `bun run dev` (or on the deployed site if the files are committed and pushed).

## Routes

| Route | What it does |
|---|---|
| `/` | Landing page: URL generator form + gallery of stored walkthroughs (statically rendered at build from `data/listings` and, if configured, Vercel Blob). |
| `/listings/[slug]` | The full-screen 3D walkthrough. Known slugs are pre-rendered via `generateStaticParams`; new slugs render on demand from storage. Metadata/OG title come from the listing. |
| `POST /api/generate` | Body `{ "url": "https://www.airbnb.com/rooms/…" }`. Fetches the listing, runs the pipeline, downloads photos, saves spec + photos to storage, returns `{ slug, url, title }`. Node runtime. |
| `/icon.svg` | App icon. |

### Offline generation vs. the input form

Both paths are supported — you do **not** have to pre-generate listings for the input form to work:

- **Input form (`/`) → `POST /api/generate`**: works locally (filesystem storage) and in production on Vercel (Vercel Blob storage, configured below). New listings get a permanent URL `/listings/<slug>` immediately.
- **Offline CLI (`bun run generate <url> --fixture …`)**: writes `data/listings/<slug>.json` + `public/listings/<slug>/photos/`; commit + push and the listing is pre-rendered at build and added to the home gallery. Good for deterministic/offline/batch runs and for listings you want in git.

### Storage

`src/lib/storage.ts` has two interchangeable backends:

- **Filesystem** (default, local/self-hosted): `data/listings/<slug>.json` and `public/listings/<slug>/photos/photo-XX.jpg`; stored photo URLs are `/listings/<slug>/photos/…`.
- **Vercel Blob** (automatic when `BLOB_READ_WRITE_TOKEN` is set): specs and photos are written with `@vercel/blob` under `listings/<slug>/`; stored photo URLs are the blob URLs. This is what makes the in-browser generator work on Vercel, where the serverless filesystem is read-only (writes fail with `ENOENT`/`EROFS` under `/var/task`).

This project's Vercel team has a public Blob store **`rental-3d-blob`** (region `iad1`, `store_psg4LRW4sWCK9rhA`) connected to the `rental-3d` project for Production, Preview and Development, which injects `BLOB_READ_WRITE_TOKEN` automatically.

If a deployment has neither writable disk nor `BLOB_READ_WRITE_TOKEN`, `POST /api/generate` returns a clear 503 explaining how to enable it; the pre-generated/committed walkthroughs still work.

## Architecture

```
src/
  app/
    layout.tsx, globals.css     Next root layout + home-site styles
    page.tsx                    Home: hero, generator form, listings gallery, how-it-works
    listings/[slug]/page.tsx    Server component: load spec → <Walkthrough spec> + metadata
    api/generate/route.ts       POST generator endpoint (Node runtime)
    not-found.tsx               Friendly 404
  components/GeneratorForm.tsx  Client form → POST /api/generate → router.push(/listings/<slug>)
  lib/
    storage.ts                  fs + Vercel Blob storage backends
    generate.ts                 analyze → scene → photos → localize → save
    listings.ts                 listListings(), coverPhoto(), stat helpers
  pipeline/
    cli.ts                      `bun run generate` (writes fs storage)
    fetch.ts                    page fetch → embedded deferred-state JSON → normalized Listing
    analyze.ts                  key-free heuristics → space program, features, photos, palette
    layout.ts                   deterministic floor plan → walls, doors, windows, doorways
    scene.ts                    props, hotspots, effects, cameras, walk spawns, tour
    emit.ts                     photo URL collection, in-memory download, localization
  shared/schema.ts              zod schemas: Listing, SceneSpec, walls/openings/props/hotspots/tour…
  viewer/                       "use client" React Three Fiber viewer (imported by the Next route)
    Walkthrough.tsx             Client root: loads store, dynamic-imports the canvas (ssr: false), overlays
    scene/ViewerScene.tsx       Canvas, sky dome, lighting, ground, clouds, fog
    scene/House.tsx             floors, ceilings, cut walls, windows, glass door, animated entrance door
    scene/Props.tsx             procedural furniture / fixtures / outdoor props
    scene/Effects.tsx           fire, steam, water, rings, air, glow, sparkles, leaves, ping, fireflies, spin
    scene/Hotspots.tsx          clickable 3D labels + compact pins
    scene/CameraRig.tsx         orbit controls, eased fly-to, first-person walk controller + collision
    ui/Overlays.tsx             landing, top bar, hints, room nav, detail card, tour, D-pad
    store.ts, walkInput.ts, textures.ts, styles.css
data/listings/                  generated SceneSpec JSON (committed for the example)
public/listings/<slug>/photos/  local listing photos (committed for the example)
fixtures/airbnb-35160747/       real listing snapshot: deferred-state.json + normalized listing.json
scripts/smoke.mjs               headless-Chrome end-to-end check (spawns `next start`)
tests/                          bun:test suites (fetch/parse, analysis, layout invariants, scene, emit)
```

## First example: Cozy Vermont mini-house (`35160747`)

Pulled live from [airbnb.com/rooms/35160747](https://www.airbnb.com/rooms/35160747): title, description, highlights, 36 tagged photos, 27 amenities in 12 groups, sleeping arrangement, host, rating (★4.98 · 317), location and stated size (~570 ft²).

Generated scene:

- **Rooms:** Living · Kitchen · Dining (5.6×4.6 m, open plan), Bedroom · Queen bed (3.5×3.2 m), Bathroom (2.5×2.2 m), Utility · Laundry (1.8×1.7 m), Backyard · Fire pit deck (6.2×3.6 m).
- **52 props** including kitchen run with sink/stove/shelf, fridge, coffee maker, dining table + chairs, sofa/armchair/coffee table/rug/bookshelf/lamp/plants, desk + laptop, queen bed + nightstands + wardrobe, glass shower, vanity, toilet, washer + dryer, fire pit + chairs, AC unit, keypad, framed photos, car, trees, stepping stones.
- **11 clickable hotspots, every one animated:**

| Hotspot | Effect |
|---|---|
| Kitchen | Steam rising from the coffee maker |
| Queen bed | Bedside lamp glow |
| Shower & bath | Shower water running |
| Washer & dryer | Drum spinning with laundry |
| High-speed Wi-Fi | Signal rings pulsing from the laptop |
| AC & heating | Air currents flowing from the mini-split |
| Self check-in | Front door swings open |
| Sculptural walls & built-ins | Sparkles around the plaster wall |
| Fire pit | Boosted flames + flickering firelight |
| Backyard & trees | Leaves drifting on the breeze (+ ambient fireflies) |
| Free parking | Location rings pulsing under the car |

Viewer features: landing page with real listing photos and stats; overview dollhouse with orbit/zoom/pan; featured labels + compact pins (other-room markers collapse while focused); smooth camera fly-to per hotspot; detail cards with live-effect chips and Prev/Next; room rail; guided 11-step tour with progress bar; first-person walk mode (WASD/arrows, drag to look, Shift to hurry, wall collision with open doorways, deck teleport, touch D-pad); help panel; mobile/portrait framing and 404 page.

### How the 3D scene adapts to each listing

Two small cabins should not produce the same dollhouse. The analyzer now reads more of the listing (photo room tags, amenities, description, dimensions, highlights) and the layout solver is seeded per listing:

| Signal | Effect on the 3D model |
|---|---|
| Photo room tags | `Laundry_room` tags create a Laundry room even when the description doesn't mention one; room photos are picked from matching tags; the main landscape `Exterior` photo is sampled for the exterior wall colour (via pure-JS JPEG sampling in `src/pipeline/imagePalette.ts`) |
| Sleeping arrangement | Primary bed type sets the bed's size + label (king vs queen vs double vs twin); a second bed in a described **loft** becomes a separate "Loft · Queen bed" room with its own hotspot |
| Stated size + dimensions | Interior floor area scales with the stated ft² (prefers an explicit "total of … sq. ft."); explicit dimensions like `16' x 24'` set the main room's aspect ratio; outdoor decks no longer shrink with interior scaling |
| Amenities + description | Wood-burning stove (or fireplace), TV, outdoor dining table + chairs, BBQ grill, telescope/stargazing, wrap-around cedar deck size, fast-Wi-Fi label from the amenity title, laundry room, half/extra bathroom counts, pool/hot tub, fireplace… |
| Style inference | Title/description keywords pick a style: `cabin` → painted board-and-batten exterior + whitewashed shiplap interior + cedar deck; `plaster` stays white plaster; also coastal / desert / brick-loft presets |
| Listing-seeded layout | A stable hash of listing id + title shuffles which sides of their neighbour rooms are placed on (decks stay camera-facing south), so similar cabins get different footprints while remaining compact and connected |

**Example — Cozy Vermont mini-house vs Little Apple Cabin** (both 1-bed/1-bath tiny homes for 2):

| | Cozy Vermont mini-house | Little Apple Cabin |
|---|---|---|
| Style / exterior | White sculptural plaster (plaster palette) | Cabin: navy board-and-batten `#4b5c7c` sampled from its exterior photo, whitewashed shiplap interior, warm cedar/leather accent |
| Shape | 570 ft², default proportions | 512 ft² total, main space 16' × 24' (aspect ≈ 1.5) |
| Rooms (6 vs 5) | Living·Kitchen·Dining, Bedroom, Bathroom, Utility, Backyard (no loft) | Living·Kitchen·Dining, Bedroom · King bed, **Loft · Queen bed**, Bathroom, Utility, **Wrap-around cedar deck** (7.4×4.2 m) |
| Signature props | Sculptural plaster feature, queen bed, no TV | **Wood-burning stove** with flue, **king bed + loft queen bed**, **TV**, **outdoor dining set**, **BBQ grill**, **telescope**, cedar deck, no wardrobe in the tiny bedroom |
| Hotspots | 11 | 13 (adds Loft · Queen bed, Smart TV & streaming, Wood-burning stove, Fast Wi-Fi – 106 Mbps, Laundry) |
| Footprint | Compact cluster with bedroom east, bath/utility north, deck south (16 walls) | T-shaped plan: bedrooms + bath/utility to the north/west, main in the centre, big deck south (20 walls) |

### Interactive objects (click things directly in the 3D scene)

Hovering an interactive object shows a pointer cursor; clicking it toggles its state (drag gestures are ignored). Hotspots that talk about an object switch on the same state, and turning an object off clears the matching card.

| Object | Interaction |
|---|---|
| Entrance door | Swings open/closed on its hinge (hotspot *Self check-in* opens it) |
| Interior doors (bedroom, bathroom, utility) | Standard open; click to swing closed and open again |
| Floor lamp / bedside table lamp | Toggle warm light, glowing shade and real point light off/on (bed hotspot turns the bedside lamp on) |
| Kitchen faucet | Toggle a running water stream and droplets into the sink |
| Fridge | Door swings open revealing lit shelves with groceries; closes again |
| Shower | Click the enclosure to run/stop the shower water (bath hotspot also starts it) |
| Washer & dryer | Click either machine to start/stop the spinning drum and cycle LED (laundry hotspot also starts it) |
| Coffee maker | Toggle on/off — LED and rising steam (kitchen hotspot also turns it on) |
| AC mini-split | Toggle airflow particles on/off (AC hotspot also turns it on) |
| Fire pit | Lit by default; click to extinguish/relight the flames, glow and flickering firelight (fire-pit hotspot relights it) |
| Wood-burning stove / fireplace | Click to light it up / put it out; the *Wood-burning stove* hotspot also lights it |
| TV | Click the screen to toggle it on/off; the *Smart TV & streaming* hotspot switches it on |

## CLI

```
bun run generate <airbnb-url> [options]

  --fixture <file>       Use a saved normalized listing JSON instead of fetching
  --out <dir>            Project root to write into (default: current directory)
  --save-fixture <file>  Save the fetched listing JSON for offline reuse
```

## Deploy (Vercel)

The Vercel project `rental-3d` is linked to `github.com/cbonoz/rental-3d`, production branch `main`. A push to `main` builds with Bun (`bun install` → `next build`) and deploys to:

- https://rental-3d.vercel.app/
- https://rental-3d.vercel.app/listings/35160747-cozy-vermont-mini-house

Environment in Vercel:

- `BLOB_READ_WRITE_TOKEN` — already provided by the connected public Blob store `rental-3d-blob` (Production, Preview, Development), so the home-page input form works on the live deployment: submitting a URL generates the walkthrough, uploads spec + photos to Blob, and redirects to `/listings/<slug>`. Without a Blob token, the form still works locally; in production it returns a clear message instead of a generic failure.
- `NEXT_PUBLIC_SITE_URL` — optional override for the canonical base URL used in metadata/OG images (defaults to `https://rental-3d.vercel.app`).

Ways to publish a listing:

1. **From the live site**: paste the Airbnb URL on https://rental-3d.vercel.app/ — the listing is saved to Blob and immediately available at `/listings/<slug>` (it appears in the home gallery after the next build/redeploy, which happens on the next push).
2. **Offline + push**: run `bun run generate <url>` locally, commit `data/listings/<slug>.json` + `public/listings/<slug>/photos/`, and push — the home gallery and listing route are pre-rendered at build time.

## Testing & verification

```bash
bun test                              # 32 tests across 5 files: fetch/parse, analysis, floor-plan invariants,
                                      # scene spec, emit, and listing-variation / image-palette tests
LIVE_AIRBNB_TEST=1 bun test           # also fetches the real listing live (opt-in, network)
bun run typecheck                     # tsc --noEmit (strict)
bun run build                         # next build (Turbopack)
bun run smoke                         # after build: starts `next start`, drives it in headless Chrome
```

`tests/variation.test.ts` guards the image/data-driven behaviour against regressions: cabin facts (512 ft², 16'×24', loft, king/queen beds, wood stove, TV, deck features), photo-sampled navy exterior colour from the real exterior photo, different footprints/hotspots/props vs. the Vermont example, wall interior/exterior face flags, and clean hotspot copy.

`bun run smoke` (Google Chrome; override with `CHROME_PATH`) runs **36 checks**: home hero/form/example card, navigation to `/listings/[slug]`, viewer landing, all 11 hotspot cards + effect chips, focus pin collapse, Esc, **direct object interactions** (clicking the swinging entrance door closed/open, hovering shows pointer cursor, clicking the bedside lamp off/on, faucet water on/off, fridge door open), walk movement + wall collision + deck teleport + exit, guided tour auto-advance/stop, help panel, unknown-slug 404, mobile home/landing/overview/detail/walk, and fails on any unexpected console/page/network error. Screenshots (including interaction shots) are written to `.smoke/`.

## Limitations & notes

- Single floor, rectangular rooms, stylized low-poly furniture — not photogrammetry or generated meshes.
- The analyzer is heuristic and tested on the Vermont mini-house; unusual listings (hotels, shared rooms, non-English text, multi-building compounds) may produce a simpler or less accurate program.
- Scraping Airbnb is subject to Airbnb's terms and bot protections; the generator is best-effort. Airbnb may also challenge requests from datacenter IPs (e.g. serverless functions), in which case the API returns a clear error and you can generate locally / from a fixture. Use for personal or demo purposes on listings you're entitled to use; photos belong to their owner/host.
- Not affiliated with or endorsed by Airbnb.
