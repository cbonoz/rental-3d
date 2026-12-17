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

  /** Load a listing's scene and reset the viewer to its landing state. */
  loadSpec: (spec: SceneSpec) => void;
  startExploring: () => void;
  requestCamera: (pose: CameraPose, walk?: boolean) => void;
  selectHotspot: (id: string) => void;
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
    set({
      viewMode: "orbit",
      selectedHotspotId: id,
      activeEffect: {
        type: h.effect.type,
        position: h.effect.position ?? h.position,
        hotspotId: id,
      },
      cameraRequest: { seq: ++seq, pose: h.camera, walk: false },
    });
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
