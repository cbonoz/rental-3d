import { useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { SceneSpec } from "../../shared/schema";
import { useViewer } from "../store";
import { bindWalkKeys, resetWalkInput, walkInput } from "../walkInput";

const EYE = 1.55;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Walk-mode collision: rooms (inset), doorways, deck, and the surrounding lawn. */
export function allowedWalkPosition(spec: SceneSpec, x: number, z: number): boolean {
  const PAD = 0.27;
  const inRoom = (rm: { x: number; z: number; w: number; d: number }, pad: number) =>
    x > rm.x + pad && x < rm.x + rm.w - pad && z > rm.z + pad && z < rm.z + rm.d - pad;
  let insideEnclosed = false;
  for (const rm of spec.rooms) {
    if (!rm.enclosed) continue;
    if (x > rm.x && x < rm.x + rm.w && z > rm.z && z < rm.z + rm.d) insideEnclosed = true;
  }
  if (insideEnclosed) {
    for (const rm of spec.rooms) if (rm.enclosed && inRoom(rm, PAD)) return true;
    for (const d of spec.doorways) {
      if (
        x > d.x - d.w / 2 - 0.06 &&
        x < d.x + d.w / 2 + 0.06 &&
        z > d.z - d.d / 2 - 0.06 &&
        z < d.z + d.d / 2 + 0.06
      ) {
        return true;
      }
    }
    return false;
  }
  // outdoors: the deck and the lawn around the house
  for (const rm of spec.rooms) {
    if (!rm.enclosed && inRoom(rm, 0.22)) return true;
  }
  const cx = (spec.bounds.minX + spec.bounds.maxX) / 2;
  const cz = (spec.bounds.minZ + spec.bounds.maxZ) / 2;
  const rx = (spec.bounds.maxX - spec.bounds.minX) / 2 + 7;
  const rz = (spec.bounds.maxZ - spec.bounds.minZ) / 2 + 7;
  return ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 < 1;
}

/** True for the overview and per-room establishing shots (not hotspot close-ups). */
function isEstablishingPose(spec: SceneSpec, pose: { position: number[]; target: number[] }): boolean {
  const eq = (p: { position: number[]; target: number[] }) =>
    p.position.every((v, i) => Math.abs(v - pose.position[i]) < 1e-6) &&
    p.target.every((v, i) => Math.abs(v - pose.target[i]) < 1e-6);
  if (eq(spec.cameras.overview)) return true;
  return Object.values(spec.cameras.rooms).some(eq);
}

interface FlyState {
  active: boolean;
  t: number;
  dur: number;
  fromPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toPos: THREE.Vector3;
  toTarget: THREE.Vector3;
}

export function CameraRig({ spec }: { spec: SceneSpec }) {
  const { camera, gl } = useThree();
  const controls = useRef<any>(null);
  const phase = useViewer((s) => s.phase);
  const viewMode = useViewer((s) => s.viewMode);
  const cameraRequest = useViewer((s) => s.cameraRequest);

  const isWalk = viewMode === "walk";
  const isWalkRef = useRef(isWalk);
  isWalkRef.current = isWalk;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const fly = useRef<FlyState>({
    active: false,
    t: 0,
    dur: 1,
    fromPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
  });
  const walkPos = useRef(new THREE.Vector3());
  const walkYaw = useRef(0);
  const walkPitch = useRef(0);
  const dragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const lastSeq = useRef(cameraRequest.seq);
  const tmpTarget = useRef(new THREE.Vector3());

  /* initial camera pose: high intro shot, disabled controls on the landing */
  useLayoutEffect(() => {
    camera.position.set(...spec.cameras.intro.position);
    camera.rotation.order = "YXZ";
    const c = controls.current;
    if (c) {
      c.target.set(...spec.cameras.overview.target);
      c.enabled = false;
      c.update();
    }
    camera.lookAt(new THREE.Vector3(...spec.cameras.intro.target));
    // small debug handle for automated smoke tests / console poking
    const project = (x: number, y: number, z: number) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      const rect = gl.domElement.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
      };
    };
    (window as any).__viewerDebug = {
      camera,
      walkPos,
      walkYaw,
      getControls: () => controls.current,
      store: useViewer,
      project,
    };
  }, [camera, gl, spec]);

  /* landing: keep orbit disabled */
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (phase === "landing") c.enabled = false;
  }, [phase]);

  /* react to requested camera poses (hotspot fly-to, room nav, overview, tour) */
  useEffect(() => {
    if (cameraRequest.seq === lastSeq.current) return;
    lastSeq.current = cameraRequest.seq;
    const c = controls.current;
    if (isWalkRef.current) {
      // teleport the first-person walker
      const p = cameraRequest.pose;
      walkPos.current.set(p.position[0], EYE, p.position[2]);
      const dx = p.target[0] - p.position[0];
      const dz = p.target[2] - p.position[2];
      walkYaw.current = Math.atan2(-dx, -dz);
      walkPitch.current = clamp(
        Math.atan2(p.target[1] - p.position[1], Math.hypot(dx, dz) || 1e-3),
        -1.15,
        1.15
      );
      fly.current.active = false;
      camera.rotation.order = "YXZ";
      if (c) c.enabled = false;
      return;
    }
    const fromTarget = c
      ? c.target.clone()
      : new THREE.Vector3(...spec.cameras.overview.target);
    const toPos = new THREE.Vector3(...cameraRequest.pose.position);
    const toTarget = new THREE.Vector3(...cameraRequest.pose.target);
    // On portrait screens, pull establishing shots back so the whole scene fits.
    const aspect = (camera as THREE.PerspectiveCamera).aspect || 1.6;
    if (aspect < 1.05 && isEstablishingPose(spec, cameraRequest.pose)) {
      const f = clamp(1.15 / aspect, 1, 3.1);
      toPos.sub(toTarget).multiplyScalar(f).add(toTarget);
    }
    const dist = camera.position.distanceTo(toPos);
    fly.current = {
      active: true,
      t: 0,
      dur: clamp(dist * 0.07, 0.75, 1.8),
      fromPos: camera.position.clone(),
      fromTarget,
      toPos,
      toTarget,
    };
    if (c) c.enabled = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraRequest.seq]);

  /* keyboard + drag-look while walking */
  useEffect(() => {
    if (!isWalk) return;
    const unbind = bindWalkKeys();
    const el = gl.domElement;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      dragging.current = true;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      el.setPointerCapture?.(e.pointerId);
      el.classList.add("is-dragging");
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging.current) return;
      const dx = e.clientX - lastPointer.current.x;
      const dy = e.clientY - lastPointer.current.y;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      walkInput.lookDx += dx * 0.0042;
      walkInput.lookDy += dy * 0.0032;
    };
    const onUp = (e: PointerEvent) => {
      dragging.current = false;
      el.releasePointerCapture?.(e.pointerId);
      el.classList.remove("is-dragging");
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    return () => {
      unbind();
      resetWalkInput();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.classList.remove("is-dragging");
      dragging.current = false;
    };
  }, [isWalk, gl]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const c = controls.current;

    /* ---------- first-person walk mode ---------- */
    if (isWalkRef.current) {
      walkYaw.current -= walkInput.lookDx;
      walkPitch.current = clamp(walkPitch.current - walkInput.lookDy, -1.15, 1.15);
      walkInput.lookDx = 0;
      walkInput.lookDy = 0;

      const yaw = walkYaw.current;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const mf = (walkInput.forward ? 1 : 0) - (walkInput.back ? 1 : 0);
      const mr = (walkInput.right ? 1 : 0) - (walkInput.left ? 1 : 0);
      let mx = fx * mf + rx * mr;
      let mz = fz * mf + rz * mr;
      const mlen = Math.hypot(mx, mz);
      if (mlen > 1e-4) {
        mx /= mlen;
        mz /= mlen;
        const speed = (walkInput.sprint ? 3.3 : 1.9) * dt;
        const nx = walkPos.current.x + mx * speed;
        const nz = walkPos.current.z + mz * speed;
        if (allowedWalkPosition(spec, nx, walkPos.current.z)) walkPos.current.x = nx;
        if (allowedWalkPosition(spec, walkPos.current.x, nz)) walkPos.current.z = nz;
      }
      camera.position.set(walkPos.current.x, EYE, walkPos.current.z);
      camera.rotation.order = "YXZ";
      camera.rotation.set(walkPitch.current, walkYaw.current, 0, "YXZ");
      return;
    }

    /* ---------- landing drift ---------- */
    if (phaseRef.current === "landing") {
      const base = spec.cameras.intro;
      const t = state.clock.elapsedTime;
      const ang = Math.sin(t * 0.1) * 0.14;
      const ox = base.position[0] - base.target[0];
      const oz = base.position[2] - base.target[2];
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      camera.position.set(
        base.target[0] + ox * cos + oz * sin,
        base.position[1] + Math.sin(t * 0.35) * 0.12,
        base.target[2] - ox * sin + oz * cos
      );
      camera.lookAt(base.target[0], base.target[1], base.target[2]);
      return;
    }

    /* ---------- orbit fly-to transition ---------- */
    const f = fly.current;
    if (f.active) {
      f.t += dt;
      const k = easeInOutCubic(clamp(f.t / f.dur, 0, 1));
      camera.position.lerpVectors(f.fromPos, f.toPos, k);
      // add a gentle arc so long moves feel lifted rather than linear
      camera.position.y += Math.sin(Math.PI * k) * Math.min(0.6, f.fromPos.distanceTo(f.toPos) * 0.05);
      tmpTarget.current.lerpVectors(f.fromTarget, f.toTarget, k);
      camera.lookAt(tmpTarget.current);
      if (c) c.target.copy(tmpTarget.current);
      if (f.t >= f.dur) {
        f.active = false;
        camera.position.copy(f.toPos);
        camera.lookAt(f.toTarget);
        if (c) {
          c.target.copy(f.toTarget);
          c.enabled = true;
          c.update();
        }
      }
      return;
    }

    /* ---------- regular orbit controls ---------- */
    if (c) {
      if (phaseRef.current === "exploring" && !c.enabled) c.enabled = true;
      if (c.enabled) c.update();
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.55}
      zoomSpeed={0.75}
      panSpeed={0.7}
      minDistance={1.2}
      maxDistance={36}
      maxPolarAngle={Math.PI * 0.492}
    />
  );
}
