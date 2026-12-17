/**
 * Mutable first-person input shared between the keyboard/D-pad handlers and
 * the camera rig (kept outside React state so per-frame reads are cheap).
 */
export const walkInput = {
  forward: false,
  back: false,
  left: false,
  right: false,
  sprint: false,
  lookDx: 0,
  lookDy: 0,
};

export function resetWalkInput() {
  walkInput.forward = false;
  walkInput.back = false;
  walkInput.left = false;
  walkInput.right = false;
  walkInput.sprint = false;
  walkInput.lookDx = 0;
  walkInput.lookDy = 0;
}

export function bindWalkKeys(): () => void {
  const down = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        walkInput.forward = true;
        e.preventDefault();
        break;
      case "KeyS":
      case "ArrowDown":
        walkInput.back = true;
        e.preventDefault();
        break;
      case "KeyA":
      case "ArrowLeft":
        walkInput.left = true;
        e.preventDefault();
        break;
      case "KeyD":
      case "ArrowRight":
        walkInput.right = true;
        e.preventDefault();
        break;
      case "ShiftLeft":
      case "ShiftRight":
        walkInput.sprint = true;
        break;
    }
  };
  const up = (e: KeyboardEvent) => {
    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        walkInput.forward = false;
        break;
      case "KeyS":
      case "ArrowDown":
        walkInput.back = false;
        break;
      case "KeyA":
      case "ArrowLeft":
        walkInput.left = false;
        break;
      case "KeyD":
      case "ArrowRight":
        walkInput.right = false;
        break;
      case "ShiftLeft":
      case "ShiftRight":
        walkInput.sprint = false;
        break;
    }
  };
  const blur = () => resetWalkInput();
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", blur);
  return () => {
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", blur);
    resetWalkInput();
  };
}
