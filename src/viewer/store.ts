import { create } from "zustand";
import type {
  CameraPose,
  EffectType,
  SceneSpec,
  Vec3,
} from "../shared/schema";

export type ViewMode = "orbit" | "walk";

export interface ActiveEffect {
  type: EffectType;
  position: Vec3;
  hotspotId: string;
}

export interface CameraRequest {
  seq: number;
  pose: CameraPose;
  /** true when the request should teleport the first-person walker */
  walk: boolean;
}

interface ViewerState {
  spec: SceneSpec | null;
  phase: "landing" | "exploring";
  viewMode: ViewMode;
  selectedHotspotId: string | null;
  activeEffect: ActiveEffect | null;
  cameraRequest: CameraRequest;
  tourActive: boolean;
  tourIndex: number;
  hintsOpen: boolean;
  /**
   * Interactive object states toggled by clicking things in the 3D scene.
   * Keys: `door:<openingId>`, `lamp:<propId>`, `faucet`, `fridge`, `shower`,
   * `washer`, `coffee`, `ac`, `firepit`. Missing keys fall back to per-object
   * defaults in the components (e.g. interior doors open, entrance door closed).
   */
  objects: Record<string, boolean>;

  /** Load a listing's scene and reset the viewer to its landing state. */
  loadSpec: (spec: SceneSpec) => void;
  startExploring: () => void;
  requestCamera: (pose: CameraPose, walk?: boolean) => void;
  selectHotspot: (id: string) => void;
  /** Toggle an interactive object (door, lamp, faucet, fridge, …). */
  toggleObject: (key: string, defaultOn?: boolean) => void;
  clearSelection: () => void;
  goToRoom: (roomId: string) => void;
  goOverview: () => void;
  stepHotspot: (dir: 1 | -1) => void;
  enterWalk: (roomId?: string) => void;
  exitWalk: () => void;
  startTour: () => void;
  stopTour: () => void;
  setTourIndex: (i: number) => void;
  setHintsOpen: (open: boolean) => void;
}

let seq = 0;
const IDENTITY_POSE: CameraPose = { position: [5, 5, 5], target: [0, 0, 0] };

const spawnPose = (
  spawn: { position: Vec3; yaw: number }
): CameraPose => ({
  position: [spawn.position[0], 1.55, spawn.position[2]],
  // slightly lower target gives a natural, gently downward gaze
  target: [
    spawn.position[0] - Math.sin(spawn.yaw) * 2,
    1.15,
    spawn.position[2] - Math.cos(spawn.yaw) * 2,
  ],
});

export const useViewer = create<ViewerState>((set, get) => ({
  spec: null,
  phase: "landing",
  viewMode: "orbit",
  selectedHotspotId: null,
  activeEffect: null,
  cameraRequest: { seq: 0, pose: IDENTITY_POSE, walk: false },
  tourActive: false,
  tourIndex: 0,
  hintsOpen: false,
  objects: {},

  loadSpec: (spec) =>
    set({
      spec,
      phase: "landing",
      viewMode: "orbit",
      selectedHotspotId: null,
      activeEffect: null,
      tourActive: false,
      tourIndex: 0,
      hintsOpen: false,
      objects: {},
      cameraRequest: { seq: ++seq, pose: spec.cameras.overview, walk: false },
    }),

  startExploring: () => {
    const spec = get().spec;
    if (!spec) return;
    set({
      phase: "exploring",
      cameraRequest: { seq: ++seq, pose: spec.cameras.overview, walk: false },
    });
  },

  requestCamera: (pose, walk = false) =>
    set({ cameraRequest: { seq: ++seq, pose, walk } }),

  selectHotspot: (id) => {
    const spec = get().spec;
    if (!spec) return;
    const h = spec.hotspots.find((x) => x.id === id);
    if (!h) return;

    // A hotspot may switch on the interactive object it talks about, so the
    // animation is driven by the same state as a direct click on that object.
    const objects = { ...get().objects };
    const pos = h.effect.position ?? h.position;
    switch (h.effect.type) {
      case "steam":
        objects.coffee = true;
        break;
      case "water":
        if (h.id === "bathroom") objects.shower = true;
        break;
      case "spin":
        objects.washer = true;
        break;
      case "air":
        objects.ac = true;
        break;
      case "screen":
        objects.tv = true;
        break;
      case "door": {
        const door = spec.walls.flatMap((w) => w.openings).find((o) => o.entrance);
        if (door) objects[`door:${door.id}`] = true;
        break;
      }
      case "glow": {
        let best: { id: string } | null = null;
        let bestDist = Infinity;
        for (const p of spec.props) {
          if (p.kind !== "floorLamp" && p.kind !== "tableLamp") continue;
          const d = Math.hypot(p.x - pos[0], p.z - pos[2]);
          if (d < bestDist) {
            bestDist = d;
            best = p;
          }
        }
        if (best && bestDist < 1.4) objects[`lamp:${best.id}`] = true;
        break;
      }
      case "fire":
        if (h.id === "fire-pit") objects.firepit = true;
        else if (h.id === "fireplace") objects.fireplace = true;
        break;
    }

    set({
      viewMode: "orbit",
      selectedHotspotId: id,
      activeEffect: {
        type: h.effect.type,
        position: pos,
        hotspotId: id,
      },
      objects,
      cameraRequest: { seq: ++seq, pose: h.camera, walk: false },
    });
  },

  toggleObject: (key, defaultOn = false) => {
    const s = get();
    const nextValue = !(s.objects[key] ?? defaultOn);
    const objects = { ...s.objects, [key]: nextValue };
    let selectedHotspotId = s.selectedHotspotId;
    let activeEffect = s.activeEffect;

    // If the user switches off the object behind the currently open card,
    // close the card so the card's effect label stays truthful.
    if (!nextValue && s.activeEffect) {
      const t = s.activeEffect.type;
      const relevant =
        (key.startsWith("door:") && t === "door") ||
        (key.startsWith("lamp:") && t === "glow") ||
        (key === "coffee" && t === "steam") ||
        (key === "shower" && t === "water") ||
        (key === "washer" && t === "spin") ||
        (key === "ac" && t === "air") ||
        (key === "tv" && t === "screen") ||
        (key === "firepit" && t === "fire" && s.selectedHotspotId === "fire-pit") ||
        (key === "fireplace" && t === "fire" && s.selectedHotspotId === "fireplace");
      if (relevant) {
        selectedHotspotId = null;
        activeEffect = null;
      }
    }
    set({ objects, selectedHotspotId, activeEffect });
  },

  clearSelection: () => set({ selectedHotspotId: null, activeEffect: null }),

  goToRoom: (roomId) => {
    const { spec, viewMode } = get();
    if (!spec) return;
    if (viewMode === "walk") {
      const spawn = spec.cameras.walkSpawns[roomId];
      if (spawn) {
        set({
          selectedHotspotId: null,
          activeEffect: null,
          cameraRequest: { seq: ++seq, pose: spawnPose(spawn), walk: true },
        });
      }
      return;
    }
    const pose = spec.cameras.rooms[roomId];
    if (!pose) return;
    set({
      tourActive: false,
      selectedHotspotId: null,
      activeEffect: null,
      cameraRequest: { seq: ++seq, pose, walk: false },
    });
  },

  goOverview: () => {
    const spec = get().spec;
    if (!spec) return;
    set({
      viewMode: "orbit",
      tourActive: false,
      selectedHotspotId: null,
      activeEffect: null,
      cameraRequest: { seq: ++seq, pose: spec.cameras.overview, walk: false },
    });
  },

  stepHotspot: (dir) => {
    const spec = get().spec;
    if (!spec || spec.hotspots.length === 0) return;
    const cur = get().selectedHotspotId;
    const idx = spec.hotspots.findIndex((h) => h.id === cur);
    const next =
      idx < 0
        ? dir > 0
          ? 0
          : spec.hotspots.length - 1
        : (idx + dir + spec.hotspots.length) % spec.hotspots.length;
    get().selectHotspot(spec.hotspots[next].id);
  },

  enterWalk: (roomId) => {
    const spec = get().spec;
    if (!spec) return;
    const enclosed = spec.rooms.filter((r) => r.enclosed && spec.cameras.walkSpawns[r.id]);
    const pick =
      (roomId && spec.cameras.walkSpawns[roomId] ? roomId : null) ??
      (get().selectedHotspotId
        ? spec.hotspots.find((h) => h.id === get().selectedHotspotId)?.roomId
        : null) ??
      enclosed[0]?.id ??
      spec.rooms[0]?.id;
    const spawn = pick ? spec.cameras.walkSpawns[pick] : undefined;
    if (!spawn) return;
    set({
      viewMode: "walk",
      tourActive: false,
      selectedHotspotId: null,
      activeEffect: null,
      cameraRequest: { seq: ++seq, pose: spawnPose(spawn), walk: true },
    });
  },

  exitWalk: () => {
    const spec = get().spec;
    if (!spec) return;
    set({
      viewMode: "orbit",
      selectedHotspotId: null,
      activeEffect: null,
      cameraRequest: { seq: ++seq, pose: spec.cameras.overview, walk: false },
    });
  },

  startTour: () => {
    const spec = get().spec;
    if (!spec || spec.tour.length === 0) return;
    set({
      viewMode: "orbit",
      tourActive: true,
      tourIndex: 0,
      selectedHotspotId: null,
      activeEffect: null,
    });
  },

  stopTour: () => set({ tourActive: false }),

  setTourIndex: (i) => set({ tourIndex: i }),

  setHintsOpen: (open) => set({ hintsOpen: open }),
}));
