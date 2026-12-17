import * as THREE from "three";
import type { Palette } from "../shared/schema";

const baseCache = new Map<string, HTMLCanvasElement>();

function makeCanvas(key: string, size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void) {
  const hit = baseCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  draw(ctx, size);
  baseCache.set(key, c);
  return c;
}

function toTexture(canvas: HTMLCanvasElement, rx: number, ry: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  return t;
}

/** Deterministic pseudo random for repeatable textures. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amount)));
  return `#${c.getHexString()}`;
}

export function woodFloorTexture(base: string, rx: number, ry: number): THREE.CanvasTexture {
  const canvas = makeCanvas(`wood:${base}`, 512, (ctx, s) => {
    const rand = rng(11);
    const planks = 8;
    const ph = s / planks;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      ctx.fillStyle = shade(base, (rand() - 0.5) * 0.07);
      ctx.fillRect(0, y, s, ph);
      // grain
      for (let g = 0; g < 26; g++) {
        ctx.strokeStyle = `rgba(60,35,15,${0.04 + rand() * 0.05})`;
        ctx.lineWidth = 1;
        const gy = y + rand() * ph;
        const gx = rand() * s;
        const len = 40 + rand() * 160;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.bezierCurveTo(gx + len * 0.3, gy + (rand() - 0.5) * 3, gx + len * 0.6, gy + (rand() - 0.5) * 3, gx + len, gy);
        ctx.stroke();
      }
      // plank seam
      ctx.fillStyle = "rgba(50,30,15,0.28)";
      ctx.fillRect(0, y, s, 1.5);
      // staggered end joints
      const joint = ((i * 173 + 70) % s + s) % s;
      ctx.fillRect(joint, y, 1.5, ph);
    }
  });
  return toTexture(canvas, rx, ry);
}

export function tileTexture(rx: number, ry: number): THREE.CanvasTexture {
  const canvas = makeCanvas("tile", 256, (ctx, s) => {
    const n = 4;
    const ts = s / n;
    const rand = rng(23);
    ctx.fillStyle = "#cfd3d1";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = shade("#eef0ec", (rand() - 0.5) * 0.05);
        ctx.fillRect(i * ts + 2, j * ts + 2, ts - 4, ts - 4);
        ctx.strokeStyle = "rgba(160,170,165,0.25)";
        ctx.strokeRect(i * ts + 4, j * ts + 4, ts - 8, ts - 8);
      }
    }
  });
  return toTexture(canvas, rx, ry);
}

export function deckTexture(base: string, rx: number, ry: number): THREE.CanvasTexture {
  const canvas = makeCanvas(`deck:${base}`, 512, (ctx, s) => {
    const rand = rng(41);
    const planks = 10;
    const pw = s / planks;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < planks; i++) {
      ctx.fillStyle = shade(base, (rand() - 0.5) * 0.09);
      ctx.fillRect(i * pw, 0, pw, s);
      for (let g = 0; g < 20; g++) {
        ctx.strokeStyle = `rgba(40,25,10,${0.05 + rand() * 0.05})`;
        ctx.beginPath();
        const gx = i * pw + rand() * pw;
        const gy = rand() * s;
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + (rand() - 0.5) * 4, gy + 50 + rand() * 120);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(30,20,10,0.35)";
      ctx.fillRect(i * pw, 0, 2, s);
    }
  });
  return toTexture(canvas, rx, ry);
}

export function grassTexture(base = "#7f9a6b", rx = 60, ry = 60): THREE.CanvasTexture {
  const canvas = makeCanvas(`grass:${base}`, 512, (ctx, s) => {
    const rand = rng(7);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 5000; i++) {
      const l = (rand() - 0.5) * 0.16;
      ctx.fillStyle = shade(base, l);
      const x = rand() * s;
      const y = rand() * s;
      ctx.fillRect(x, y, 2 + rand() * 2, 1 + rand() * 3);
    }
  });
  return toTexture(canvas, rx, ry);
}

export function rugTexture(accent: string, soft: string): THREE.CanvasTexture {
  const canvas = makeCanvas(`rug:${accent}:${soft}`, 256, (ctx, s) => {
    ctx.fillStyle = soft;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, s - 28, s - 28);
    ctx.lineWidth = 3;
    ctx.strokeRect(32, 32, s - 64, s - 64);
    ctx.globalAlpha = 0.18;
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = accent;
      ctx.fillRect(52 + i * 18, 48, 6, s - 96);
    }
    ctx.globalAlpha = 1;
  });
  return toTexture(canvas, 1, 1);
}

export function booksTexture(): THREE.CanvasTexture {
  const canvas = makeCanvas("books", 256, (ctx, s) => {
    const rand = rng(99);
    const palette = ["#8c5b3f", "#c7a36b", "#3f6b55", "#a44a3f", "#d9d2c0", "#4a5d7a", "#b98b4e"];
    ctx.fillStyle = "#2d2a26";
    ctx.fillRect(0, 0, s, s);
    let x = 6;
    while (x < s - 14) {
      const w = 10 + Math.floor(rand() * 16);
      const h = 70 + rand() * 70;
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.fillRect(x, s - h - 20, w - 2, h);
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(x + 2, s - h - 8, w - 6, 3);
      x += w;
    }
  });
  return toTexture(canvas, 1, 1);
}

/* ------------------------------------------------------------------ */
/* Exterior / interior wall materials                                  */
/* ------------------------------------------------------------------ */

export interface WallMaterials {
  interior: THREE.MeshStandardMaterial;
  exterior: THREE.MeshStandardMaterial;
  trim: string;
}

/** Vertical board-and-batten siding (painted exterior boards). */
function sidingTexture(color: string, rx: number, ry: number): THREE.CanvasTexture {
  const canvas = makeCanvas(`siding:${color}`, 512, (ctx, s) => {
    const rand = rng(17);
    const boards = 8;
    const bw = s / boards;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < boards; i++) {
      ctx.fillStyle = shade(color, (rand() - 0.5) * 0.05);
      ctx.fillRect(i * bw, 0, bw, s);
      for (let g = 0; g < 8; g++) {
        ctx.strokeStyle = `rgba(0,0,0,${0.03 + rand() * 0.03})`;
        ctx.beginPath();
        const gx = i * bw + rand() * bw;
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx + (rand() - 0.5) * 3, s);
        ctx.stroke();
      }
      // batten strip on the right edge of each board
      ctx.fillStyle = shade(color, -0.07);
      ctx.fillRect((i + 1) * bw - 6, 0, 6, s);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect((i + 1) * bw - 8, 0, 2, s);
    }
  });
  return toTexture(canvas, rx, ry);
}

/** Whitewashed horizontal shiplap / plank interior wall. */
function shiplapTexture(color: string, rx: number, ry: number): THREE.CanvasTexture {
  const canvas = makeCanvas(`shiplap:${color}`, 512, (ctx, s) => {
    const rand = rng(29);
    const planks = 8;
    const ph = s / planks;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      ctx.fillStyle = shade(color, (rand() - 0.5) * 0.035);
      ctx.fillRect(0, y, s, ph);
      for (let g = 0; g < 10; g++) {
        ctx.strokeStyle = `rgba(90,65,40,${0.03 + rand() * 0.035})`;
        ctx.beginPath();
        const gy = y + rand() * ph;
        const gx = rand() * s;
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + 60 + rand() * 160, gy + (rand() - 0.5) * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(60,45,30,0.22)";
      ctx.fillRect(0, y + ph - 2, s, 2);
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(0, y, s, 1.5);
      // occasional vertical joint
      if (i % 2 === 1) {
        ctx.fillStyle = "rgba(60,45,30,0.15)";
        ctx.fillRect(((i * 173) % s), y, 1.5, ph);
      }
    }
  });
  return toTexture(canvas, rx, ry);
}

function brickTexture(color: string, rx: number, ry: number): THREE.CanvasTexture {
  const canvas = makeCanvas(`brick:${color}`, 512, (ctx, s) => {
    const rand = rng(53);
    ctx.fillStyle = "#cfc8bc";
    ctx.fillRect(0, 0, s, s);
    const rows = 10;
    const bh = s / rows;
    const bw = s / 4;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let x = -bw; x < s + bw; x += bw) {
        ctx.fillStyle = shade(color, (rand() - 0.5) * 0.09);
        ctx.fillRect(x + off + 3, r * bh + 3, bw - 6, bh - 6);
      }
    }
  });
  return toTexture(canvas, rx, ry);
}

/**
 * Wall materials for the listing's style. Exterior faces use the sampled /
 * style exterior colour (wood siding for cabin-style homes, plaster, brick);
 * interior faces use plaster or whitewashed shiplap for cabin-style homes.
 */
export function createWallMaterials(palette: Palette): WallMaterials {
  const style = palette.wallStyle ?? "plaster";
  const interiorColor = palette.interiorWall ?? palette.plaster;
  const exteriorColor = palette.exteriorWall ?? palette.plaster;
  const trim = palette.exteriorTrim ?? "#f6f3ec";
  if (style === "wood") {
    return {
      interior: new THREE.MeshStandardMaterial({
        map: shiplapTexture(interiorColor, 1.4, 1.4),
        roughness: 0.9,
      }),
      exterior: new THREE.MeshStandardMaterial({
        map: sidingTexture(exteriorColor, 1.4, 1.0),
        roughness: 0.85,
      }),
      trim,
    };
  }
  if (style === "brick") {
    return {
      interior: new THREE.MeshStandardMaterial({ color: interiorColor, roughness: 0.94 }),
      exterior: new THREE.MeshStandardMaterial({
        map: brickTexture(exteriorColor, 2.0, 1.0),
        roughness: 0.92,
      }),
      trim,
    };
  }
  return {
    interior: new THREE.MeshStandardMaterial({ color: interiorColor, roughness: 0.94 }),
    exterior: new THREE.MeshStandardMaterial({ color: exteriorColor, roughness: 0.93 }),
    trim,
  };
}

export function blanketTexture(accent: string): THREE.CanvasTexture {
  const canvas = makeCanvas(`blanket:${accent}`, 128, (ctx, s) => {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    for (let i = 0; i < s; i += 16) ctx.fillRect(0, i, s, 5);
  });
  return toTexture(canvas, 1, 1);
}
