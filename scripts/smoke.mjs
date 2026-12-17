#!/usr/bin/env node
/**
 * End-to-end smoke test for the Next.js app.
 *
 *   bun run build && bun run smoke [--port 4196]
 *
 * Starts `next start`, drives the home page and the Vermont walkthrough in
 * headless Google Chrome (CHROME_PATH overrides the browser binary), saves
 * screenshots to .smoke/, and exits non-zero on any failed check or page /
 * console / network error.
 */
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = path.join(ROOT, ".smoke");
fs.mkdirSync(OUT, { recursive: true });

const LISTING_SLUG = "35160747-cozy-vermont-mini-house";
const args = process.argv.slice(2);
let port = 4196;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--port") port = parseInt(args[++i], 10);
}
const BASE = `http://localhost:${port}`;
const LISTING_URL = `${BASE}/listings/${LISTING_SLUG}`;
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

if (!fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.error("No production build found. Run `bun run build` first.");
  process.exit(1);
}
if (!fs.existsSync(path.join(ROOT, "data", "listings", `${LISTING_SLUG}.json`))) {
  console.error(`Missing data/listings/${LISTING_SLUG}.json. Run: bun run generate --fixture fixtures/airbnb-35160747/listing.json`);
  process.exit(1);
}

/* ------------------------- start next server ------------------------- */
const nextBin = path.join(ROOT, "node_modules", ".bin", "next");
const server = spawn(nextBin, ["start", "-p", String(port)], {
  cwd: ROOT,
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, NODE_ENV: "production" },
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d.toString()));
server.stderr.on("data", (d) => (serverLog += d.toString()));

async function waitForServer() {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`next start exited early:\n${serverLog}`);
    try {
      const res = await fetch(`${BASE}/`, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return;
    } catch {
      /* not ready yet */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for next start on ${BASE}\n${serverLog}`);
}

async function shutdown(code) {
  try {
    server.kill("SIGTERM");
  } catch {
    /* ignore */
  }
  try {
    await browser.close();
  } catch {
    /* ignore */
  }
  process.exit(code);
}

let browser = null;
try {
  await waitForServer();
} catch (err) {
  console.error(String(err));
  try {
    server.kill("SIGTERM");
  } catch {}
  process.exit(1);
}

/* ------------------------------ helpers ------------------------------ */
const results = [];
const ok = (name, pass, extra = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
};
const errors = [];
const watch = (page, tag = "") => {
  page.on("pageerror", (e) => errors.push(`${tag}PAGEERROR: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${tag}CONSOLE ERROR: ${m.text()}`);
  });
  page.on("requestfailed", (r) => errors.push(`${tag}REQFAILED ${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(`${tag}HTTP ${r.status()} ${r.url()}`);
  });
};

browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--window-size=1440,900"],
});

try {
  /* ------------------------------ desktop ------------------------------ */
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page);
  const stored = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "listings", `${LISTING_SLUG}.json`), "utf8"));

  /* home page */
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.waitForSelector(".home");
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, "home.png") });
  ok("home page renders hero, generator form and live example card", (await page.locator(".home-title").isVisible()) && (await page.locator(".gen-form").isVisible()) && (await page.locator(".cards-grid .card").count()) >= 1);
  const heroImg = await page.locator(".hero-card img").evaluate((el) => ({ src: el.getAttribute("src"), w: el.naturalWidth })).catch(() => null);
  ok("home hero shows the Vermont cover photo", Boolean(heroImg && heroImg.src.includes("/listings/") && heroImg.w > 0), heroImg ? heroImg.src : "no image");

  /* navigate to the walkthrough via the listing card */
  await page.locator(".cards-grid .card").first().click();
  await page.waitForURL(`**/listings/${LISTING_SLUG}`);
  await page.waitForSelector(".landing");
  await page.waitForTimeout(1800);
  ok("listing card navigates to /listings/[slug] and renders the viewer landing", page.url().endsWith(`/listings/${LISTING_SLUG}`));
  await page.screenshot({ path: path.join(OUT, "landing.png") });

  const brandBox = await page.locator(".brand").boundingBox();
  const eyebrowBox = await page.locator(".eyebrow").boundingBox();
  ok("landing brand + eyebrow stacked", brandBox && eyebrowBox && eyebrowBox.y > brandBox.y + brandBox.height - 2);
  const imgs = await page.locator(".landing-photo img").evaluateAll((els) => els.map((e) => ({ src: e.getAttribute("src"), w: e.naturalWidth })));
  ok("landing shows 3 local listing photos", imgs.length === 3 && imgs.every((i) => i.src.includes(`/listings/${LISTING_SLUG}/photos/`) && i.w > 0), JSON.stringify(imgs.map((i) => i.src)));

  await page.click(".btn-hero");
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(OUT, "overview.png") });
  const pills = await page.locator(".hotspot-pill").count();
  const labeled = await page.locator(".hotspot-pill:not(.is-compact)").count();
  ok("11 hotspots, 5 labeled featured + 6 compact pins", pills === 11 && labeled === 5, `${pills} pills, ${labeled} labeled`);
  ok("landing hidden after entering", (await page.locator(".landing").count()) === 0);

  /* every hotspot via the card's Next button */
  const seen = [];
  await page.locator(".hotspot-pill", { hasText: "Kitchen" }).first().click();
  await page.waitForTimeout(2300);
  for (let i = 0; i < 11; i++) {
    const title = await page.locator(".detail-title").innerText();
    const chip = (await page.locator(".chip-live").count()) ? await page.locator(".chip-live").innerText() : "";
    const selectedPill = await page.locator(".hotspot-pill.is-active .hotspot-text").innerText();
    const others = await page.locator(".hotspot-pill.is-other-room").count();
    seen.push({ title, chip, selectedPill, others });
    if (["Shower & bath", "AC & heating", "Fire pit", "Backyard & trees", "Free parking"].includes(title)) {
      await page.screenshot({ path: path.join(OUT, `hotspot-${i + 1}.png`) });
    }
    await page.locator(".detail-actions .btn-accent-soft").click();
    await page.waitForTimeout(2200);
  }
  ok("every hotspot opens a card with title, live effect chip and matching active pill", seen.every((s) => s.title && s.selectedPill && s.chip), seen.map((s) => `${s.selectedPill}: ${s.chip}`).join(" | "));
  ok("other-room markers collapse while a hotspot is focused", seen.every((s) => s.others > 0 && s.others < 11));
  ok("hotspot cycle wraps back to Kitchen", (await page.locator(".detail-title").innerText()) === "Kitchen");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1900);
  ok("Esc closes the card and returns to overview", (await page.locator(".detail-card").count()) === 0);

  /* interactive objects: click doors, lamps and fixtures directly in the 3D scene */
  const clickWorld = async (x, y, z) => {
    const p = await page.evaluate(([px, py, pz]) => window.__viewerDebug.project(px, py, pz), [x, y, z]);
    await page.mouse.move(p.x, p.y);
    await page.waitForTimeout(160);
    await page.mouse.down();
    await page.waitForTimeout(60);
    await page.mouse.up();
    await page.waitForTimeout(320);
    return p;
  };
  const getObjects = () => page.evaluate(() => window.__viewerDebug.store.getState().objects);
  const selectHotspot = (id) => page.evaluate((hid) => window.__viewerDebug.store.getState().selectHotspot(hid), id);

  // entrance door: the hotspot opens it; clicking the door swings it closed/back open
  const entrance = stored.walls
    .flatMap((w) => w.openings.map((o) => ({ w, o })))
    .find((x) => x.o.entrance);
  const eVertical = Math.abs(entrance.w.x2 - entrance.w.x1) < 1e-6;
  const ew = entrance.w;
  const eo = entrance.o;
  const eLen = Math.hypot(ew.x2 - ew.x1, ew.z2 - ew.z1);
  const ux = (ew.x2 - ew.x1) / eLen;
  const uz = (ew.z2 - ew.z1) / eLen;
  const bx = eVertical ? 1 : 0;
  const bz = eVertical ? 0 : 1;
  const eSwing = eo.swing ?? 1;
  const eHx = (eo.hinge ?? "start") === "start" ? 1 : -1;
  const hingeAlong = (eo.hinge ?? "start") === "start" ? eo.offset : eo.offset + eo.width;
  const hinge = { x: ew.x1 + ux * hingeAlong, z: ew.z1 + uz * hingeAlong };
  const eAngle = ((eo.openAngle ?? 80) * Math.PI) / 180;
  const leafOffset = (eo.width * 0.55) / 2 + 0.08;
  // where the leaf sits when fully open vs. when closed
  const leafOpen = {
    x: hinge.x + eHx * (ux * Math.cos(eAngle) + bx * eSwing * Math.sin(eAngle)) * leafOffset,
    z: hinge.z + eHx * (uz * Math.cos(eAngle) + bz * eSwing * Math.sin(eAngle)) * leafOffset,
  };
  const leafClosed = {
    x: hinge.x + eHx * ux * leafOffset,
    z: hinge.z + eHx * uz * leafOffset,
  };
  const doorKey = `door:${eo.id}`;
  await selectHotspot("lock");
  await page.waitForTimeout(2600);
  ok("self check-in hotspot opens the entrance door", (await getObjects())[doorKey] === true);
  await clickWorld(leafOpen.x, 0.85, leafOpen.z);
  await page.waitForTimeout(900);
  const doorClosed = (await getObjects())[doorKey] === false;
  await page.screenshot({ path: path.join(OUT, "interact-door-closed.png") });
  ok("clicking the open entrance door swings it closed", doorClosed);
  await clickWorld(leafClosed.x, 0.85, leafClosed.z);
  await page.waitForTimeout(900);
  ok("clicking the door again swings it back open", (await getObjects())[doorKey] === true);
  await page.getByRole("button", { name: /Overview/ }).first().click();
  await page.waitForTimeout(1700);

  // bedside lamp: hotspot switches it on; clicking the lamp toggles it
  const tableLamp = stored.props.find((p) => p.kind === "tableLamp");
  const lampKey = `lamp:${tableLamp.id}`;
  await selectHotspot("sleeping");
  await page.waitForTimeout(2500);
  ok("bed hotspot switches the bedside lamp on", (await getObjects())[lampKey] === true);
  const hoverPoint = await page.evaluate(
    ([x, y, z]) => window.__viewerDebug.project(x, y, z),
    [tableLamp.x, (tableLamp.y ?? 0) + 0.36, tableLamp.z]
  );
  await page.mouse.move(hoverPoint.x, hoverPoint.y);
  await page.waitForTimeout(200);
  const hoverCursor = await page.evaluate(() => document.querySelector("canvas").style.cursor);
  ok("hovering an interactive object shows a pointer cursor", hoverCursor === "pointer", `cursor=${hoverCursor}`);
  await clickWorld(tableLamp.x, (tableLamp.y ?? 0) + 0.36, tableLamp.z);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, "interact-lamp-off.png") });
  ok("clicking the bedside lamp turns it off", (await getObjects())[lampKey] === false);
  await clickWorld(tableLamp.x, (tableLamp.y ?? 0) + 0.36, tableLamp.z);
  await page.waitForTimeout(400);
  ok("clicking the lamp again turns it back on", (await getObjects())[lampKey] === true);
  await page.getByRole("button", { name: /Overview/ }).first().click();
  await page.waitForTimeout(1700);

  // kitchen faucet + fridge door
  const kitchenRun = stored.props.find((p) => p.kind === "kitchenRun");
  const sinkX = kitchenRun.x - (kitchenRun.w ?? 2.4) * 0.28;
  const sinkZ = kitchenRun.z - 0.15;
  await selectHotspot("kitchen");
  await page.waitForTimeout(2600);
  await clickWorld(sinkX, 1.07, sinkZ);
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, "interact-faucet-on.png") });
  ok("clicking the kitchen faucet turns the water on", (await getObjects()).faucet === true);
  await clickWorld(sinkX, 1.07, sinkZ);
  await page.waitForTimeout(400);
  ok("clicking the faucet again stops the water", (await getObjects()).faucet === false);

  const fridge = stored.props.find((p) => p.kind === "fridge");
  const fRot = fridge.rot ?? 0;
  const fridgeDoor = { x: fridge.x + Math.sin(fRot) * 0.42, z: fridge.z + Math.cos(fRot) * 0.42 };
  await clickWorld(fridgeDoor.x, 1.25, fridgeDoor.z);
  await page.waitForTimeout(1100);
  await page.screenshot({ path: path.join(OUT, "interact-fridge-open.png") });
  ok("clicking the fridge swings its door open", (await getObjects()).fridge === true);
  await page.getByRole("button", { name: /Overview/ }).first().click();
  await page.waitForTimeout(1700);

  /* walk mode */
  await page.getByRole("button", { name: /Walk through/ }).click();
  await page.waitForTimeout(1000);
  const spawn = await page.evaluate(() => {
    const d = window.__viewerDebug;
    return { p: d.walkPos.current.toArray(), yaw: d.walkYaw.current };
  });
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(700);
  await page.keyboard.up("KeyW");
  const moved = await page.evaluate(() => window.__viewerDebug.walkPos.current.toArray());
  ok("walk mode moves the player with W", Math.hypot(moved[0] - spawn.p[0], moved[2] - spawn.p[2]) > 0.5, `${Math.hypot(moved[0] - spawn.p[0], moved[2] - spawn.p[2]).toFixed(2)} m`);
  // Wall collision: stand 1.2 m from a solid wall of the main room, face it and walk hard into it.
  const mainRoom = stored.rooms.find((r) => r.type === "main");
  const solidWall = stored.walls.find((w) => w.roomIds.includes("main") && w.openings.length === 0);
  const mcx = mainRoom.x + mainRoom.w / 2;
  const mcz = mainRoom.z + mainRoom.d / 2;
  let wallTest = null;
  if (solidWall) {
    const vertical = Math.abs(solidWall.x2 - solidWall.x1) < 1e-6;
    if (vertical) {
      const inward = Math.sign(mcx - solidWall.x1) || 1;
      const z = (solidWall.z1 + solidWall.z2) / 2;
      wallTest = {
        axis: "x",
        line: solidWall.x1,
        inward,
        start: { x: solidWall.x1 + inward * 1.2, z },
        yaw: inward > 0 ? Math.PI / 2 : -Math.PI / 2,
      };
    } else {
      const inward = Math.sign(mcz - solidWall.z1) || 1;
      const x = (solidWall.x1 + solidWall.x2) / 2;
      wallTest = {
        axis: "z",
        line: solidWall.z1,
        inward,
        start: { x, z: solidWall.z1 + inward * 1.2 },
        yaw: inward > 0 ? 0 : Math.PI,
      };
    }
    await page.evaluate(
      ([x, z, yaw]) => {
        const d = window.__viewerDebug;
        d.walkPos.current.set(x, 1.55, z);
        d.walkYaw.current = yaw;
      },
      [wallTest.start.x, wallTest.start.z, wallTest.yaw]
    );
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(2500);
    await page.keyboard.up("KeyW");
  }
  const afterWall = await page.evaluate(() => window.__viewerDebug.walkPos.current.toArray());
  const blocked =
    Boolean(wallTest) &&
    (wallTest.axis === "x"
      ? wallTest.inward * (afterWall[0] - wallTest.line) > 0.05
      : wallTest.inward * (afterWall[2] - wallTest.line) > 0.05);
  ok(
    "solid walls block walking through them",
    blocked,
    wallTest ? `wall ${wallTest.axis}=${wallTest.line} inward=${wallTest.inward} pos=${afterWall[0].toFixed(2)},${afterWall[2].toFixed(2)}` : "no solid wall found"
  );
  await page.locator(".room-btn", { hasText: "Backyard" }).first().click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, "walk-outdoor.png") });
  const outdoorPos = await page.evaluate(() => window.__viewerDebug.walkPos.current.toArray());
  const outRoom = stored.rooms.find((r) => r.type === "outdoor");
  ok("teleport in walk mode lands on the deck", outdoorPos[0] > outRoom.x && outdoorPos[0] < outRoom.x + outRoom.w && outdoorPos[2] > outRoom.z && outdoorPos[2] < outRoom.z + outRoom.d);
  await page.locator(".room-btn", { hasText: "Bedroom" }).first().click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, "walk-bedroom.png") });
  await page.getByRole("button", { name: /Exit walk/ }).click();
  await page.waitForTimeout(2300);
  ok("Exit walk returns to orbit overview", (await page.locator(".walk-hint").count()) === 0);

  /* guided tour */
  await page.getByRole("button", { name: /Guided tour/ }).click();
  await page.waitForTimeout(1800);
  const t1 = await page.locator(".tour-step").innerText();
  await page.screenshot({ path: path.join(OUT, "tour-1.png") });
  await page.waitForTimeout(5700);
  const t2 = await page.locator(".tour-title").innerText();
  await page.waitForTimeout(5700);
  const t3 = await page.locator(".tour-title").innerText();
  await page.screenshot({ path: path.join(OUT, "tour-3.png") });
  ok("guided tour auto-advances", t1.includes("1 / 11") && t2.length > 0 && t3.length > 0 && t2 !== t1, `${t1} -> ${t2} -> ${t3}`);
  await page.locator(".tour-stop").click();
  await page.waitForTimeout(300);
  ok("tour stops", (await page.locator(".tour-bar").count()) === 0);
  await page.getByRole("button", { name: /Overview/ }).first().click();
  await page.waitForTimeout(1600);

  /* help panel */
  await page.locator(".btn-icon").click();
  await page.waitForTimeout(300);
  ok("help panel opens", await page.locator(".hints-panel").isVisible());
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  ok("Esc closes help panel", (await page.locator(".hints-panel").count()) === 0);

  /* 404 page (separate page: an expected 404 must not count as an unexpected error) */
  const page404 = await ctx.newPage();
  const r404 = await page404.goto(`${BASE}/listings/does-not-exist`, { waitUntil: "domcontentloaded" });
  ok("unknown listing slug returns 404 page", r404.status() === 404 && (await page404.locator(".notfound").isVisible()));
  await page404.screenshot({ path: path.join(OUT, "not-found.png") });
  await page404.close();

  /* ------------------------------ mobile ------------------------------ */
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  watch(mp, "MOBILE ");
  await mp.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await mp.waitForSelector(".home");
  await mp.waitForTimeout(900);
  await mp.screenshot({ path: path.join(OUT, "mobile-home.png") });
  ok("mobile home has no horizontal overflow", await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

  await mp.goto(LISTING_URL, { waitUntil: "networkidle" });
  await mp.waitForSelector(".landing");
  await mp.waitForTimeout(1500);
  await mp.screenshot({ path: path.join(OUT, "mobile-landing.png") });
  ok("mobile landing CTA visible in first viewport", (await mp.locator(".btn-hero").isVisible()) && (await mp.locator(".btn-hero").boundingBox()).y < 844);
  await mp.locator(".btn-hero").tap();
  await mp.waitForTimeout(3200);
  await mp.screenshot({ path: path.join(OUT, "mobile-overview.png") });
  ok("mobile overview has no horizontal page overflow", await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await mp.locator(".hotspot-pill", { hasText: "Kitchen" }).first().tap();
  await mp.waitForTimeout(2400);
  await mp.screenshot({ path: path.join(OUT, "mobile-detail.png") });
  ok("mobile detail card opens", await mp.locator(".detail-card").isVisible());
  await mp.locator(".detail-close").tap();
  await mp.waitForTimeout(1800);
  await mp.getByRole("button", { name: /Walk through/ }).tap();
  await mp.waitForTimeout(1200);
  await mp.screenshot({ path: path.join(OUT, "mobile-walk.png") });
  ok("mobile walk mode shows hint + D-pad", (await mp.locator(".walk-hint").isVisible()) && (await mp.locator(".dpad").isVisible()));

  ok("no page errors / console errors / failed requests", errors.length === 0, errors.join(" || "));
} catch (err) {
  console.error("SMOKE CRASHED:", err?.message ?? err);
  if (serverLog.trim()) console.error("--- next start log ---\n" + serverLog.trim().split("\n").slice(-15).join("\n"));
  results.push({ name: "smoke run completed without exceptions", pass: false });
}

const failed = results.filter((r) => !r.pass);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} checks passed · screenshots in ${path.relative(process.cwd(), OUT)}/`);
await shutdown(failed.length ? 1 : 0);
