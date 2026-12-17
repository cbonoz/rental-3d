import { Html } from "@react-three/drei";
import type { SceneSpec } from "../../shared/schema.ts";
import { useViewer } from "../store.ts";

export function Hotspots({ spec }: { spec: SceneSpec }) {
  const phase = useViewer((s) => s.phase);
  const selected = useViewer((s) => s.selectedHotspotId);
  const viewMode = useViewer((s) => s.viewMode);
  const selectHotspot = useViewer((s) => s.selectHotspot);
  const stopTour = useViewer((s) => s.stopTour);

  if (phase === "landing") return null;
  const focusRoomId = selected
    ? spec.hotspots.find((h) => h.id === selected)?.roomId ?? null
    : null;

  return (
    <group>
      {spec.hotspots.map((h) => {
        const [x, y, z] = h.position;
        const active = selected === h.id;
        const otherRoom = Boolean(focusRoomId && h.roomId !== focusRoomId && !active);
        return (
          <group key={h.id}>
            <mesh position={[x, y, z]}>
              <sphereGeometry args={[active ? 0.055 : 0.034, 14, 14]} />
              <meshStandardMaterial
                color={active ? "#ffd88a" : "#ffffff"}
                emissive={active ? "#ffb347" : "#000000"}
                emissiveIntensity={active ? 0.95 : 0}
                roughness={0.35}
              />
            </mesh>
            <Html
              position={[x, y + 0.24, z]}
              center
              zIndexRange={[30, 10]}
              className={`hotspot-anchor${viewMode === "walk" ? " is-walk" : ""}`}
              style={{ pointerEvents: "none" }}
            >
              <button
                type="button"
                className={`hotspot-pill${active ? " is-active" : ""}${h.featured ? "" : " is-compact"}${otherRoom ? " is-other-room" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  stopTour();
                  selectHotspot(h.id);
                }}
                aria-label={`${h.label}: ${h.category}`}
                title={h.label}
              >
                <span className="hotspot-icon" aria-hidden="true">
                  {h.icon}
                </span>
                <span className="hotspot-text">{h.label}</span>
              </button>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
