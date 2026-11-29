import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const work = fileURLToPath(new URL("./work/", import.meta.url));
const view = { width: 1320, height: 780 };
const scale = 2.25;

export async function captureLaunchHome(page) {
  const out = join(work, "launch-home");
  await mkdir(out, { recursive: true });
  await page.evaluate(async () => { window.scrollTo(0, 0); await document.fonts.ready; });
  const cssBase = "nextjs-portal, a[href='/chat'], .direction-card.step-2 {visibility:hidden!important;} *{animation:none!important;transition:none!important;}";
  const hidden = ".site-header .header-inner > *, .hero-copy > *, #exercise {visibility:hidden!important;}";
  await page.screenshot({ path: join(out, "home-ground.png"), style: cssBase + hidden, animations: "disabled", caret: "hide" });

  const manifest = { view, scale, parts: {} };
  const isolation = cssBase + "html,body{background:transparent!important;} body *,body *::before,body *::after{visibility:hidden!important;} [data-film-part]{visibility:visible!important;}";
  async function part(name, locator, plate = false) {
    const r = await locator.boundingBox();
    if (!r || r.width <= 0 || r.height <= 0) throw Error("Missing home layer " + name);
    const pad = name === "quiz-shell" ? 22 : 4;
    const x = Math.max(0, Math.floor(r.x - pad)), y = Math.max(0, Math.floor(r.y - pad));
    const w = Math.min(view.width - x, Math.ceil(r.x + r.width + pad) - x);
    const h = Math.min(view.height - y, Math.ceil(r.y + r.height + pad) - y);
    const clip = { x, y, width: w, height: h };
    await locator.evaluate(el => el.setAttribute("data-film-part", ""));
    try {
      const inside = plate ? "" : "[data-film-part] *,[data-film-part]::before,[data-film-part]::after,[data-film-part] *::before,[data-film-part] *::after {visibility:visible!important;}";
      await page.screenshot({ path: join(out, name + ".png"), clip, omitBackground: true,
        style: isolation + inside, animations: "disabled", caret: "hide" });
      manifest.parts[name] = { x, y, w, h, bounds: r };
    } finally {
      await locator.evaluate(el => el.removeAttribute("data-film-part"));
    }
  }
  const quiz = page.locator("#exercise");
  for (const [name, selector] of [
    ["brand", ".site-header .wordmark"], ["nav", ".site-header .main-nav"], ["kicker", ".hero-copy .eyebrow"],
    ["headline", "#hero-title"], ["description", ".hero-description"], ["cta", ".hero-actions a:first-child"],
    ["secondary", ".hero-actions a:nth-child(2)"], ["note", ".hero-note"],
  ]) await part(name, page.locator(selector).first());
  await part("quiz-shell", quiz, true);
  await part("quiz-top", quiz.locator(":scope > div").nth(0));
  await part("quiz-meta", quiz.locator(":scope > div").nth(1));
  await part("quiz-question", quiz.locator("h3"));
  const labels = quiz.locator("label");
  for (let i = 0; i < 3; i++) await part("quiz-choice-" + i, labels.nth(i));
  await part("quiz-submit", quiz.getByRole("button", { name: "Проверить ответ" }));
  const second = quiz.getByRole("radio").nth(1);
  await second.check();
  await part("quiz-picked", labels.nth(1));
  await part("quiz-submit-active", quiz.getByRole("button", { name: "Проверить ответ" }));
  await writeFile(join(out, "layers.json"), JSON.stringify(manifest, null, 2));
  console.log("Captured " + Object.keys(manifest.parts).length + " isolated home components.");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const origin = new URL(process.argv[2]);
  if (origin.hostname !== "127.0.0.1" || origin.protocol !== "http:") throw Error("Use the local capture server URL.");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: view, deviceScaleFactor: scale, reducedMotion: "reduce", locale: "ru-RU" });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === origin.origin && !/\/(chat|philosopher-chat)(\/|$)/.test(url.pathname) ? route.continue() : route.abort();
    });
    await page.clock.setFixedTime(new Date("2026-11-25T09:00:00Z"));
    await page.goto(origin.href);
    await page.locator("#exercise h3").waitFor();
    await captureLaunchHome(page);
  } finally { await browser.close(); }
}
