import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const work = fileURLToPath(new URL("./work/", import.meta.url));
const { viewport, dimensions } = JSON.parse(await readFile(join(work, "capture.json"), "utf8"));
const output = join(work, "launch-map-planes");
await mkdir(output, { recursive: true });
const sandbox = await mkdtemp(join(work, "map-plane-session-"));
const socket = createServer();
socket.listen(0, "127.0.0.1");
await once(socket, "listening");
const { port } = socket.address();
await new Promise(resolve => socket.close(resolve));
const origin = "http://127.0.0.1:" + port;
const next = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port),
], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    ACCOUNT_MODE: "local",
    ACCOUNT_ORIGIN: origin,
    ACCOUNT_DB_PATH: join(sandbox, "accounts.sqlite"),
    ACCOUNT_DELETION_REGISTRY_PATH: join(sandbox, "deletions.sqlite"),
    ACCOUNT_MAIL_TRANSPORT: "test",
    ACCOUNT_TEST_OUTBOX: join(sandbox, "outbox"),
    LEGAL_RELEASE_APPROVED: "false",
    AI_CHAT_ENABLED: "false",
    CHAT_ACCESS_MODE: "local",
    CHAT_LEDGER_PATH: join(sandbox, "ledger.sqlite"),
    OPENAI_API_KEY: " ",
    SMTP_USER: "",
    SMTP_PASSWORD: "",
  },
});

let browser;
try {
  for (let i = 0; ; i++) {
    if (next.exitCode !== null || i === 100) throw new Error("Local map capture server did not start.");
    try {
      if ((await fetch(origin + "/learn", { signal: AbortSignal.timeout(5000) })).ok) break;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 350));
  }
  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.scale,
    reducedMotion: "reduce", locale: "ru-RU", serviceWorkers: "block",
  });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === origin && !/\/(?:chat|philosopher-chat)(?:\/|$)/.test(url.pathname)
      ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  await page.goto(origin + "/learn", { waitUntil: "domcontentloaded" });
  const world = page.getByTestId("course-map-scene");
  await world.waitFor();
  await page.addStyleTag({ content: `
    html, body { background: transparent !important; overflow: visible !important; }
    main, [data-testid="course-map-frame"] { background:transparent !important; border-color:transparent !important; }
    [data-testid="course-map-viewport"] { height:650px !important; overflow:visible !important; }
    [data-testid="course-map-scene"] { top:0 !important; background:transparent !important; }
  ` });
  await world.evaluate(async element => {
    await document.fonts.ready;
    await Promise.all(Array.from(element.querySelectorAll("img"), async img => {
      img.loading = "eager";
      await img.decode();
    }));
  });
  if (await world.getByTestId("course-step").count() < 20) throw new Error("Map geometry missing.");

  async function shot(name, css) {
    const png = await world.screenshot({
      path: join(output, name + ".png"), style: css, omitBackground: true, animations: "disabled", scale: "device",
    });
    const size = dimensions["map-world"];
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    if (width !== size.width || height !== size.height) throw new Error(name + " did not align to map-world.");
    console.log("Captured " + name + " at " + width + " × " + height);
  }

  await shot("map-terrain", `
    [data-testid="course-map-scene"] [data-node-id],
    [data-testid="course-map-scene"] [class*="stepLabel"],
    [data-testid="course-map-scene"] [data-testid="course-branch-route"] { visibility:hidden !important; }
  `);
  await shot("map-world-nodes", `
    [data-testid="course-map-scene"] [data-testid="course-map-scenery"],
    [data-testid="course-map-scene"] [data-testid="course-map-transition"] { visibility:hidden !important; }
  `);
} finally {
  await browser?.close();
  next.kill();
}
