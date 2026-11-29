import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { basename, join } from "node:path";
import { cycleStartDay, getMoscowDay } from "../src/features/philosophy-question/daily-calendar.ts";

const repo = fileURLToPath(new URL("../", import.meta.url));
const work = fileURLToPath(new URL("./work/", import.meta.url));
await mkdir(work, { recursive: true });
const run = await mkdtemp(join(work, "capture-"));
const captureDate = new Date("2026-11-25T09:00:00Z");
const captureViewport = { width: 1320, height: 780 };
const scale = 2.25;
const socket = createServer();
await new Promise((resolve, reject) => socket.once("error", reject).listen(0, "127.0.0.1", resolve));
const { port } = socket.address();
await new Promise(resolve => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const next = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(port),
], {
  cwd: repo,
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
    SMTP_USER: "",
    SMTP_PASSWORD: "",
    AI_CHAT_ENABLED: "false",
    CHAT_ACCESS_MODE: "local",
    CHAT_LEDGER_PATH: join(run, "ledger.sqlite"),
    OPENAI_API_KEY: " ",
  },
});

const captureStyle = `
  nextjs-portal, .direction-card.step-2,
  button[class*="philosopher-conversation"][aria-haspopup="dialog"],
  a[href="/chat"] { visibility: hidden !important; }
`;
const shots = {};
const dimensions = {};
const beats = {};
const rects = {};
let browser;

try {
  for (let attempt = 0; ; attempt++) {
    if (next.exitCode !== null || attempt === 150) throw new Error("Local Next.js server did not start.");
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(90_000) });
      if (response.ok) break;
    } catch { /* Retry while Next.js starts. */ }
    await new Promise(resolve => setTimeout(resolve, 600));
  }
  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: captureViewport,
    deviceScaleFactor: scale,
    reducedMotion: "reduce",
    locale: "ru-RU",
    timezoneId: "Europe/Moscow",
    serviceWorkers: "block",
  });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === origin && !/\/(?:chat|philosopher-chat)(?:\/|$)/.test(url.pathname)
      ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  await page.clock.setFixedTime(captureDate);
  await page.addInitScript(content => {
    const install = () => {
      const tag = document.createElement("style");
      tag.textContent = content;
      document.documentElement.append(tag);
    };
    if (document.documentElement) install();
    else document.addEventListener("DOMContentLoaded", install, { once: true });
  }, captureStyle);

  async function settle() {
    await page.evaluate(async () => {
      await document.fonts.ready;
      const images = Array.from(document.images).filter(image => {
        const bounds = image.getBoundingClientRect();
        return bounds.bottom > 0 && bounds.top < innerHeight && bounds.right > 0 && bounds.left < innerWidth;
      });
      await Promise.race([
        Promise.all(images.map(image => image.decode().catch(() => {}))),
        new Promise(resolve => setTimeout(resolve, 2000)),
      ]);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }

  async function visit(path) {
    const response = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    if (!response?.ok()) throw new Error(`Capture route failed: ${path}`);
    await settle();
  }

  async function top(y) {
    await page.evaluate(y => window.scrollTo({ top: y, behavior: "instant" }), y);
    await settle();
  }

  async function position(locator, margin) {
    await locator.waitFor();
    await top(await locator.evaluate((element, margin) =>
      scrollY + element.getBoundingClientRect().top - margin, margin));
  }

  async function assertClean() {
    await expect(page.getByTestId("philosopher-conversation")).toHaveCount(0);
    const forbidden = await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!/разговор с философом|учебном диалоге с ии|ии-чат|ии-собеседника|диалоги с философами/i.test(node.textContent)) continue;
        const parent = node.parentElement;
        if (!parent || !parent.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
        if (parent.closest("[inert], [aria-hidden=true], script, style")) continue;
        const rect = parent.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth) return node.textContent;
      }
      return null;
    });
    if (forbidden) throw new Error(`Prohibited visible copy: ${forbidden}`);
  }

  async function snap(name, locator, pageOptions = {}) {
    await assertClean();
    const file = `${name}.png`;
    const options = { path: join(run, file), style: captureStyle, caret: "hide", animations: "disabled",
      scale: "device", type: "png" };
    const png = await (locator ? locator.screenshot(options) : page.screenshot({ ...options, ...pageOptions }));
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    if (!width || !height || (!locator && !pageOptions.fullPage &&
      (width !== captureViewport.width * scale || height !== captureViewport.height * scale))) {
      throw new Error(`Unexpected PNG size for ${name}: ${width} × ${height}.`);
    }
    shots[name] = file;
    dimensions[name] = { width, height };
    console.log(`Captured ${name} at ${width} × ${height}`);
  }

  async function target(name, locator) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) throw new Error(`Target is not visible: ${name}`);
    beats[name] = [box.x + box.width / 2, box.y + box.height / 2];
  }

  function pixelRect({ x, y, width, height }, origin = { x: 0, y: 0 }) {
    return { x: (x - origin.x) * scale, y: (y - origin.y) * scale, w: width * scale, h: height * scale };
  }

  async function bounds(name, locator, origin) {
    const box = await locator.boundingBox();
    if (!box || box.width <= 0 || box.height <= 0) throw new Error(`No visible region: ${name}.`);
    rects[name] = pixelRect(box, origin);
  }

  async function captureMapWorld(world) {
    const style = await page.addStyleTag({ content: `
      [data-testid="course-map-viewport"] { height: 650px !important; overflow: visible !important; }
      [data-testid="course-map-scene"] { top: 0 !important; }
      html, body { overflow-x: visible !important; }
    ` });
    try {
      const box = await world.boundingBox();
      if (!box || box.width < 5000) throw new Error("Full map width not available.");
      const nodes = world.getByTestId("course-step");
      for (const node of await nodes.all()) {
        await bounds(`map-world-${await node.getAttribute("data-node-id")}`, node, box);
      }
      await snap("map-world", world);
    } finally {
      await style.evaluate(element => element.remove());
      await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }));
    }
  }

  async function captureLessonRegion(name, scene) {
    const heading = scene.getByTestId("lesson-scene-header");
    const navigation = scene.getByRole("navigation", { name: "Этапы сцены" });
    await bounds(`${name}-heading`, heading);
    await bounds(`${name}-illustration`, scene.locator("figure img"));
    await bounds(`${name}-art`, scene.locator("figure"));
    await bounds(`${name}-reading`, navigation.locator(".."));
    await bounds(`${name}-navigation`, navigation);
  }

  await visit("/");
  const quiz = page.getByRole("group", { name: "Вопрос дня" });
  const questions = JSON.parse(await readFile(join(repo, "src/features/philosophy-question/daily-questions.json"), "utf8"));
  const dayOffset = getMoscowDay(captureDate) - cycleStartDay;
  const question = questions[((dayOffset % questions.length) + questions.length) % questions.length];
  await expect(quiz.getByText(question.question, { exact: true })).toBeVisible();
  const choice = quiz.getByRole("radio").nth(question.correctIndex);
  await target("quiz-choice", choice);
  await bounds("home-header", page.locator("header").first());
  await bounds("home-hero", page.locator(".hero-copy"));
  await bounds("home-title", page.locator("#hero-title"));
  await bounds("home-quiz", quiz);
  await snap("home");
  if (process.argv.includes("--launch")) {
    const { captureLaunchHome } = await import("./launch-home-capture.mjs");
    await captureLaunchHome(page);
  }
  await choice.check();
  const confirm = quiz.getByRole("button", { name: "Проверить ответ", exact: true });
  await target("quiz-confirm", confirm);
  await bounds("quiz-selected-card", quiz);
  await snap("quiz-selected");
  await confirm.click();
  await expect(quiz.getByRole("status")).toContainText("Верно!");
  await expect(quiz.getByRole("status")).toContainText("Серия продлена");
  await bounds("quiz-result-card", quiz);
  await bounds("quiz-result-message", quiz.getByRole("status"));
  await snap("quiz-result");
  const cta = page.getByRole("link", { name: "Начать обучение", exact: true });
  await target("start", cta);
  await cta.hover();
  await snap("home-cta");
  await cta.click();
  await page.waitForURL("**/learn");
  const viewport = page.getByTestId("course-map-viewport");
  await viewport.waitFor();
  await settle();
  const epochs = page.getByRole("navigation", { name: "Эпохи курса" });
  const medieval = epochs.getByRole("button", { name: "Средневековье", exact: true });
  const antique = epochs.getByRole("button", { name: "Античность", exact: true });
  await target("map-epoch", medieval);
  await bounds("map-viewport", viewport);
  await bounds("map-page-epochs", epochs);
  await snap("map-page");
  await viewport.evaluate(async element => {
    const images = Array.from(element.querySelectorAll("img"));
    await Promise.all(images.map(image => {
      image.loading = "eager";
      return image.decode();
    }));
  });
  await captureMapWorld(page.getByTestId("course-map-scene"));
  await antique.click();
  await expect.poll(() => viewport.evaluate(element => element.scrollLeft)).toBe(0);
  const plato = page.locator('[data-node-id="plato"]');
  await target("plato", plato);
  await snap("map-plato");
  await plato.click();
  const catalog = page.getByTestId("philosopher-catalog");
  await expect(catalog).toBeVisible();
  await catalog.getByRole("button", { name: "Добродетель и правильная жизнь" }).click();
  const lesson = catalog.getByRole("button", { name: "Что значит быть хорошим человеком?" });
  await target("lesson", lesson);
  await settle();
  await bounds("catalog-pane", catalog);
  await bounds("catalog-lesson", lesson);
  await snap("catalog");
  await lesson.click();
  const intro = page.getByTestId("virtue-intro-scene");
  const introHeading = intro.getByTestId("lesson-scene-header");
  await expect(introHeading).toContainText("Можно ли научиться быть хорошим?");
  await position(introHeading, 87);
  await captureLessonRegion("meno", intro);
  await bounds("meno-speaker", intro.getByRole("heading", { name: "Менон", exact: true }).locator(".."));
  await snap("meno");
  const nextBeat = intro.getByRole("button", { name: "Продолжить", exact: true });
  await target("nextBeat", nextBeat);
  await nextBeat.click();
  await expect(intro.getByText("А как думаешь ты?", { exact: true })).toBeVisible();
  await position(introHeading, 87);
  const answer = intro.getByRole("button", { name: "Этому можно научиться" });
  await target("answer", answer);
  const options = intro.getByRole("group", { name: "А как думаешь ты?" });
  await captureLessonRegion("answer", intro);
  await bounds("answer-question", intro.getByRole("heading", { name: "А как думаешь ты?" }).locator(".."));
  await bounds("answer-options", options);
  for (const [index, option] of (await options.getByRole("button").all()).entries()) {
    await bounds(`answer-option-${index + 1}`, option);
  }
  await snap("answer");
  await answer.click();
  await expect(answer).toHaveAttribute("aria-pressed", "true");
  await bounds("answer-selected-option-1", answer);
  await snap("answer-selected");
  await target("toSocrates", nextBeat);
  await nextBeat.click();
  await expect(intro.getByText("Но что такое добродетель?", { exact: true })).toBeVisible();
  await position(introHeading, 87);
  await captureLessonRegion("socrates", intro);
  await bounds("socrates-speaker", intro.getByRole("blockquote").locator(".."));
  await snap("socrates");
  await nextBeat.click();
  await nextBeat.click();
  await intro.getByRole("button", { name: "Продолжить урок" }).click();
  const gallery = page.getByTestId("virtue-gallery-scene");
  await expect(gallery.getByRole("heading", { name: "У добродетели много лиц" })).toBeVisible();
  await position(gallery.getByTestId("lesson-scene-header"), 87);
  const examples = gallery.getByRole("button", { name: "Посмотреть примеры" });
  await examples.click();
  await expect(gallery.getByText("Примеры Менона", { exact: true })).toBeVisible();
  await position(gallery.getByTestId("lesson-scene-header"), 87);
  await bounds("gallery-heading", gallery.getByTestId("lesson-scene-header"));
  for (const [index, tile] of (await gallery.locator("[data-virtue-tile]").all()).entries()) {
    await bounds(`gallery-card-${index + 1}`, tile);
  }
  await snap("gallery");

  await visit("/library");
  const book = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Менон", exact: true }) });
  const search = page.getByRole("searchbox");
  await target("library-search", search);
  await bounds("library-heading", page.locator("main header"));
  await bounds("library-controls", search.locator("../.."));
  const books = page.locator("main article");
  for (let index = 0; index < 3; index++) {
    await bounds(`library-card-${index + 1}`, books.nth(index));
  }
  await snap("library");
  await search.fill("Менон");
  await expect(book).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);
  await top(0);
  await snap("library-match");
  const read = book.getByRole("link", { name: "Начать чтение" });
  await bounds("library-results-book", book);
  await bounds("library-results-button", read);
  await bounds("library-results-cover", book.locator("img"));
  const result = await book.boundingBox();
  if (!result) throw new Error("The filtered library result has no capture bounds.");
  await snap("library-results-page", null, {
    fullPage: true,
    clip: { x: 0, y: 0, width: captureViewport.width,
      height: Math.max(captureViewport.height, Math.ceil(result.y + result.height + 32)) },
  });
  await target("read", read);
  await bounds("library-meno-card", book);
  await bounds("library-meno-button", read);
  await bounds("library-meno-cover", book.locator("img"));
  await settle();
  await snap("library-meno");
  await snap("book-meno", book);
  await read.click();
  await page.waitForURL("**/reader/meno**");
  const bookmark = page.getByRole("button", { name: "Поставить закладку" });
  await expect(bookmark).toBeEnabled();
  await settle();
  await target("bookmark", bookmark);
  await bounds("reader-header", page.locator("main > header"));
  await bounds("reader-title", page.getByRole("heading", { level: 2 }));
  await bounds("reader-text", page.getByRole("region", { name: "Текст произведения" }));
  await snap("reader");
  const highlight = await page.locator("[data-reader-text]").first().evaluate(element => {
    const text = element.lastChild;
    const start = text.textContent.indexOf("Скажи");
    const end = text.textContent.indexOf("?", start) + 1;
    if (start < 0 || end <= start) throw new Error("The opening question of Meno was not found.");
    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, end);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return Array.from(range.getClientRects(), ({ x, y, width, height }) => ({ x, y, width, height }));
  });
  for (const [index, line] of highlight.entries()) {
    rects[`reader-quote-line-${index + 1}`] = pixelRect(line);
  }
  const left = Math.min(...highlight.map(line => line.x));
  const topOfQuote = Math.min(...highlight.map(line => line.y));
  rects["reader-quote-highlight"] = pixelRect({ x: left, y: topOfQuote,
    width: Math.max(...highlight.map(line => line.x + line.width)) - left,
    height: Math.max(...highlight.map(line => line.y + line.height)) - topOfQuote,
  });
  const actions = page.getByRole("group", { name: "Действия с выделенным текстом" });
  const saveQuote = actions.getByRole("button", { name: "Сохранить цитату" });
  await target("save-quote", saveQuote);
  await bounds("reader-selection-menu", actions);
  await snap("reader-selection");
  await saveQuote.click();
  await expect(page.getByText("Добавлено в цитатник", { exact: true })).toBeVisible();
  await snap("reader-quote");
  await bookmark.click();
  await expect(page.getByText("Закладка добавлена", { exact: true })).toBeVisible();
  const bookmarks = page.getByRole("button", { name: "Закладки", exact: true });
  await target("bookmarks", bookmarks);
  await bookmarks.click();
  const bookmarkPanel = page.getByRole("dialog", { name: "Закладки" });
  await expect(bookmarkPanel.getByRole("button", { name: /Удалить закладку/ })).toBeVisible();
  await settle();
  await bounds("bookmark-pane", bookmarkPanel);
  await snap("bookmark");

  await visit("/courses");
  const courseList = page.getByRole("list", { name: "Направления" });
  const cards = courseList.getByRole("listitem");
  await expect(cards).toHaveCount(4);
  await bounds("courses-heading", page.locator("main header"));
  await bounds("courses-grid", courseList);
  await snap("courses");
  await snap("course-grid", courseList);
  for (const [index, card] of (await cards.all()).entries()) {
    await card.scrollIntoViewIfNeeded();
    await settle();
    await snap(`course-${index + 1}`, card);
  }

  const manifest = join(work, `capture-${process.pid}.json.tmp`);
  await writeFile(manifest, JSON.stringify(
    { run: basename(run), viewport: { ...captureViewport, scale }, shots, dimensions, beats, rects }, null, 2,
  ));
  await rename(manifest, join(work, "capture.json"));
  console.log("Capture manifest generated.");
} finally {
  await browser?.close();
  next.kill();
}
