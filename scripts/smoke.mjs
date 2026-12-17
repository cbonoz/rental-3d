#!/usr/bin/env node
/**
 * End-to-end smoke test for a generated walkthrough site.
 *
 *   pnpm smoke [path-to-generated-site] [--port 4196]
 *
 * Defaults to out/35160747-cozy-vermont-mini-house. Drives it in headless
 * Google Chrome (set CHROME_PATH to override the browser binary), saves
 * screenshots to .smoke/, and exits non-zero if any check fails or the page
 * logs an error / failed request.
 */
import { chromium } from "playwright-core";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const args = process.argv.slice(2);
let port = 4196;
let siteArg = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--port") port = parseInt(args[++i], 10);
  else if (!args[i].startsWith("--") && !siteArg) siteArg = args[i];
}
const dir = path.resolve(ROOT, siteArg || "out/35160747-cozy-vermont-mini-house");
const OUT = path.join(ROOT, ".smoke");
fs.mkdirSync(OUT, { recursive: true });
if (!fs.existsSync(path.join(dir, "index.html"))) {
  console.error(`No generated site at ${dir}. Run: pnpm generate https://www.airbnb.com/rooms/35160747`);
  process.exit(1);
}
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  try {
    const d = fs.readFileSync(path.join(dir, p));
    res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
    res.end(d);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});
await new Promise((resolve) => server.listen(port, resolve));

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--window-size=1440,900"],
});
const results = [];
const ok = (name, pass, extra = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
};
const errors = [];
const watch = (page, tag = "") => {
  page.on("pageerror", (e) => errors.push(`${tag}PAGEERROR: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${tag}CONSOLE ERROR: ${m.text()}`); });
  page.on("requestfailed", (r) => errors.push(`${tag}REQFAILED ${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`${tag}HTTP ${r.status()} ${r.url()}`); });
};

/* ---------------------------- desktop ---------------------------- */
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
watch(page);
await page.goto(`http://localhost:${port}/`, { waitUntil: "networkidle" });
await page.waitForSelector(".landing");
await page.waitForTimeout(1800);
await page.screenshot({ path: path.join(OUT, "landing.png") });
const brandBox = await page.locator(".brand").boundingBox();
const eyebrowBox = await page.locator(".eyebrow").boundingBox();
ok("landing brand + eyebrow stacked", brandBox && eyebrowBox && eyebrowBox.y > brandBox.y + brandBox.height - 2);
const imgs = await page.locator(".landing-photo img").evaluateAll((els) => els.map((e) => ({ src: e.getAttribute("src"), w: e.naturalWidth })));
ok("landing shows 3 local listing photos", imgs.length === 3 && imgs.every((i) => i.src.startsWith("photos/") && i.w > 0));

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
ok("other-room markers collapse while a hotspot is focused", seen.every((s) => s.others > 0 && s.others < 11), `counts=${seen.map((s) => s.others).join(",")}`);
ok("hotspot cycle wraps back to Kitchen", (await page.locator(".detail-title").innerText()) === "Kitchen");
await page.keyboard.press("Escape");
await page.waitForTimeout(1900);
ok("Esc closes the card and returns to overview", (await page.locator(".detail-card").count()) === 0);

/* walk mode */
await page.getByRole("button", { name: /Walk through/ }).click();
await page.waitForTimeout(1000);
const spec = await page.evaluate(() => fetch("./listing.json").then((r) => r.json()));
const spawn = await page.evaluate(() => { const d = window.__viewerDebug; return { p: d.walkPos.current.toArray(), yaw: d.walkYaw.current }; });
await page.keyboard.down("KeyW");
await page.waitForTimeout(700);
await page.keyboard.up("KeyW");
const moved = await page.evaluate(() => window.__viewerDebug.walkPos.current.toArray());
ok("walk mode moves the player with W", Math.hypot(moved[0] - spawn.p[0], moved[2] - spawn.p[2]) > 0.5, `${Math.hypot(moved[0] - spawn.p[0], moved[2] - spawn.p[2]).toFixed(2)} m`);
await page.evaluate(() => { window.__viewerDebug.walkYaw.current = 0; });
await page.keyboard.down("KeyW");
await page.waitForTimeout(2500);
await page.keyboard.up("KeyW");
const afterWall = await page.evaluate(() => window.__viewerDebug.walkPos.current.toArray());
const mainRoom = spec.rooms.find((r) => r.type === "main");
const stillInside = afterWall[0] > mainRoom.x - 0.05 && afterWall[0] < mainRoom.x + mainRoom.w + 0.05 && afterWall[2] > mainRoom.z - 0.05 && afterWall[2] < mainRoom.z + mainRoom.d + 0.05;
ok("walls block walking through them", stillInside, `pos=${afterWall.map((n) => n.toFixed(2)).join(",")}`);
await page.locator(".room-btn", { hasText: "Backyard" }).first().click();
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(OUT, "walk-outdoor.png") });
const outdoorPos = await page.evaluate(() => window.__viewerDebug.walkPos.current.toArray());
const outRoom = spec.rooms.find((r) => r.type === "outdoor");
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

/* ---------------------------- mobile ---------------------------- */
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await mctx.newPage();
watch(mp, "MOBILE ");
await mp.goto(`http://localhost:${port}/`, { waitUntil: "networkidle" });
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
const failed = results.filter((r) => !r.pass);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} checks passed · screenshots in ${path.relative(process.cwd(), OUT)}/`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
