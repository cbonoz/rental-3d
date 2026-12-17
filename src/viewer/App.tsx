import { useEffect, useState } from "react";
import { SceneSpecSchema, type SceneSpec } from "../shared/schema.ts";
import { useViewer } from "./store.ts";
import { ViewerScene } from "./scene/ViewerScene.tsx";
import {
  DetailCard,
  Landing,
  RoomNav,
  TopBar,
  TourBar,
  TourController,
  WalkControls,
} from "./ui/Overlays.tsx";

type Status = "loading" | "ready" | "error";

export default function App() {
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState("");
  const spec = useViewer((s) => s.spec);

  useEffect(() => {
    let cancelled = false;
    fetch("./listing.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} while loading listing.json`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const parsed: SceneSpec = SceneSpecSchema.parse(data);
        const root = document.documentElement;
        root.style.setProperty("--accent", parsed.palette.accent);
        root.style.setProperty("--accent-soft", parsed.palette.accentSoft);
        root.style.setProperty("--ink", parsed.palette.ink);
        root.style.setProperty("--muted", parsed.palette.muted);
        document.title = `${parsed.title} · 3D walkthrough`;
        useViewer.getState().setSpec(parsed);
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(String(err?.message ?? err));
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* Global shortcuts: Esc closes cards / exits walk / stops the tour */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const st = useViewer.getState();
      if (st.phase !== "exploring" || !st.spec) return;
      if (st.hintsOpen) {
        st.setHintsOpen(false);
      } else if (st.tourActive) {
        st.stopTour();
      } else if (st.viewMode === "walk") {
        st.exitWalk();
      } else if (st.selectedHotspotId) {
        st.clearSelection();
        st.requestCamera(st.spec.cameras.overview);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (status === "loading") {
    return (
      <div className="boot">
        <div className="boot-spinner" />
        <p className="boot-title">Building your walkthrough…</p>
        <p className="boot-sub">Loading rooms, furniture and listing photos</p>
      </div>
    );
  }

  if (status === "error" || !spec) {
    return (
      <div className="boot">
        <div className="boot-emoji">🏚️</div>
        <p className="boot-title">Couldn't load the walkthrough</p>
        <p className="boot-sub">{error}</p>
        <p className="boot-sub">
          Make sure this folder is served over HTTP (for example{" "}
          <code>python3 -m http.server 4173</code>) so <code>listing.json</code> can be fetched.
        </p>
      </div>
    );
  }

  return (
    <>
      <ViewerScene spec={spec} />
      <TourController spec={spec} />
      <TopBar spec={spec} />
      <RoomNav spec={spec} />
      <DetailCard spec={spec} />
      <TourBar spec={spec} />
      <WalkControls spec={spec} />
      <Landing spec={spec} />
    </>
  );
}
