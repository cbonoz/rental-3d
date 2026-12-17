# rental-3d

Turn an Airbnb listing URL into an interactive, approximated 3D walkthrough website — one command, one static folder.

```bash
pnpm install
pnpm generate https://www.airbnb.com/rooms/35160747
# → out/35160747-cozy-vermont-mini-house/
cd out/35160747-cozy-vermont-mini-house && python3 -m http.server 4173
# open http://localhost:4173
```

Or build and serve in one go: `pnpm generate <url> --serve --open`.

> **Approximation, not a survey.** The listing gives photos, text and room tags — not a floor plan. The pipeline reads the listing, writes a plausible single-floor space program, furnishes it procedurally, hangs the listing's real photos on the walls and in the detail cards, and renders an explorable dollhouse scene. Treat room shapes and sizes as illustrative.

## First example: Cozy Vermont mini-house (`35160747`)

Generated output: `out/35160747-cozy-vermont-mini-house/` (index.html + assets + listing.json + 10 local photos).

What it pulled from [the listing](https://www.airbnb.com/rooms/35160747):

| Listing detail | Source in page state |
|---|---|
| Title, summary, long description, highlights | `pdp.title`, `pdp.descriptions`, `pdp.highlights` |
| 36 photos with room tags (`Kitchen`, `Bedroom`, `Full_bathroom`, `Backyard`, `Exterior`, …) | `pdp.heroMedia.edges[].node.image` |
| 27 amenities in 12 groups (TV marked not included) | `pdp.amenities.seeAllAmenitiesGroups` |
| 2 guests · 1 bedroom · 1 bed · 1 bath · ★4.98 (317) · ~570 ft² | `pdp.overview`, `pdp.quality`, description |
| Sleeping arrangement (1 queen bed) | `pdp.sleepingArrangements` |
| Host Mark · Superhost · Pownal, Vermont | `pdp.hostInfo`, `pdp.location` |

What the generator built from it:

- **Rooms:** Living · Kitchen · Dining (5.6×4.6 m, open-plan), Bedroom · Queen bed (3.5×3.2 m), Bathroom (2.5×2.2 m), Utility · Laundry (1.8×1.7 m), Backyard · Fire pit deck (6.2×3.6 m).
- **52 props:** kitchen run with sink/stove/shelf, fridge, coffee maker, round dining table + chairs, sofa/armchair/coffee table/rug/bookshelf/lamp/plants, desk + laptop, queen bed + nightstands + wardrobe, glass shower with running water, vanity/mirror, toilet, washer + dryer, fire pit + Adirondack chairs, wall AC, keypad, photo frames, car, trees, stepping stones.
- **11 clickable hotspots, each with its own animation:**

| Hotspot | Triggered effect |
|---|---|
| Kitchen | Steam rising from the coffee maker |
| Queen bed | Bedside lamp glow |
| Shower & bath | Shower water running |
| Washer & dryer | Drum spinning with laundry |
| High-speed Wi-Fi | Signal rings pulsing from the laptop |
| AC & heating | Air currents flowing from the mini-split |
| Self check-in | Front door swings open on its hinge |
| Sculptural walls & built-ins | Sparkles around the plaster wall |
| Fire pit | Boosted flames + flickering firelight |
| Backyard & trees | Leaves drifting on the breeze (+ ambient fireflies) |
| Free parking | Location rings pulsing under the car |

- **11-step guided tour** (overview → each room → featured hotspots), a first-person **walk mode** (WASD + drag look, wall/doorway collision, D-pad on touch), room teleports, overview orbit controls, and a responsive landing/detail UI.

## CLI

```
pnpm generate <airbnb-url> [options]

  --fixture <file>       Use a saved normalized listing JSON instead of fetching
  --out <dir>            Output root (default: ./out)
  --serve                Serve the generated site after building
  --port <n>             Port for --serve (default 4173)
  --open                 Open the served site in the browser
  --save-fixture <file>  Save the fetched listing JSON for offline reuse
  --skip-build           Reuse the existing viewer build (faster iteration)
```

Examples:

```bash
# live URL
pnpm generate https://www.airbnb.com/rooms/35160747 --serve --open

# offline (checked-in real fixture, no network needed for the listing text)
pnpm generate --fixture fixtures/airbnb-35160747/listing.json

# save a fixture for another listing, then regenerate from it offline
pnpm generate https://www.airbnb.com/rooms/<id> --save-fixture fixtures/<id>/listing.json
```

The CLI prints each stage (fetch → analyze → scene → render → photos) with counts and timings. Normalized listings are also cached in `.cache/listings/<id>.json`.

## How it works

```
Airbnb URL
  │  src/pipeline/fetch.ts      fetch page → parse embedded data-deferred-state JSON → Normalized Listing
  ▼
Analyze
  │  src/pipeline/analyze.ts    key-free heuristics over text, amenities, highlights, photo tags
  │                             → space program (rooms + adjacency + sizes from stated ft²), feature list,
  │                               photos per room/hotspot, palette
  ▼
Layout
  │  src/pipeline/layout.ts     deterministic floor-plan solver: attach rooms to hinted neighbours,
  │                             grid-merge walls, spanning-tree doors, entrance, windows, glass door, doorways
  ▼
Scene
  │  src/pipeline/scene.ts      props per room, wall spots for frames/AC, hotspots with anchors/effects/
  │                             descriptions/cameras, walk spawns, guided tour, stats
  ▼
Emit
  │  src/pipeline/emit.ts       Vite build of the viewer → out/<slug>/ + listing.json + downloaded photos
  ▼
Static site (viewer: React 19 + React Three Fiber + drei + zustand)
```

- **No AI keys are required.** The analyzer is deterministic TypeScript; the same listing always produces the same layout. If a listing lacks a feature (no pool, no fireplace, no second bedroom), the generator only adds what it detects.
- **Fetching is best-effort.** The page's embedded `data-deferred-state-0` JSON carries the listing; if Airbnb serves a bot check or changes the shape, the CLI exits with a clear error and you can fall back to `--fixture`.
- **Photos are made local.** The scene references every photo by URL through the spec; the emit step downloads the referenced ones into `photos/photo-XX.jpg` and rewrites the spec so the output folder works offline and on any static host.
- **Web viewer features:**
  - Landing page with real listing photos, stats, highlights and Airbnb link.
  - Overview dollhouse with orbit / zoom / pan; labels for featured hotspots and compact pins for the rest.
  - Click a hotspot → smoothly eased camera fly-to, detail card (photo, description, live-effect chip, prev/next), and its animation. Other-room pins collapse to dots so the focused view stays readable.
  - Room rail with establishing shots; in walk mode it teleports between rooms.
  - Walk mode: first-person eye height, drag to look, WASD/arrows, Shift to hurry, collision against walls with open doorways, D-pad on touch, exit via button or Esc.
  - Guided tour: auto-advancing camera steps (overview → rooms → featured details) with progress bar, captions and Stop.
  - Help panel, keyboard Esc handling, loading/error states, portrait/mobile layout (establishing shots auto-pull back on narrow screens).

## Project layout

```
index.html, vite.config.ts, tsconfig.json, package.json
src/
  shared/schema.ts              zod schemas: Listing, SceneSpec, walls/openings/props/hotspots/tour…
  pipeline/
    cli.ts                      command line entry
    fetch.ts                    page fetch, deferred-state parsing, normalization
    analyze.ts                  listing → space program, features, photos, palette
    layout.ts                   deterministic floor plan → walls, doors, windows, doorways
    scene.ts                    floor plan + analysis → SceneSpec (props, hotspots, cameras, tour)
    emit.ts                     viewer build, photo download/localization, static server
  viewer/
    main.tsx, App.tsx, store.ts, walkInput.ts, styles.css, textures.ts
    scene/ViewerScene.tsx       canvas, sky dome, lighting, ground, clouds, fog
    scene/House.tsx             room floors/ceilings, walls with cut openings, windows, doors (animated entrance)
    scene/Props.tsx             procedural furniture/fixtures/outdoor library
    scene/Effects.tsx           fire, steam, water, rings, air, glow, sparkles, leaves, ping, fireflies, washer spin
    scene/Hotspots.tsx          clickable 3D labels + markers
    scene/CameraRig.tsx         orbit controls, eased fly-to transitions, walk controller + collision
    ui/Overlays.tsx             landing, top bar, hints, room nav, detail card, tour, D-pad
tests/                          vitest suites (fetch parsing, analysis, layout invariants, scene spec, emit)
fixtures/airbnb-35160747/       real listing snapshot: deferred-state.json + normalized listing.json
fixtures/airbnb-35160747/listing.json
```

## Testing & verification

```bash
pnpm test          # 23 tests: fetch/parse, analysis, floor-plan invariants, scene spec, emit helpers
pnpm typecheck     # tsc --noEmit (strict)
LIVE_AIRBNB_TEST=1 pnpm test   # also fetches the real listing (opt-in, network)
pnpm build         # builds the blank viewer (expects ./listing.json at runtime)
pnpm smoke         # headless Chrome end-to-end check of the generated example site
```

`pnpm smoke` (needs Google Chrome, path overridable via `CHROME_PATH`) drives the built site at `out/35160747-cozy-vermont-mini-house` in headless Chrome: landing, enter, all 11 hotspot cards + effect chips, Esc, walk movement + wall collision + deck teleport + exit, guided tour auto-advance/stop, help panel, mobile landing/overview/detail/walk checks, and fails on any console/page/network error. Screenshots land in `.smoke/`.

Latest verification:

- `LIVE_AIRBNB_TEST=1 pnpm test` → **23 passed** (22 offline + live fetch of the URL).
- `pnpm typecheck` → clean.
- `pnpm generate https://www.airbnb.com/rooms/35160747` → fetched live, 5 rooms · 16 walls · 52 props · 11 hotspots · 11 tour steps, 10/10 photos saved, ~1–2 s.
- `pnpm smoke` → **21/21 checks passed**, no console/page/network errors; screenshots in `.smoke/`.

## Limitations & notes

- Single floor; rooms are rectangles; decor/furniture are stylized low-poly primitives, not photogrammetry or generated meshes.
- The model is an interpretation of the listing text and tags. It is not a measured floor plan and is not affiliated with or endorsed by Airbnb or the host.
- Scraping Airbnb is subject to Airbnb's terms and bot protections; use this for personal or demo purposes on listings you're entitled to use, keep photos attributed/uncached beyond local demo use, and prefer fixtures/exported data where appropriate.
- The analyzer is heuristic (keyword/amenity/tag based) and tested on the Vermont mini-house. Unusual listings (hotels, shared rooms, multi-building compounds, non-English text) may produce a simpler or less accurate room program.
- LICENSING: listing photos belong to their owner/host; generated output keeps local copies only for demo convenience.

## Possible extensions

- Optional LLM/vision enrichment hook (provider-agnostic) for messier listings; the deterministic solver still owns all geometry.
- Stairs/multi-floor support, exterior facade styling, pool/exterior-specific props, pauses in the guided tour, hosted "paste URL → get site" wrapper.
