import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { mkdir, mkdtemp, rename, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const workspace = fileURLToPath(new URL("../", import.meta.url));
const work = fileURLToPath(new URL("./work/", import.meta.url));
const viewport = { width: 1320, height: 948 };
const deviceScaleFactor = 2;
const years = [-400, -330, -260, -80, 140, 360, 550, 810, 1030, 1170, 1280, 1410, 1485, 1550, 1590, 1637];
const orbitFrames = 34;
const states = {};
const rects = {};
const portraits = new Set();
const hideDeveloperIndicator = "nextjs-portal{visibility:hidden!important}";
let server;
let browser;

await mkdir(work, { recursive: true });
const run = await mkdtemp(join(work, "launch-atlas-"));

async function originForCapture() {
  const existing = process.env.SOPHIA_ATLAS_ORIGIN;
  if (existing) {
    const url = new URL(existing);
    if (url.origin !== existing || url.protocol !== "http:" || url.hostname !== "127.0.0.1") {
      throw new Error("Atlas capture requires an isolated HTTP loopback origin.");
    }
    return existing;
  }
  const temporary = createServer();
  temporary.listen(0, "127.0.0.1");
  await once(temporary, "listening");
  const { port } = temporary.address();
  await new Promise(resolve => temporary.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(port),
  ], {
    cwd: workspace,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "development",
      NEXT_TELEMETRY_DISABLED: "1",
      ACCOUNT_MODE: "local",
      ACCOUNT_ORIGIN: origin,
      ACCOUNT_DB_PATH: join(run, "accounts.sqlite"),
      ACCOUNT_DELETION_REGISTRY_PATH: join(run, "deletions.sqlite"),
      ACCOUNT_MAIL_TRANSPORT: "test",
      ACCOUNT_TEST_OUTBOX: join(run, "outbox"),
      LEGAL_RELEASE_APPROVED: "false",
      AI_CHAT_ENABLED: "false",
      CHAT_ACCESS_MODE: "local",
      CHAT_LEDGER_PATH: join(run, "ledger.sqlite"),
      OPENAI_API_KEY: " ",
      SMTP_USER: "",
      SMTP_PASSWORD: "",
    },
  });
  for (let i = 0; i < 100 && server.exitCode === null; i++) {
    try {
      if ((await fetch(origin, { signal: AbortSignal.timeout(5000) })).ok) return origin;
    } catch {
      // The browser is opened after the isolated server accepts requests.
    }
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  throw new Error("Local atlas capture server did not start.");
}

const outward = ({ x, y, width, height }) => ({
  x: Math.floor(x), y: Math.floor(y), width: Math.ceil(x + width) - Math.floor(x),
  height: Math.ceil(y + height) - Math.floor(y),
});

try {
  const origin = await originForCapture();
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  const context = await browser.newContext({ viewport, deviceScaleFactor, reducedMotion: "reduce", serviceWorkers: "block" });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === origin && !/\/(?:chat|philosopher-chat)(?:\/|$)/.test(url.pathname)
      ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  const navigation = await page.goto(origin + "/atlas", { waitUntil: "networkidle" });
  if (!navigation?.ok()) throw new Error("The local atlas route returned an error.");
  await page.addStyleTag({ content: hideDeveloperIndicator });
  const globe = page.getByRole("region", { name: "Интерактивный глобус" });
  await expect(globe.getByRole("status")).toHaveText("Глобус готов", { timeout: 60_000 });
  await globe.locator("canvas").waitFor();
  const timeline = page.getByRole("region", { name: "Историческая шкала" });
  const slider = timeline.getByRole("slider");
  const currentYear = page.getByTestId("selected-year");
  await expect(currentYear).toHaveText("400 г. до н. э.");
  await page.evaluate(async () => { await document.fonts.ready; });

  async function settle() {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }

  async function bounds(locator) {
    const bound = await locator.boundingBox();
    if (!bound) throw new Error("Missing expected Atlas composition bounds.");
    return bound;
  }

  async function snapshot(name, capture) {
    const file = name + ".png";
    const bytes = await capture(join(run, file));
    const w = bytes.readUInt32BE(16);
    const h = bytes.readUInt32BE(20);
    if (!w || !h) throw new Error("Atlas capture produced an empty image: " + name);
    states[name] = { file, w, h };
  }

  const pageShot = (name, overrides = {}) => snapshot(name, path => page.screenshot({
    path, type: "png", scale: "device", animations: "disabled", caret: "hide", ...overrides,
  }));
  const elementShot = (name, element) => snapshot(name, path => element.screenshot({
    path, type: "png", scale: "device", animations: "disabled", caret: "hide",
  }));
  const stage = globe.locator(":scope > div").first();
  await stage.evaluate(element => element.setAttribute("data-launch-atlas-stage", ""));
  await timeline.evaluate(element => element.setAttribute("data-launch-atlas-time", ""));
  await page.locator("main").locator("..").evaluate(element => element.setAttribute("data-launch-atlas-background", ""));
  await globe.getByRole("group", { name: "Управление глобусом" }).locator("..")
    .evaluate(element => element.setAttribute("data-launch-atlas-controls", ""));

  const drawingArea = await bounds(globe.locator("canvas"));
  const sphereSide = Math.ceil(drawingArea.height * 1.13);
  const sphere = outward({
    x: drawingArea.x + (drawingArea.width - sphereSide) / 2,
    y: drawingArea.y,
    width: sphereSide, height: drawingArea.height,
  });
  rects.globe = sphere;
  rects.timeline = outward(await bounds(timeline));
  const sliderBox = await bounds(slider);
  rects.slider = {
    x: sliderBox.x - rects.timeline.x, y: sliderBox.y - rects.timeline.y,
    width: sliderBox.width, height: sliderBox.height,
  };
  rects.heading = outward(await bounds(page.getByRole("heading", { name: "Философский атлас", exact: true })));

  const hideLayers = await page.addStyleTag({
    content: "[data-launch-atlas-stage],[data-launch-atlas-time]{visibility:hidden!important}",
  });
  await pageShot("atlas-shell");
  await hideLayers.evaluate(element => element.remove());

  async function visiblePortraits() {
    const files = await stage.locator("[data-marker-ids] img").evaluateAll(images => images
      .filter(image => image.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && image.naturalWidth)
      .map(image => {
        const url = new URL(image.currentSrc || image.src);
        return url.searchParams.get("url") || url.pathname;
      }));
    for (const file of files) portraits.add(file);
  }

  const isolate = await page.addStyleTag({
    content: "html,body,[data-launch-atlas-background]{background:transparent!important}" +
      "[data-launch-atlas-controls],[data-launch-atlas-stage] [class*='__tooltip']{visibility:hidden!important}",
  });
  const snapshotGlobe = async name => {
    await settle();
    await pageShot(name, { clip: sphere, omitBackground: true });
    await visiblePortraits();
  };
  const anchor = { x: drawingArea.x + drawingArea.width / 2 - 106, y: drawingArea.y + drawingArea.height * .65 };
  await snapshotGlobe("atlas-orbit-00");
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.down();
  for (let i = 1; i < orbitFrames; i++) {
    const p = i / (orbitFrames - 1);
    const gesture = p * p * (3 - 2 * p);
    await page.mouse.move(anchor.x - 62 * gesture, anchor.y + 12 * gesture);
    await snapshotGlobe("atlas-orbit-" + String(i).padStart(2, "0"));
  }
  await page.mouse.up();
  await settle();

  for (const [i, year] of years.entries()) {
    await slider.fill(String(year > 0 ? year - 1 : year));
    await expect(currentYear).toHaveText(`${Math.abs(year)} г. ${year < 0 ? "до н. э." : "н. э."}`);
    await settle();
    const suffix = String(i).padStart(2, "0");
    await snapshotGlobe("atlas-year-globe-" + suffix);
    await pageShot("atlas-year-time-" + suffix, { clip: rects.timeline });
  }

  const marker = globe.locator("[data-marker-ids*='descartes']:visible").first();
  if (!await marker.isVisible()) {
    await globe.getByRole("button", { name: "Исходный вид", exact: true }).click();
    await expect(marker).toBeVisible();
    await snapshotGlobe("atlas-year-globe-" + String(years.length - 1).padStart(2, "0"));
  }
  const markerBox = await bounds(marker);
  rects.marker = { x: markerBox.x + markerBox.width / 2 - sphere.x, y: markerBox.y + markerBox.height / 2 - sphere.y };
  await isolate.evaluate(element => element.remove());
  await marker.click();
  const biography = page.getByRole("complementary", { name: "Карточка философа" });
  await expect(biography).toBeVisible();
  const select = biography.getByRole("button", { name: "Рене Декарт", exact: true });
  let grouped = false;
  if (await select.isVisible()) {
    const groupBox = await bounds(biography);
    const control = await bounds(select);
    rects.choice = { x: control.x + control.width / 2 - groupBox.x, y: control.y + control.height / 2 - groupBox.y };
    await elementShot("atlas-biography-group", biography);
    const files = await biography.locator("img").evaluateAll(images => images
      .map(image => { const url = new URL(image.currentSrc || image.src); return url.searchParams.get("url") || url.pathname; }));
    for (const file of files) portraits.add(file);
    await select.click();
    grouped = true;
  }
  await expect(biography.getByRole("heading", { name: "Рене Декарт", exact: true })).toBeVisible();
  const portrait = biography.getByRole("img", { name: "Изображение: Рене Декарт" });
  await expect(portrait).toBeVisible();
  await portrait.evaluate(image => image.decode());
  portraits.add("/images/philosophers/descartes.jpg");
  await elementShot("atlas-biography", biography);
  const manifest = join(work, `launch-atlas-${process.pid}.json.tmp`);
  await writeFile(manifest, JSON.stringify({
    run: basename(run), viewport, deviceScaleFactor, orbitFrames, grouped, years, states, rects,
    portraits: [...portraits].sort(),
  }, null, 2));
  await rename(manifest, join(work, "launch-atlas.json"));
  console.log(`Captured Atlas · ${orbitFrames} orbit poses, ${years.length} real years, René Descartes biography.`);
} finally {
  await browser?.close();
  server?.kill();
}
