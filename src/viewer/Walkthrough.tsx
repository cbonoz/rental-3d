"use client";

import { useEffect, useLayoutEffect } from "react";
import dynamic from "next/dynamic";
import type { SceneSpec } from "../shared/schema";
import { useViewer } from "./store";
import {
  DetailCard,
  Landing,
  RoomNav,
  TopBar,
  TourBar,
  TourController,
  WalkControls,
} from "./ui/Overlays";

// WebGL only exists in the browser: load the R3F canvas client-side only.
const ViewerScene = dynamic(
  () => import("./scene/ViewerScene").then((m) => m.ViewerScene),
  {
    ssr: false,
    loading: () => (
      <div className="boot">
        <div className="boot-spinner" />
        <p className="boot-title">Building your walkthrough…</p>
        <p className="boot-sub">Loading rooms, furniture and listing photos</p>
      </div>
    ),
  }
);

export default function Walkthrough({ spec }: { spec: SceneSpec }) {
  /* Reset viewer state + theme synchronously before paint whenever the listing changes */
  useLayoutEffect(() => {
    useViewer.getState().loadSpec(spec);
    const root = document.documentElement;
    root.style.setProperty("--accent", spec.palette.accent);
    root.style.setProperty("--accent-soft", spec.palette.accentSoft);
    root.style.setProperty("--ink", spec.palette.ink);
    root.style.setProperty("--muted", spec.palette.muted);
    document.title = `${spec.title} · 3D walkthrough`;
  }, [spec]);

  /* Lock page scrolling while the full-viewport walkthrough is mounted */
  useEffect(() => {
    document.body.classList.add("walkthrough-active");
    return () => document.body.classList.remove("walkthrough-active");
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

  return (
    <>
      <ViewerScene key={spec.slug} spec={spec} />
      <TourController key={`tour-${spec.slug}`} spec={spec} />
      <TopBar spec={spec} />
      <RoomNav spec={spec} />
      <DetailCard spec={spec} />
      <TourBar spec={spec} />
      <WalkControls spec={spec} />
      <Landing spec={spec} />
    </>
  );
}
