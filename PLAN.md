# rental-3d — Implementation Plan

## Goal

A CLI that takes an Airbnb listing URL and generates a self-contained static site: an interactive, approximated 3D walkthrough of the property with clickable amenities, smooth camera animations, and free navigation.

## Confirmed decisions

| Area | Decision |
|---|---|
| 3D fidelity | Procedural approximation: LLM/vision extracts structure, deterministic solver builds geometry, procedural furniture + real photo textures. No photogrammetry/splats. |
| Input | Airbnb listing URL, fetched server-side by the CLI. Also accepts a saved listing JSON fixture for dev/offline. |
| Scraping location | CLI (Node + headless browser). Static output; hosted wrapper deferred. |
| Output | One static site per listing in `out/<slug>/`, previewable locally and deployable to any static host. |
| Stack | TypeScript end to end. Viewer: React + React Three Fiber + drei + zustand. Tooling: Vite, zod, Playwright. |
| AI | Single provider chosen by env var (vision + text LLM), ~3–8 calls per listing. |
| Rooms | Core rooms (living, kitchen, main bedroom, bath) + key feature spaces mentioned in listing. Single floor. |
| Amenities | Extracted from listing text first, vision pass second. Clickable 3D hotspots as the primary interaction. |
| Assets | Listing photos downloaded into the output folder; used as textures/murals where they map cleanly. |
| Out of scope (v1) | Exterior/neighborhood, multi-floor, VR, accounts, batch generation, hosted web app. |

## Pipeline

```
Airbnb URL
  │
  ▼
1. Fetch        Playwright loads listing → normalized Listing
  │
  ▼
2. Analyze      Text LLM + vision pass → rooms, features, materials, hotspots
  │
  ▼
3. Layout       Deterministic floor-plan solver → room rectangles, doors, windows
  │
  ▼
4. Scene        Room meshes, procedural furniture, photo textures, hotspot anchors
  │
  ▼
5. Emit         Copy viewer build + listing data + photos → out/<slug>/
  │
  ▼
Static interactive site (index.html + assets + data.json + photos/)
```

### 1. Fetch (`pipeline/fetch`)

- Launch headless Chromium via Playwright, load the listing URL, dismiss locale/consent popups.
- Extract listing data from embedded state (Next.js payload / Apollo cache) first; fall back to DOM extraction (title, description, amenities, photo URLs, room counts).
- Normalize into a `Listing` schema validated with zod:
  - `title`, `url`, `location`, `description`, `amenities[]`, `photos[{url, caption?}]`, `bedrooms`, `bathrooms`, `propertyType`, `guests`.
- Download photos to a temp dir (dedupe, cap at ~30, keep order).
- Failure modes: blocked/redirected page, missing state blob, login wall → clear error plus `--fixture <file>` path for development.

### 2. Analyze (`pipeline/analyze`)

- **Text pass** (LLM, structured output):
  - Room list with likely contents/furniture, approximate relative sizes (small/medium/large), adjacency hints from the description (e.g. "open-plan kitchen", "en-suite").
  - Key/unique features (pool, hot tub, fireplace, sauna, view, outdoor kitchen, etc.) and which room they belong to.
  - Material/palette hints per room.
- **Vision pass** (batch photos, one call or a few):
  - Label each photo with its room type.
  - Detect visible amenities and their photo location (normalized x/y anchor).
  - Dominant colors per room for procedural materials.
- **Merge** into a `SceneSpec` (zod-validated): rooms, props, hotspots, palette, layout hints. LLM never emits coordinates or geometry — that's the solver's job.
- Retries and deterministic fallbacks (e.g. default room set + parsed amenities) when a call fails or returns invalid JSON.

### 3. Layout (`pipeline/layout`)

- Deterministic, seeded solver that turns room hints into a single-floor plan on a grid:
  - Rect packing / simple constraint solver placing rooms with adjacency preferred by hints; rooms without hints appended in a fixed priority order.
  - Door graph: spanning tree of adjacent rooms → door openings on shared walls; extra openings when rooms are "open-plan".
  - Windows on exterior walls per room type; wall thickness and ceiling height constants.
- Outputs world-space rectangles, opening list (doors/windows with positions), and an exterior hull.
- Fully unit-tested and independent of AI output quality.

### 4. Scene (`pipeline/scene` → `SceneSpec` JSON for the viewer)

- Rooms → walls (with openings), floor, ceiling; per-room procedural materials seeded from the extracted palette.
- Furniture/prop library keyed by room type and extracted props (sofa, table, bed, counters, island, shower, etc.); small set of stylized low-poly builders in code, no external model files.
- Photo textures: for rooms with clear photo matches, apply best photo crops as wall art / floors / backsplash where plausible; otherwise procedural.
- Hotspots: one per key amenity, anchored to the relevant prop/wall/window with an id, label, description, icon type, camera pose (computed to frame the anchor), and an optional effect (`water`, `fire`, `tv`, `glow`).
- Camera presets: per-room establishing shot + overview shot.

### 5. Emit (`pipeline/emit`)

- Output layout:
  ```
  out/<slug>/
    index.html
    assets/...        # built viewer
    listing.json      # SceneSpec + listing metadata
    photos/...        # local copies used by the scene
  ```
- Viewer app is built once with Vite; the CLI copies the build and injects per-listing data. Viewer loads `listing.json` at runtime, so no per-listing rebuild.
- `--serve` flag starts a local static server and opens the page.

## Viewer (`viewer/`)

Stack: React, React Three Fiber, drei, zustand, Vite. No heavy UI framework.

### Scene & navigation

- **Default mode: orbit** — damped orbit controls around the house, pre-computed good angles.
- **Clickable hotspots** (primary): floating labeled pills anchored in 3D. Hover shows tooltip; click smoothly flies the camera to the hotspot's camera pose (spring/damped interpolation, ~0.9s ease), opens a detail card, and triggers any effect.
- **Room navigation**: room chips/sidebar; click flies to the room's establishing shot.
- **Free roam**: toggle to first-person WASD (+ mouse look, touch joystick on mobile) for walking through doors; collision kept simple (room bounds + wall segments).
- **Guided tour** (stretch within v1 if time): "Play tour" sequences room shots + hotspots automatically with narration captions.
- **Detail card**: photo (if available), amenity name, extracted description, "Next / Back to overview" controls. Esc closes and returns to previous camera pose.

### Animations & polish

- Intro: camera fly-in from outside to overview, title overlay fades.
- Camera moves: single damped camera rig so every transition (hotspot, room, overview, free-roam toggle) uses the same easing.
- Ambient effects: animated water shader for pools/water, emissive flicker for fireplaces/string lights, subtle hotspot pulse, hover lift.
- Hotspot selection state and room highlight; optional day/night toggle (stretch).
- Loading screen with progress while assets decode; graceful placeholder if a photo fails.
- Performance: modest tri counts, texture downscaling for mobile, target smooth on a mid-range laptop and recent phones.

## Repo layout

```
PLAN.md
package.json
tsconfig.json
pipeline/
  cli.ts                 # entry: rental3d <url> [--fixture f] [--out dir] [--serve]
  fetch/airbnb.ts
  analyze/text.ts, vision.ts, merge.ts
  layout/floorplan.ts, openings.ts
  scene/props.ts, materials.ts, hotspots.ts, camera.ts
  emit/site.ts
  schema/listing.ts, scenespec.ts
  util/{llm.ts, images.ts, slug.ts}
  __tests__/             # fixtures + solver/merge tests
viewer/
  index.html
  src/main.tsx, App.tsx
  src/scene/{House.tsx, Room.tsx, Prop.tsx, Hotspot.tsx, Effects.tsx, CameraRig.tsx}
  src/ui/{Overlay.tsx, DetailCard.tsx, RoomNav.tsx, Tour.tsx}
  src/state/store.ts
fixtures/
  sample-listing.json, sample-photos/, sample-scenespec.json
out/                     # gitignored
```

## Milestones

1. **M0 — Scaffold**: repo config, schemas, fixtures, CLI skeleton, viewer boots with a hardcoded `SceneSpec`.
2. **M1 — Fetch**: Playwright listing extraction + photo downloader, verified against a live listing and the fixture. Manual JSON fallback.
3. **M2 — Analyze**: text + vision passes producing a valid `SceneSpec` from the fixture; merge logic + tests.
4. **M3 — Layout & Scene**: deterministic floor-plan solver and scene builder; viewer renders generated house with props, materials, hotspots.
5. **M4 — Interactions**: hotspot fly-to + detail cards + effects, room nav, WASD free roam, camera rig, mobile touch.
6. **M5 — Emit & polish**: static site output, `--serve`, loading/intro, visual polish, end-to-end run on 2–3 real listings, README.

## Definition of done (MVP)

- `rental3d <airbnb-url>` (or fixture) produces `out/<slug>/` that opens as a static site.
- Site shows an approximated single-floor home with the core rooms + key features, populated with furniture and real-photo textures where available.
- Key amenities are clickable hotspots that fly the camera, open a detail card, and trigger a fitting animation.
- Room navigation, overview, and WASD free roam all work with smooth transitions; usable on desktop and mobile.
- Failures (blocked scrape, bad LLM output, missing photo) degrade gracefully with a visible message, never a blank page.
- Unit tests cover the schema, layout solver, and scene merge; one end-to-end fixture test.

## Risks & mitigations

- **Airbnb scraping is brittle and likely against ToS**: isolate all scraping in one module, keep fixtures as the primary test path, support pasted/exported listing JSON, treat scraping as best-effort.
- **LLM output inconsistency**: strict zod schemas, deterministic layout solver owns all geometry, fallback room set on failure.
- **Photos not usable as textures**: only use them where the vision pass marks a clean mapping; otherwise procedural materials. Always copy locally so output works offline.
- **AI cost/latency**: cap photo count, batch vision calls, cache analysis keyed by listing id.
- **Scope creep in viewer polish**: ship hotspot/room navigation first; tour mode, day/night, minimap are stretch items.

## Open questions (non-blocking)

- Preferred AI provider/key once implementation starts (interface is provider-agnostic via env var).
- Whether to add a hosted "paste URL → get site" wrapper after MVP.
