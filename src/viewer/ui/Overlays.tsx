import { useEffect, useMemo } from "react";
import type { EffectType, RoomType, SceneSpec } from "../../shared/schema";
import { useViewer } from "../store";
import { walkInput } from "../walkInput";

const ROOM_ICON: Record<RoomType, string> = {
  main: "🏡",
  living: "🛋️",
  kitchen: "🍳",
  dining: "🍽️",
  bedroom: "🛏️",
  bathroom: "🚿",
  utility: "🧺",
  outdoor: "🌲",
};

const EFFECT_HINT: Record<EffectType, string | null> = {
  fire: "Flames dancing",
  water: "Shower running",
  steam: "Coffee's brewing",
  rings: "Signal pulsing",
  air: "Air flowing",
  spin: "Washer spinning",
  door: "Front door unlocking",
  glow: "Lamp switched on",
  shimmer: "Signature detail sparkling",
  leaves: "Leaves drifting on the breeze",
  ping: "Parking spot pinned",
  screen: "TV switched on",
  none: null,
};

function photoPool(spec: SceneSpec): string[] {
  const out: string[] = [];
  const push = (p?: string) => {
    if (p && !out.includes(p)) out.push(p);
  };
  for (const p of spec.photos) push(p.file);
  for (const rm of spec.rooms) push(rm.photo);
  for (const h of spec.hotspots) push(h.photo);
  return out;
}

/* ------------------------------------------------------------------ */
/* Landing                                                             */
/* ------------------------------------------------------------------ */

export function Landing({ spec }: { spec: SceneSpec }) {
  const phase = useViewer((s) => s.phase);
  const startExploring = useViewer((s) => s.startExploring);
  if (phase !== "landing") return null;
  const photos = photoPool(spec).slice(0, 3);
  const rating = spec.stats.find((s) => s.label === "Rating");
  return (
    <div className="landing">
      <div className="landing-panel">
        <div className="brand">
          <span className="brand-mark">◈</span> rental<span>·</span>3d
        </div>
        <div className="eyebrow">Interactive 3D walkthrough</div>
        <h1 className="landing-title">{spec.title}</h1>
        <p className="landing-sub">
          <span className="pin">📍</span> {spec.subtitle}
          {rating && <span className="rating-chip">★ {rating.value}</span>}
        </p>
        {spec.summary && <p className="landing-summary">{spec.summary}</p>}
        <div className="stat-row">
          {spec.stats
            .filter((s) => s.label !== "Rating")
            .slice(0, 7)
            .map((s) => (
              <div className="stat" key={s.label}>
                <span className="stat-value">{s.value}</span>
                <span className="stat-label">{s.label}</span>
              </div>
            ))}
        </div>
        {spec.highlights.length > 0 && (
          <ul className="landing-highlights">
            {spec.highlights.slice(0, 4).map((h) => (
              <li key={h.title}>
                <strong>{h.title}</strong>
                <span>{h.body}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="landing-actions">
          <button type="button" className="btn btn-primary btn-hero" onClick={startExploring}>
            Explore in 3D <span aria-hidden="true">→</span>
          </button>
          <a className="btn btn-link" href={spec.links.airbnb} target="_blank" rel="noreferrer">
            View listing on Airbnb ↗
          </a>
        </div>
        <p className="landing-interactive">
          ✋ Interactive inside: click doors, lamps, the faucet, fridge, shower, washer, TV, AC,
          stove and fire pit to use them.
        </p>
        <p className="landing-foot">
          Approximate 3D model generated from the listing's text, amenities and room tags — an
          interpretation, not a measured floor plan.
        </p>
      </div>
      <div className="landing-gallery" aria-hidden="true">
        {photos.map((src, i) => (
          <div className={`landing-photo lp-${i}`} key={src}>
            <img src={src} alt="" />
          </div>
        ))}
        {photos.length === 0 && <div className="landing-photo lp-0 placeholder" />}
        <div className="landing-gallery-caption">Real listing photos · click the labels inside to explore</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Top bar                                                             */
/* ------------------------------------------------------------------ */

export function TopBar({ spec }: { spec: SceneSpec }) {
  const phase = useViewer((s) => s.phase);
  const viewMode = useViewer((s) => s.viewMode);
  const tourActive = useViewer((s) => s.tourActive);
  const hintsOpen = useViewer((s) => s.hintsOpen);
  const goOverview = useViewer((s) => s.goOverview);
  const startTour = useViewer((s) => s.startTour);
  const stopTour = useViewer((s) => s.stopTour);
  const enterWalk = useViewer((s) => s.enterWalk);
  const exitWalk = useViewer((s) => s.exitWalk);
  const setHintsOpen = useViewer((s) => s.setHintsOpen);
  if (phase !== "exploring") return null;

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <span className="brand-mark">◈</span>
          <div>
            <div className="topbar-name">{spec.title}</div>
            <div className="topbar-loc">{spec.location}</div>
          </div>
        </div>
        <nav className="topbar-actions" aria-label="Walkthrough controls">
          <button
            type="button"
            className="btn btn-glass"
            onClick={() => {
              stopTour();
              goOverview();
            }}
          >
            <span aria-hidden="true">⌂</span> Overview
          </button>
          <button
            type="button"
            className={`btn btn-glass${tourActive ? " is-on" : ""}`}
            onClick={() => (tourActive ? stopTour() : startTour())}
          >
            <span aria-hidden="true">{tourActive ? "■" : "▶"}</span>{" "}
            {tourActive ? "Stop tour" : "Guided tour"}
          </button>
          {viewMode === "walk" ? (
            <button type="button" className="btn btn-accent" onClick={exitWalk}>
              <span aria-hidden="true">✕</span> Exit walk
            </button>
          ) : (
            <button type="button" className="btn btn-accent" onClick={() => enterWalk()}>
              <span aria-hidden="true">🚶</span> Walk through
            </button>
          )}
          <button
            type="button"
            className={`btn btn-glass btn-icon${hintsOpen ? " is-on" : ""}`}
            aria-label="About this walkthrough"
            onClick={() => setHintsOpen(!hintsOpen)}
          >
            ?
          </button>
        </nav>
      </header>
      {hintsOpen && (
        <div className="hints-panel">
          <button
            type="button"
            className="hints-close"
            aria-label="Close"
            onClick={() => setHintsOpen(false)}
          >
            ✕
          </button>
          <h4>How to explore</h4>
          <ul>
            <li>
              <b>Click a labeled hotspot</b> to fly over, read about it and trigger its animation.
            </li>
            <li>
              <b>Click things directly</b> — doors swing open/closed, lamps switch on/off, and the
              faucet, fridge, shower, washer, coffee maker, TV, AC, wood stove and fire pit all
              respond.
            </li>
            <li>
              <b>Drag</b> to orbit · <b>scroll / pinch</b> to zoom · <b>right-drag</b> (or two fingers)
              to pan.
            </li>
            <li>
              <b>Guided tour</b> plays through every room and featured detail automatically.
            </li>
            <li>
              <b>Walk through</b> drops you inside in first person: <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd> or arrows to move, drag to look, <kbd>Shift</kbd> to go faster.
            </li>
            <li>
              <kbd>Esc</kbd> closes a detail card or leaves walk mode.
            </li>
          </ul>
          <p className="hints-note">
            This walkthrough is an <b>approximation</b> built from the listing details of{" "}
            <a href={spec.links.airbnb} target="_blank" rel="noreferrer">
              {spec.title}
            </a>
            . Room shapes, sizes and furnishings are illustrative — always confirm with the listing.
          </p>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Room navigation                                                     */
/* ------------------------------------------------------------------ */

export function RoomNav({ spec }: { spec: SceneSpec }) {
  const phase = useViewer((s) => s.phase);
  const selected = useViewer((s) => s.selectedHotspotId);
  const viewMode = useViewer((s) => s.viewMode);
  const goToRoom = useViewer((s) => s.goToRoom);
  const goOverview = useViewer((s) => s.goOverview);
  const stopTour = useViewer((s) => s.stopTour);
  if (phase !== "exploring") return null;
  const activeRoom = selected ? spec.hotspots.find((h) => h.id === selected)?.roomId : null;

  return (
    <aside className="room-nav" aria-label="Rooms">
      <div className="room-nav-label">{viewMode === "walk" ? "Teleport to room" : "Rooms"}</div>
      <button
        type="button"
        className={`room-btn${!activeRoom ? " is-active" : ""}`}
        onClick={() => {
          stopTour();
          goOverview();
        }}
      >
        <span className="room-ico" aria-hidden="true">🏠</span>
        <span>Overview</span>
      </button>
      {spec.rooms.map((rm) => (
        <button
          type="button"
          key={rm.id}
          className={`room-btn${activeRoom === rm.id ? " is-active" : ""}`}
          onClick={() => {
            stopTour();
            goToRoom(rm.id);
          }}
        >
          <span className="room-ico" aria-hidden="true">{ROOM_ICON[rm.type]}</span>
          <span>{rm.name}</span>
        </button>
      ))}
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Detail card                                                         */
/* ------------------------------------------------------------------ */

export function DetailCard({ spec }: { spec: SceneSpec }) {
  const selected = useViewer((s) => s.selectedHotspotId);
  const viewMode = useViewer((s) => s.viewMode);
  const selectHotspot = useViewer((s) => s.selectHotspot);
  const clearSelection = useViewer((s) => s.clearSelection);
  const requestCamera = useViewer((s) => s.requestCamera);
  const stepHotspot = useViewer((s) => s.stepHotspot);
  const stopTour = useViewer((s) => s.stopTour);

  const h = selected ? spec.hotspots.find((x) => x.id === selected) : undefined;
  if (!h || viewMode !== "orbit") return null;
  const room = spec.rooms.find((r) => r.id === h.roomId);
  const idx = spec.hotspots.findIndex((x) => x.id === h.id);
  const photo = h.photo ?? room?.photo;
  const hint = EFFECT_HINT[h.effect.type];

  const close = () => {
    stopTour();
    clearSelection();
    requestCamera(spec.cameras.overview);
  };

  return (
    <article className="detail-card" key={h.id}>
      <div className="detail-media">
        {photo ? (
          <img src={photo} alt={h.label} />
        ) : (
          <div className="detail-media-fallback" aria-hidden="true">
            {h.icon}
          </div>
        )}
        <button type="button" className="detail-close" aria-label="Close details" onClick={close}>
          ✕
        </button>
        <div className="detail-media-tags">
          <span className="chip chip-solid">{h.category}</span>
          {hint && <span className="chip chip-live">✦ {hint}</span>}
        </div>
      </div>
      <div className="detail-body">
        <div className="detail-kicker">
          {h.icon} {room ? `in ${room.name}` : "Featured detail"}
        </div>
        <h3 className="detail-title">{h.label}</h3>
        <p className="detail-desc">{h.description}</p>
        <div className="detail-actions">
          <button type="button" className="btn btn-ghost" onClick={() => stepHotspot(-1)}>
            ← Prev
          </button>
          <span className="detail-count">
            {idx + 1} / {spec.hotspots.length}
          </span>
          <button type="button" className="btn btn-accent-soft" onClick={() => stepHotspot(1)}>
            Next →
          </button>
        </div>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Guided tour controller + bar                                        */
/* ------------------------------------------------------------------ */

const TOUR_STEP_MS = 5600;

export function TourController({ spec }: { spec: SceneSpec }) {
  const tourActive = useViewer((s) => s.tourActive);
  const tourIndex = useViewer((s) => s.tourIndex);

  useEffect(() => {
    if (!tourActive) return;
    const step = spec.tour[tourIndex];
    if (!step) {
      useViewer.getState().stopTour();
      return;
    }
    const st = useViewer.getState();
    if (step.hotspotId) {
      // selectHotspot keeps the tour active; it flies the camera and triggers effects
      st.selectHotspot(step.hotspotId);
    } else {
      st.clearSelection();
      st.requestCamera(step.pose);
    }
    const timer = window.setTimeout(() => {
      const cur = useViewer.getState();
      if (!cur.tourActive) return;
      if (cur.tourIndex + 1 < spec.tour.length) cur.setTourIndex(cur.tourIndex + 1);
      else cur.stopTour();
    }, TOUR_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [tourActive, tourIndex, spec]);

  return null;
}

export function TourBar({ spec }: { spec: SceneSpec }) {
  const tourActive = useViewer((s) => s.tourActive);
  const tourIndex = useViewer((s) => s.tourIndex);
  const stopTour = useViewer((s) => s.stopTour);
  if (!tourActive) return null;
  const step = spec.tour[tourIndex];
  if (!step) return null;

  return (
    <div className="tour-bar" role="status" aria-live="polite">
      <div className="tour-progress-track">
        <div className="tour-progress-fill" key={tourIndex} style={{ animationDuration: `${TOUR_STEP_MS}ms` }} />
      </div>
      <div className="tour-content">
        <div className="tour-meta">
          <span className="tour-step">
            Tour · {tourIndex + 1} / {spec.tour.length}
          </span>
          <span className="tour-title">{step.title}</span>
        </div>
        <p className="tour-caption">{step.caption}</p>
        <button type="button" className="btn btn-ghost tour-stop" onClick={stopTour}>
          Stop tour
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Walk-mode D-pad                                                     */
/* ------------------------------------------------------------------ */

function HoldButton({
  label,
  dir,
  className,
}: {
  label: string;
  dir: "forward" | "back" | "left" | "right";
  className: string;
}) {
  const press = (v: boolean) => (e: React.PointerEvent) => {
    e.preventDefault();
    walkInput[dir] = v;
  };
  return (
    <button
      type="button"
      className={`dpad-btn ${className}`}
      aria-label={dir}
      onPointerDown={press(true)}
      onPointerUp={press(false)}
      onPointerLeave={press(false)}
      onPointerCancel={press(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
}

export function WalkControls({ spec }: { spec: SceneSpec }) {
  const viewMode = useViewer((s) => s.viewMode);
  const phase = useViewer((s) => s.phase);
  const exitWalk = useViewer((s) => s.exitWalk);
  const spawned = useMemo(() => spec.rooms.length > 0, [spec]);
  if (phase !== "exploring" || viewMode !== "walk" || !spawned) return null;
  return (
    <>
      <div className="walk-hint">
        <b>Walk mode</b> · drag to look · <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd> to move · <kbd>Shift</kbd> to hurry · doorways are open
        <button type="button" className="walk-exit" onClick={exitWalk}>
          Exit
        </button>
      </div>
      <div className="dpad" aria-label="Move">
        <HoldButton label="▲" dir="forward" className="dpad-up" />
        <HoldButton label="◀" dir="left" className="dpad-left" />
        <HoldButton label="▼" dir="back" className="dpad-down" />
        <HoldButton label="▶" dir="right" className="dpad-right" />
      </div>
    </>
  );
}
