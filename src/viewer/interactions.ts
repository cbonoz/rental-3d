import { useMemo } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useViewer } from "./store";

/** Current on/off state of an interactive object (falls back to a default). */
export function useObjectOn(key: string, defaultOn = false): boolean {
  return useViewer((s) => s.objects[key] ?? defaultOn);
}

/**
 * Pointer handlers that make a mesh/group directly clickable/tappable:
 * toggles the object's state and shows a pointer cursor on hover.
 * Drags (orbit / look gestures) are ignored via `event.delta`.
 */
export function useInteract(key: string, defaultOn = false) {
  const gl = useThree((s) => s.gl);
  const toggleObject = useViewer((s) => s.toggleObject);
  return useMemo(
    () => ({
      onClick: (e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 8) return;
        e.stopPropagation();
        toggleObject(key, defaultOn);
      },
      onPointerOver: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        gl.domElement.style.cursor = "pointer";
      },
      onPointerOut: () => {
        gl.domElement.style.cursor = "";
      },
    }),
    [gl, key, defaultOn, toggleObject]
  );
}
